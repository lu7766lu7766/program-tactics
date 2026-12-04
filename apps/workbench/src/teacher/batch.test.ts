import type { BatchResultRow, ClassAIEntry, Engine, Outcome, RunBattleInput, StorageApi, SubmitResponse, Trace } from '@pt/contracts';
import { GRADE_CSV_COLUMNS } from '@pt/contracts';
import { describe, expect, it } from 'vitest';
import { FakeEngine } from '../engine/fake-engine';
import { fakeEngineLevel } from '../engine/fake-level';
import { level } from '../level-source';
import { demoClassAIs } from '../storage/demo-data';
import { RpcError } from '../storage/rpc-error';
import { mockWorld } from '../test-support/mock-world';
import {
  buildPairs,
  chunk,
  deriveSeed,
  expectedBattleCount,
  runBatch,
  submitBatchRows,
  summarizeRows,
  type BatchProgress,
} from './batch';
import { gradesFileName, withBom } from './csv-download';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function ai(alias: string, submittedAt = '2026-09-07T08:00:00.000Z'): ClassAIEntry {
  return { alias, code: `// code of ${alias}`, codeHash: `hash-${alias}`, submittedAt };
}
const names = ['A', 'B', 'C', 'D', 'E'];
const makeAIs = (n: number): ClassAIEntry[] => names.slice(0, n).map((a) => ai(a));

/** 假引擎：記錄收到的參數；結果由 outcomeOf 決定 */
function spyEngine(outcomeOf: (i: RunBattleInput) => Outcome = () => 'win', failOn?: (i: RunBattleInput) => boolean) {
  const calls: RunBattleInput[] = [];
  const engine: Pick<Engine, 'runBattle'> = {
    async runBattle(input) {
      calls.push(input);
      if (failOn?.(input)) throw new Error('worker crashed');
      return { result: { outcome: outcomeOf(input), turns: input.seed % 7, reason: '' } } as unknown as Trace;
    },
  };
  return { engine, calls };
}

const base = { level, classId: 'c101', difficulty: 'normal' as const, actionPointsPerTurn: 3, yieldFn: async () => {} };

describe('buildPairs／expectedBattleCount', () => {
  it('N 份 AI → N×(N−1) 個有序配對，沒有自己打自己', () => {
    for (const n of [0, 1, 2, 3, 5]) {
      const pairs = buildPairs(makeAIs(n));
      expect(pairs).toHaveLength(n < 2 ? 0 : n * (n - 1));
      expect(pairs).toHaveLength(expectedBattleCount(n));
      expect(pairs.every((p) => p.player.alias !== p.opponent.alias)).toBe(true);
      expect(new Set(pairs.map((p) => `${p.player.alias}>${p.opponent.alias}`)).size).toBe(pairs.length);
    }
  });

  it('bothSides:false → C(N,2) 個配對', () => {
    expect(buildPairs(makeAIs(5), false)).toHaveLength(10);
    expect(expectedBattleCount(5, false)).toBe(10);
  });

  it('同一個 alias 有多份時只留最新的一份', () => {
    const list = [ai('A', '2026-09-01T00:00:00Z'), ai('A', '2026-09-05T00:00:00Z'), ai('B')];
    list[0] = { ...(list[0] as ClassAIEntry), code: 'old' };
    list[1] = { ...(list[1] as ClassAIEntry), code: 'new' };
    const pairs = buildPairs(list);
    expect(pairs).toHaveLength(2);
    expect(pairs.find((p) => p.player.alias === 'A')?.player.code).toBe('new');
  });
});

describe('deriveSeed', () => {
  it('固定可重現、與呼叫順序無關、落在 0 ~ 2^31-1', () => {
    const s = deriveSeed(1, 'L', 'A', 'B');
    expect(deriveSeed(1, 'L', 'A', 'B')).toBe(s);
    expect(s).toBeGreaterThanOrEqual(0);
    expect(s).toBeLessThanOrEqual(0x7fffffff);
    expect(Number.isInteger(s)).toBe(true);
  });
  it('不同配對／方向／baseSeed 會得到不同 seed', () => {
    const seeds = new Set([deriveSeed(1, 'L', 'A', 'B'), deriveSeed(1, 'L', 'B', 'A'), deriveSeed(1, 'L', 'A', 'C'), deriveSeed(2, 'L', 'A', 'B'), deriveSeed(1, 'M', 'A', 'B')]);
    expect(seeds.size).toBe(5);
  });
});

