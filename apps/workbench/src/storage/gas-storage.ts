/**
 * GasStorage：用 `google.script.run` 實作 `StorageApi`（正式環境，工作台由 GAS HtmlService 提供）。
 *
 * 規則（storage.ts 開頭的傳輸說明）：
 *  - 所有呼叫都是同源 `google.script.run.<函式名>(…)`，前端永遠不送 email；
 *  - `withSuccessHandler` / `withFailureHandler` 包成 Promise；
 *  - failure 一律 reject（丟出 Error），提交佇列會把它當成可重試的錯誤。
 *    GAS 超過並發上限時就是走這條路（伺服器直接回失敗，不會回 retryAfterMs）；
 *  - 為了避免伺服器掛住讓佇列永遠卡死，每次呼叫有逾時；逾時也丟 Error。
 *    因為寫入以 submissionId／batchId 冪等，逾時後重送是安全的。
 */

import type {
  BatchResultRow,
  ClassAIEntry,
  GhostEntry,
  LeaderboardRow,
  Role,
  StorageApi,
  Submission,
  SubmitResponse,
} from '@pt/contracts';

/** `google.script.run` 的最小型別（只列我們用到的部分） */
export interface GoogleScriptRunner {
  withSuccessHandler(handler: (value: unknown) => void): GoogleScriptRunner;
  withFailureHandler(handler: (error: unknown) => void): GoogleScriptRunner;
  [fn: string]: unknown;
}

export interface GoogleLike {
  script?: { run?: GoogleScriptRunner; url?: { getLocation?: (cb: (loc: unknown) => void) => void } };
}

export interface GasStorageOptions {
  /** 取得 `google.script.run`；預設讀全域 `google`。測試時傳假的。 */
  getRunner?: () => GoogleScriptRunner | undefined;
  /** 學生端呼叫逾時（毫秒），預設 60 秒 */
  timeoutMs?: number;
  /** 老師端呼叫逾時（毫秒；批次寫入、匯出較慢），預設 180 秒 */
  teacherTimeoutMs?: number;
  /** 可注入的計時器（測試用） */
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

export const DEFAULT_TIMEOUT_MS = 60_000;
export const DEFAULT_TEACHER_TIMEOUT_MS = 180_000;

/** 目前環境是不是跑在 GAS HtmlService 裡（有 `google.script.run`） */
export function hasGoogleScriptRun(g: unknown = globalThis): boolean {
  const google = (g as { google?: GoogleLike }).google;
  return typeof google !== 'undefined' && !!google && !!google.script && !!google.script.run;
}

function defaultRunner(): GoogleScriptRunner | undefined {
  return (globalThis as { google?: GoogleLike }).google?.script?.run;
}

/** 把 google.script.run 的失敗值（Error、字串或其他）統一成 Error */
export function toError(e: unknown): Error {
  if (e instanceof Error) return e;
  if (typeof e === 'string' && e !== '') return new Error(e);
  if (typeof e === 'object' && e !== null && typeof (e as { message?: unknown }).message === 'string') {
    return new Error((e as { message: string }).message);
  }
  return new Error('伺服器沒有回應，請稍後再試');
}

/** google.script.run 不接受尾端的 undefined 參數，先去掉 */
function trimTrailingUndefined(args: unknown[]): unknown[] {
  let n = args.length;
  while (n > 0 && args[n - 1] === undefined) n -= 1;
  return args.slice(0, n);
}

export class GasStorage implements StorageApi {
  private readonly getRunner: () => GoogleScriptRunner | undefined;
  private readonly timeoutMs: number;
  private readonly teacherTimeoutMs: number;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (h: unknown) => void;

  constructor(opts: GasStorageOptions = {}) {
    this.getRunner = opts.getRunner ?? defaultRunner;
    this.timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.teacherTimeoutMs = opts.teacherTimeoutMs ?? DEFAULT_TEACHER_TIMEOUT_MS;
    this.setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = opts.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
  }

  /** 呼叫伺服器端的全域函式 `fn`；成功 resolve，失敗／逾時 reject(Error) */
  private call<T>(fn: string, args: unknown[], timeoutMs: number): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      let settled = false;
      let timer: unknown;
      const finish = (action: () => void): void => {
        if (settled) return;
        settled = true;
        if (timer !== undefined) this.clearTimer(timer);
        action();
      };
      const onSuccess = (value: unknown): void => finish(() => resolve(value as T));
      const onFailure = (error: unknown): void => finish(() => reject(toError(error)));

      try {
        const runner = this.getRunner();
        if (!runner) throw new Error('找不到伺服器連線（google.script.run），請重新整理頁面');
        // 每次呼叫都從 run 重新串接：withSuccessHandler 回傳的是新物件，不會互相覆蓋
        const chain = runner.withSuccessHandler(onSuccess).withFailureHandler(onFailure);
        const target = chain[fn];
        if (typeof target !== 'function') throw new Error(`伺服器沒有「${fn}」這個功能`);
        timer = this.setTimer(() => onFailure(new Error('伺服器太久沒有回應，請稍後再試')), timeoutMs);
        (target as (...a: unknown[]) => void).apply(chain, trimTrailingUndefined(args));
      } catch (e) {
        onFailure(e);
      }
    });
  }

  // ── 學生 ──

  whoami(): Promise<{ alias: string; classId: string; role: Role }> {
    return this.call('whoami', [], this.timeoutMs);
  }

  submit(s: Submission): Promise<SubmitResponse> {
    return this.call('submit', [s], this.timeoutMs);
  }

  listGhosts(levelId: string, limit?: number): Promise<GhostEntry[]> {
    return this.call('listGhosts', [levelId, limit], this.timeoutMs);
  }

  leaderboard(classId: string): Promise<LeaderboardRow[]> {
    return this.call('leaderboard', [classId], this.timeoutMs);
  }

  // ── 老師 ──

  listClassAIs(classId: string, levelId: string): Promise<ClassAIEntry[]> {
    return this.call('listClassAIs', [classId, levelId], this.teacherTimeoutMs);
  }

  submitBatchResults(rows: BatchResultRow[]): Promise<SubmitResponse> {
    return this.call('submitBatchResults', [rows], this.teacherTimeoutMs);
  }

  exportGradesCsv(classId: string): Promise<string> {
    return this.call('exportGradesCsv', [classId], this.teacherTimeoutMs);
  }
}
