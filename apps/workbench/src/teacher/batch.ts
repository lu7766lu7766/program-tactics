/**
 * 老師批次結算（純邏輯，無 DOM）：
 *  1. 全班最新 AI（ClassAIEntry[]）在瀏覽器裡兩兩對戰（Engine.runBattle + opponentCode）；
 *  2. 產生 BatchResultRow[]（player 視角），一組有序配對 (玩家, 對手) 一列；
 *  3. 回寫 submitBatchResults。
 *
 * 為什麼是「有序配對」（N 份 AI → N×(N−1) 場）：
 *   引擎的對戰是不對稱的（`code` 是學生方、`opponentCode` 取代關卡 enemyAI），
 *   A vs B 與 B vs A 是兩場不同的戰局；各跑一場等於雙方都當過先手，戰績較公平。
 *   每場只產生一列（以 code 那一方為 player），不會重複計算勝負。
 *   若只想跑 C(N,2) 場，傳 `bothSides: false`。
 *
 * 可重現：
 *   seed 由 (baseSeed, levelId, playerAlias, opponentAlias) 雜湊而來，與 AI 的排列順序、批次 id 無關；
 *   同樣的 AI 與 baseSeed 重算一定得到同樣的列。去重鍵 (batchId, playerAlias, opponentAlias, seed)
 *   因此在「同一個 batchId 重送」時完全相同，伺服器會視為重複。
 */

import type {
  BatchResultRow,
  ClassAIEntry,
  Difficulty,
  Engine,
  Outcome,
  PublicLevel,
  StorageApi,
} from '@pt/contracts';
import { describeError, isAuthError, isRetryableError, isRpcError } from '../storage/rpc-error';
import { computeBackoffMs } from '../submit/queue';
import { uuidv4 } from '../util/uuid';

export const DEFAULT_BASE_SEED = 20_260_101;
/** 每次 submitBatchResults 最多送幾列（避免單次呼叫過大／過久；伺服器端以去重鍵保證重送安全） */
export const SUBMIT_CHUNK_SIZE = 300;
/** 伺服器忙碌時最多重試幾次（同 storage.ts 的寫入規則） */
export const SUBMIT_MAX_RETRIES = 6;