describe('runBatch', () => {
  it('每一場雙方 AP 一致：不論 AP 設幾點，opponentActionPointsPerTurn 都等於 actionPointsPerTurn', async () => {
    for (const ap of [1, 2, 4]) {
      const { engine, calls } = spyEngine();
      await runBatch({ ...base, actionPointsPerTurn: ap, difficulty: 'hard', engine, ais: makeAIs(3), baseSeed: 1 });
      expect(calls).toHaveLength(6);
      for (const c of calls) {
        expect(c.actionPointsPerTurn).toBe(ap);
        expect(c.opponentActionPointsPerTurn).toBe(ap);
        expect(c.difficulty).toBe('hard');
      }
    }
  });

  it('N 份 AI → N×(N−1) 列，欄位（alias、codeHash、seed、batchId、classId、levelId）都正確', async () => {
    const { engine, calls } = spyEngine((i) => (i.seed % 2 === 0 ? 'win' : 'lose'));
    const ais = makeAIs(4);
    const run = await runBatch({ ...base, engine, ais, batchId: 'batch-1', baseSeed: 42 });
    expect(run.rows).toHaveLength(12);
    expect(run.total).toBe(12);
    expect(run.failures).toEqual([]);
    expect(run.cancelled).toBe(false);
    expect(run.batchId).toBe('batch-1');
    expect(calls).toHaveLength(12);

    run.rows.forEach((row, i) => {
      const player = ais.find((a) => a.alias === row.playerAlias) as ClassAIEntry;
      const opp = ais.find((a) => a.alias === row.opponentAlias) as ClassAIEntry;
      const call = calls[i] as RunBattleInput;
      expect(row.batchId).toBe('batch-1');
      expect(row.classId).toBe('c101');
      expect(row.levelId).toBe(level.id);
      expect(row.playerCodeHash).toBe(player.codeHash);
      expect(row.opponentCodeHash).toBe(opp.codeHash);
      expect(row.seed).toBe(deriveSeed(42, level.id, player.alias, opp.alias));
      expect(row.outcome).toBe(row.seed % 2 === 0 ? 'win' : 'lose');
      expect(row.turns).toBe(row.seed % 7);
      // 對引擎：code＝玩家方、opponentCode＝對手方
      expect(call.code).toBe(player.code);
      expect(call.opponentCode).toBe(opp.code);
      expect(call.seed).toBe(row.seed);
      expect(call.actionPointsPerTurn).toBe(3);
      // 雙方 AP 一致：對手 AP 也要傳（引擎預設會沿用關卡的 enemyActionPointsPerTurn）
      expect(call.opponentActionPointsPerTurn).toBe(3);
      expect(call.difficulty).toBe('normal');
      expect(call.level.id).toBe(level.id);
    });
    // 去重鍵 (batchId, playerAlias, opponentAlias, seed) 不重複
    expect(new Set(run.rows.map((r) => [r.batchId, r.playerAlias, r.opponentAlias, r.seed].join('|'))).size).toBe(12);
  });

  it('沒給 batchId → 產生 UUID v4；每次不同', async () => {
    const { engine } = spyEngine();
    const a = await runBatch({ ...base, engine, ais: makeAIs(2) });
    const b = await runBatch({ ...base, engine, ais: makeAIs(2) });
    expect(a.batchId).toMatch(UUID_V4);
    expect(a.batchId).not.toBe(b.batchId);
    expect(a.rows.every((r) => r.batchId === a.batchId)).toBe(true);
  });

  it('同一個 batchId 重算（含 AI 順序打亂）→ rows 完全相同', async () => {
    const { engine } = spyEngine((i) => (i.seed % 3 === 0 ? 'draw' : 'win'));
    const ais = makeAIs(5);
    const first = await runBatch({ ...base, engine, ais, batchId: 'same-id' });
    const second = await runBatch({ ...base, engine, ais: [...ais].reverse(), batchId: 'same-id' });
    expect(second.rows).toEqual(first.rows);
  });

  it('不同 batchId 時，除了 batchId 之外結果相同（seed 固定）', async () => {
    const { engine } = spyEngine();
    const ais = makeAIs(3);
    const a = await runBatch({ ...base, engine, ais, batchId: 'x' });
    const b = await runBatch({ ...base, engine, ais, batchId: 'y' });
    expect(b.rows.map((r) => ({ ...r, batchId: 'x' }))).toEqual(a.rows);
  });

  it('少於 2 份 AI：沒有對戰、沒有列', async () => {
    const { engine, calls } = spyEngine();
    expect((await runBatch({ ...base, engine, ais: [] })).rows).toEqual([]);
    expect((await runBatch({ ...base, engine, ais: makeAIs(1) })).rows).toEqual([]);
    expect(calls).toHaveLength(0);
  });

  it('error／timeout 也會記成列（以引擎回報的 outcome 為準）', async () => {
    const { engine } = spyEngine((i) => (i.code.includes('of A') ? 'error' : i.code.includes('of B') ? 'timeout' : 'win'));
    const run = await runBatch({ ...base, engine, ais: makeAIs(3) });
    expect(run.rows.filter((r) => r.playerAlias === 'A').every((r) => r.outcome === 'error')).toBe(true);
    expect(run.rows.filter((r) => r.playerAlias === 'B').every((r) => r.outcome === 'timeout')).toBe(true);
    const s = summarizeRows(run.rows);
    expect(s).toEqual({ battles: 6, wins: 2, losses: 4, draws: 0, crashed: 4 });
  });

  it('引擎本身丟例外的配對：記在 failures，不產生列，其他照跑', async () => {
    const { engine } = spyEngine(() => 'win', (i) => i.code.includes('of C') && (i.opponentCode ?? '').includes('of A'));
    const run = await runBatch({ ...base, engine, ais: makeAIs(3) });
    expect(run.rows).toHaveLength(5);
    expect(run.failures).toEqual([{ player: 'C', opponent: 'A', message: 'worker crashed' }]);
  });

  it('進度回報：done 單調遞增、最後 done === total；可中途停止', async () => {
    const { engine } = spyEngine();
    const seen: BatchProgress[] = [];
    const run = await runBatch({ ...base, engine, ais: makeAIs(4), onProgress: (p) => seen.push({ ...p }) });
    expect(seen[0]).toMatchObject({ done: 0, total: 12 });
    expect(seen.at(-1)).toMatchObject({ done: 12, total: 12 });
    for (let i = 1; i < seen.length; i += 1) expect((seen[i] as BatchProgress).done).toBeGreaterThanOrEqual((seen[i - 1] as BatchProgress).done);
    expect(run.rows).toHaveLength(12);

    let n = 0;
    const cancelled = await runBatch({ ...base, engine, ais: makeAIs(4), shouldCancel: () => n++ >= 5 });
    expect(cancelled.cancelled).toBe(true);
    expect(cancelled.rows).toHaveLength(5);
  });

  it('接真的 FakeEngine：6 份示範 AI → 30 列，同一 batchId 重跑結果相同', async () => {
    // FakeEngine 是照契約範例關卡寫的，勝負分布要用同一份關卡才有意義（正式關卡的跑法見 e2e-smoke.test.ts）
    const engine = new FakeEngine();
    const ais = demoClassAIs();
    const fakeBase = { ...base, level: fakeEngineLevel };
    const a = await runBatch({ ...fakeBase, engine, ais, batchId: 'fake-run' });
    const b = await runBatch({ ...fakeBase, engine, ais, batchId: 'fake-run' });
    expect(a.rows).toHaveLength(30);
    expect(a.failures).toEqual([]);
    expect(b.rows).toEqual(a.rows);
    expect(a.rows.every((r) => ['win', 'lose', 'draw', 'error', 'timeout'].includes(r.outcome))).toBe(true);
    const outcomes = new Set(a.rows.map((r) => r.outcome));
    expect(outcomes.size).toBeGreaterThan(1); // 示範資料要能跑出有勝有負的結果
  });
});

describe('submitBatchRows（回寫、分批、重試）', () => {
  const rows = (n: number): BatchResultRow[] =>
    Array.from({ length: n }, (_, i) => ({
      batchId: 'b', classId: 'c', levelId: 'L', playerAlias: `p${i}`, opponentAlias: 'o', playerCodeHash: 'h', opponentCodeHash: 'h2', seed: i, outcome: 'win' as const, turns: 1,
    }));
  const fakeStorage = (responses: Array<SubmitResponse | Error>) => {
    const calls: BatchResultRow[][] = [];
    let i = 0;
    const storage: Pick<StorageApi, 'submitBatchResults'> = {
      async submitBatchResults(r) {
        calls.push(r);
        const x = responses[Math.min(i, responses.length - 1)];
        i += 1;
        if (x instanceof Error) throw x;
        return x as SubmitResponse;
      },
    };
    return { storage, calls };
  };

  it('依 chunkSize 分批送出，全部成功', async () => {
    const { storage, calls } = fakeStorage([{ ok: true }]);
    const progress: number[] = [];
    const res = await submitBatchRows({ storage, rows: rows(5), chunkSize: 2, onProgress: (s) => progress.push(s) });
    expect(res).toEqual({ ok: true, sentRows: 5 });
    expect(calls.map((c) => c.length)).toEqual([2, 2, 1]);
    expect(progress).toEqual([0, 2, 4, 5]);
  });

  it('沒有列 → 不呼叫伺服器', async () => {
    const { storage, calls } = fakeStorage([{ ok: true }]);
    expect(await submitBatchRows({ storage, rows: [] })).toEqual({ ok: true, sentRows: 0 });
    expect(calls).toHaveLength(0);
  });

  it('忙碌（BUSY＋retryAfterMs）→ 退避後重試同一批；等待時間 = retryAfterMs × 2^(n-1) × (1+抖動)', async () => {
    const { storage, calls } = fakeStorage([new RpcError('BUSY', '', 100), new RpcError('BUSY', '', 100), { ok: true }]);
    const waits: number[] = [];
    const res = await submitBatchRows({ storage, rows: rows(3), random: () => 0, sleep: async (ms) => void waits.push(ms) });
    expect(res.ok).toBe(true);
    expect(waits).toEqual([100, 200]);
    expect(calls).toHaveLength(3);
    expect(calls[0]).toEqual(calls[2]); // 同一批原樣重送
  });

  it('連線失敗（NETWORK／一般 Error）也重試；超過上限就回報失敗並保留已送出的列數', async () => {
    const { storage, calls } = fakeStorage([{ ok: true }, new Error('Service invoked too many times')]);
    const res = await submitBatchRows({ storage, rows: rows(4), chunkSize: 2, maxRetries: 3, sleep: async () => {} });
    expect(res).toEqual({ ok: false, sentRows: 2, error: 'Service invoked too many times' });
    expect(calls).toHaveLength(1 + 1 + 3); // 第一批 1 次；第二批 1 次 + 3 次重試
    const net = fakeStorage([new RpcError('NETWORK', 'x')]);
    const res2 = await submitBatchRows({ storage: net.storage, rows: rows(1), maxRetries: 2, sleep: async () => {} });
    expect(res2.ok).toBe(false);
    expect(net.calls).toHaveLength(3);
  });

  it('FORBIDDEN／INVALID → 不重試，附中文說明', async () => {
    const { storage, calls } = fakeStorage([new RpcError('FORBIDDEN', 'x')]);
    const res = await submitBatchRows({ storage, rows: rows(2), sleep: async () => {} });
    expect(res.ok).toBe(false);
    expect(res.error).toContain('沒有權限');
    expect(res.authExpired).toBeUndefined();
    expect(calls).toHaveLength(1);
  });

  it('AUTH_EXPIRED → 立刻停下、標記 authExpired（重新登入後重送），不重試', async () => {
    const { storage, calls } = fakeStorage([{ ok: true }, new RpcError('AUTH_EXPIRED', 'x')]);
    const res = await submitBatchRows({ storage, rows: rows(4), chunkSize: 2, sleep: async () => {} });
    expect(res).toMatchObject({ ok: false, sentRows: 2, authExpired: true });
    expect(calls).toHaveLength(2);
  });
});