/** FNV-1a 32 位元雜湊（穩定、與環境無關） */
export function fnv1a32(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** 一場對戰的 seed：固定、可重現，範圍 0 ~ 2^31-1（與工作台 newSeed 同範圍） */
export function deriveSeed(baseSeed: number, levelId: string, playerAlias: string, opponentAlias: string): number {
  return fnv1a32(`${baseSeed}\u0000${levelId}\u0000${playerAlias}\u0000${opponentAlias}`) & 0x7fffffff;
}

export interface BatchPair {
  player: ClassAIEntry;
  opponent: ClassAIEntry;
}

/**
 * 依 alias 排序後產生對戰配對。同 alias 只留最新一份（submittedAt 較晚者），
 * 避免同一位學生自己打自己或重複計算。
 */
export function buildPairs(ais: readonly ClassAIEntry[], bothSides = true): BatchPair[] {
  const latest = new Map<string, ClassAIEntry>();
  for (const ai of ais) {
    const prev = latest.get(ai.alias);
    if (!prev || ai.submittedAt >= prev.submittedAt) latest.set(ai.alias, ai);
  }
  const sorted = [...latest.values()].sort((a, b) => (a.alias < b.alias ? -1 : a.alias > b.alias ? 1 : 0));
  const pairs: BatchPair[] = [];
  for (let i = 0; i < sorted.length; i += 1) {
    for (let j = bothSides ? 0 : i + 1; j < sorted.length; j += 1) {
      if (i === j) continue;
      pairs.push({ player: sorted[i] as ClassAIEntry, opponent: sorted[j] as ClassAIEntry });
    }
  }
  return pairs;
}

export function expectedBattleCount(aiCount: number, bothSides = true): number {
  if (aiCount < 2) return 0;
  return bothSides ? aiCount * (aiCount - 1) : (aiCount * (aiCount - 1)) / 2;
}

export interface BatchProgress {
  done: number;
  total: number;
  /** 正在對戰的配對（顯示用） */
  current?: { player: string; opponent: string };
}

export interface RunBatchOptions {
  engine: Pick<Engine, 'runBattle'>;
  level: PublicLevel;
  classId: string;
  difficulty: Difficulty;
  /** 每回合行動點 */
  actionPointsPerTurn: number;
  ais: readonly ClassAIEntry[];
  /** 預設每次產生新的 UUID；要「同一批次重送」時傳入原本的 */
  batchId?: string;
  baseSeed?: number;
  bothSides?: boolean;
  onProgress?: (p: BatchProgress) => void;
  /** 回傳 true 就中止（已完成的列保留在結果裡） */
  shouldCancel?: () => boolean;
  /** 每 N 場讓出一次主執行緒，讓進度條能更新 */
  yieldEvery?: number;
  yieldFn?: () => Promise<void>;
  newId?: () => string;
}

export interface BatchFailure {
  player: string;
  opponent: string;
  message: string;
}

export interface BatchRun {
  batchId: string;
  rows: BatchResultRow[];
  /** 引擎本身丟出例外、沒有產生結果的配對（不會寫進 rows） */
  failures: BatchFailure[];
  cancelled: boolean;
  total: number;
}

const defaultYield = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

export async function runBatch(opts: RunBatchOptions): Promise<BatchRun> {
  const batchId = opts.batchId ?? (opts.newId ?? uuidv4)();
  const baseSeed = opts.baseSeed ?? DEFAULT_BASE_SEED;
  const pairs = buildPairs(opts.ais, opts.bothSides ?? true);
  const rows: BatchResultRow[] = [];
  const failures: BatchFailure[] = [];
  const yieldEvery = Math.max(1, opts.yieldEvery ?? 5);
  const yieldFn = opts.yieldFn ?? defaultYield;
  let cancelled = false;

  opts.onProgress?.({ done: 0, total: pairs.length });
  for (let i = 0; i < pairs.length; i += 1) {
    if (opts.shouldCancel?.()) {
      cancelled = true;
      break;
    }
    const { player, opponent } = pairs[i] as BatchPair;
    opts.onProgress?.({ done: i, total: pairs.length, current: { player: player.alias, opponent: opponent.alias } });
    const seed = deriveSeed(baseSeed, opts.level.id, player.alias, opponent.alias);
    try {
      const trace = await opts.engine.runBattle({
        level: opts.level,
        difficulty: opts.difficulty,
        code: player.code,
        actionPointsPerTurn: opts.actionPointsPerTurn,
        seed,
        opponentCode: opponent.code,
        // 雙方 AP 一致（引擎預設對手沿用關卡的 enemyActionPointsPerTurn，批次結算要公平對決）
        opponentActionPointsPerTurn: opts.actionPointsPerTurn,
      });
      rows.push({
        batchId,
        classId: opts.classId,
        levelId: opts.level.id,
        playerAlias: player.alias,
        opponentAlias: opponent.alias,
        playerCodeHash: player.codeHash,
        opponentCodeHash: opponent.codeHash,
        seed,
        outcome: trace.result.outcome,
        turns: trace.result.turns,
      });
    } catch (e) {
      failures.push({ player: player.alias, opponent: opponent.alias, message: e instanceof Error ? e.message : String(e) });
    }
    if ((i + 1) % yieldEvery === 0) await yieldFn();
  }
  opts.onProgress?.({ done: rows.length + failures.length, total: pairs.length });
  return { batchId, rows, failures, cancelled, total: pairs.length };
}

export interface BatchSummary {
  battles: number;
  wins: number;
  losses: number;
  draws: number;
  /** error／timeout（後端計為負）；losses 已包含，這裡另列方便老師看哪些 AI 會當掉 */
  crashed: number;
}

export function summarizeRows(rows: readonly BatchResultRow[]): BatchSummary {
  const count = (pred: (o: Outcome) => boolean): number => rows.filter((r) => pred(r.outcome)).length;
  return {
    battles: rows.length,
    wins: count((o) => o === 'win'),
    losses: count((o) => o === 'lose' || o === 'error' || o === 'timeout'),
    draws: count((o) => o === 'draw'),
    crashed: count((o) => o === 'error' || o === 'timeout'),
  };
}

export function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export interface SubmitBatchOptions {
  storage: Pick<StorageApi, 'submitBatchResults'>;
  rows: readonly BatchResultRow[];
  chunkSize?: number;
  maxRetries?: number;
  random?: () => number;
  sleep?: (ms: number) => Promise<void>;
  onProgress?: (sentRows: number, totalRows: number) => void;
}

export interface SubmitBatchResult {
  ok: boolean;
  sentRows: number;
  error?: string;
  /** 因為登入過期而停下（重新登入後重送） */
  authExpired?: boolean;
}

/**
 * 分批回寫。每一批遇到「伺服器忙碌（BUSY／INTERNAL，附 retryAfterMs）」或連線失敗（NETWORK／TIMEOUT）時，
 * 以 retryAfterMs（沒有就 1 秒）× 指數退避 × 抖動重試，最多 maxRetries 次；仍失敗就停下並回報。
 * 登入過期（AUTH_*）、權限不足（FORBIDDEN）、格式錯誤（INVALID）重試沒有意義，立刻停下，
 * 登入過期時 `authExpired` 為 true，畫面提示重新登入後按「重新送出結果」。
 * 因為去重鍵是 (batchId, playerAlias, opponentAlias, seed)，整批重送是安全的。
 */
export async function submitBatchRows(opts: SubmitBatchOptions): Promise<SubmitBatchResult> {
  const chunks = chunk(opts.rows, opts.chunkSize ?? SUBMIT_CHUNK_SIZE);
  const maxRetries = opts.maxRetries ?? SUBMIT_MAX_RETRIES;
  const random = opts.random ?? Math.random;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let sent = 0;
  opts.onProgress?.(0, opts.rows.length);

  for (const part of chunks) {
    let attempt = 0;
    for (;;) {
      let error: unknown;
      try {
        await opts.storage.submitBatchResults([...part]);
        break;
      } catch (e) {
        error = e;
      }
      if (isAuthError(error)) return { ok: false, sentRows: sent, error: describeError(error), authExpired: true };
      if (!isRetryableError(error)) return { ok: false, sentRows: sent, error: describeError(error) };
      attempt += 1;
      if (attempt > maxRetries) return { ok: false, sentRows: sent, error: describeError(error) };
      await sleep(computeBackoffMs((isRpcError(error) ? error.retryAfterMs : undefined) ?? 1000, attempt, random()));
    }
    sent += part.length;
    opts.onProgress?.(sent, opts.rows.length);
  }
  return { ok: true, sentRows: sent };
}