describe('與 MockStorage（老師身分）串接', () => {
  it('回寫 → 重送同一個 batchId 被視為重複 → 排行榜只算一次；匯出 CSV 欄位順序正確', async () => {
    const w = mockWorld();
    await w.signInAs('teacher@example.test', '老師', 'teacher');
    const cls = await w.mock.createClass('101');
    const ais = await w.mock.listClassAIs(cls.classId, level.id);
    expect(ais).toHaveLength(6);
    const run = await runBatch({ ...base, classId: cls.classId, engine: new FakeEngine(), ais, batchId: 'bid' });
    expect(await submitBatchRows({ storage: w.mock, rows: run.rows })).toEqual({ ok: true, sentRows: 30 });
    expect(w.mock.batchRows).toHaveLength(30);

    // 同一個 batchId 重送：rows 相同、伺服器去重
    const again = await runBatch({ ...base, classId: cls.classId, engine: new FakeEngine(), ais, batchId: 'bid' });
    expect(again.rows).toEqual(run.rows);
    expect(await w.mock.submitBatchResults(again.rows)).toEqual({ ok: true, duplicate: true });
    expect(w.mock.batchRows).toHaveLength(30);

    const board = await w.mock.leaderboard(cls.classId);
    const total = board.reduce((n, r) => n + r.wins + r.losses + r.draws, 0);
    expect(total).toBe(30);
    expect(board.every((r) => r.titles.every((t) => typeof t === 'string'))).toBe(true);

    const csv = await w.mock.exportGradesCsv(cls.classId);
    expect(csv.split('\n')[0]).toBe(GRADE_CSV_COLUMNS.join(','));
  });
});

describe('CSV 下載工具', () => {
  it('檔名 grades-<classId>.csv；不安全字元換成底線', () => {
    expect(gradesFileName('101')).toBe('grades-101.csv');
    expect(gradesFileName('DEV-101')).toBe('grades-DEV-101.csv');
    expect(gradesFileName(' 高一/3 班 ')).toBe('grades-高一_3_班.csv');
    expect(gradesFileName('')).toBe('grades-class.csv');
    expect(gradesFileName('../etc')).not.toContain('/');
  });
  it('加 BOM（只加一次）', () => {
    expect(withBom('a,b')).toBe('﻿a,b');
    expect(withBom('﻿a,b')).toBe('﻿a,b');
  });
  it('chunk', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });
});
