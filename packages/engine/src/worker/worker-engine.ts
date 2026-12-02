/**
 * 主執行緒端：每次呼叫新開一個 Worker，牆鐘逾時就 terminate() 並回傳 outcome='timeout' 的結果。
 * Worker 以 WorkerLike 抽象，測試可注入假的 Worker；瀏覽器用 browser-worker.ts 的 Blob Worker。
 */
import {
  DEFAULT_LIMITS,
  ENGINE_ERROR_PREFIX,
  type CheckResult,
  type Engine,
  type RunBattleInput,
  type RunTestsInput,
  type TestCaseResult,
  type TestReport,
  type Trace,
} from '@pt/contracts';
import { buildTimeoutTrace } from '../battle';
import { buildTimeoutReport } from '../task';
import type { WorkerReply, WorkerRequest } from './protocol';

/** Worker 的最小介面（瀏覽器的 Worker、worker_threads 轉接器、測試用假 Worker 都滿足它）。 */
export interface WorkerLike {
  postMessage(message: unknown): void;
  terminate(): void;
  onmessage: ((ev: { data: unknown }) => void) | null;
  /** Worker 腳本載入失敗或丟出未捕捉的例外 */
  onerror: ((ev: unknown) => void) | null;
}

export interface WorkerEngineOptions {
  /** 每次呼叫都會呼叫一次，必須回傳全新的 Worker */
  createWorker: () => WorkerLike;
  /** 產生不可猜的 nonce；預設用 crypto.getRandomValues（128 位元） */
  makeNonce?: () => string;
}

export function defaultNonce(): string {
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  const bytes = new Uint8Array(16);
  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256); // 極舊環境的退路
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function isReply(data: unknown, nonce: string): data is WorkerReply {
  if (data === null || typeof data !== 'object') return false;
  const m = data as { nonce?: unknown; type?: unknown };
  return m.nonce === nonce && typeof m.type === 'string';
}

type Req = Omit<WorkerRequest, 'nonce'>;
interface CallHooks<R> {
  timeoutMs: number;
  /** 牆鐘逾時（已 terminate）時要回傳的結果 */
  onTimeout: () => R;
  onProgress?: (reply: Extract<WorkerReply, { type: 'progress' }>) => void;
}

export class EngineWorkerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EngineWorkerError';
  }
}

function callWorker<R>(opts: WorkerEngineOptions, req: Req, hooks: CallHooks<R>): Promise<R> {
  const nonce = (opts.makeNonce ?? defaultNonce)();
  return new Promise<R>((resolve, reject) => {
    let worker: WorkerLike;
    try {
      worker = opts.createWorker();
    } catch (e) {
      reject(new EngineWorkerError(`Cannot create worker: ${e instanceof Error ? e.message : String(e)}`));
      return;
    }
    let settled = false;
    let started = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const settle = (fn: () => void): void => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) clearTimeout(timer);
      worker.onmessage = null;
      worker.onerror = null;
      try {
        worker.terminate();
      } catch {
        /* ignore */
      }
      fn();
    };
    const arm = (): void => {
      if (timer !== undefined) clearTimeout(timer);
      timer = setTimeout(() => settle(() => resolve(hooks.onTimeout())), hooks.timeoutMs);
    };

    worker.onmessage = (ev) => {
      const m = ev.data;
      if (settled || !isReply(m, nonce)) return; // nonce 不對 → 學生程式假造的訊息，一律忽略
      switch (m.type) {
        case 'started':
          // Worker 啟動（下載、解析腳本）的時間不算學生的：第一次收到 started 時重新起算
          if (!started) {
            started = true;
            arm();
          }
          return;
        case 'progress':
          hooks.onProgress?.(m);
          arm(); // runTests：逾時是「每一題」的牆鐘
          return;
        case 'done':
          if (m.kind !== req.kind) return;
          settle(() => resolve(m.result as R));
          return;
        case 'failed':
          settle(() => reject(new EngineWorkerError(m.error)));
          return;
      }
    };
    worker.onerror = (ev) => {
      const message = ev !== null && typeof ev === 'object' && 'message' in ev ? String((ev as { message: unknown }).message) : 'unknown error';
      settle(() => reject(new EngineWorkerError(`Worker error: ${message}`)));
    };

    arm();
    try {
      worker.postMessage({ ...req, nonce });
    } catch (e) {
      settle(() => reject(new EngineWorkerError(`Cannot post to worker: ${e instanceof Error ? e.message : String(e)}`)));
    }
  });
}

/** 以 Worker 執行的 Engine。 */
export function createWorkerEngine(opts: WorkerEngineOptions): Engine {
  return {
    runTests(input: RunTestsInput): Promise<TestReport> {
      const timeoutMs = input.limits?.timeoutMs ?? DEFAULT_LIMITS.timeoutMs;
      const completed: TestCaseResult[] = [];
      return callWorker<TestReport>(
        opts,
        { kind: 'runTests', input },
        {
          timeoutMs,
          onProgress: (m) => {
            if (m.index === completed.length) completed.push(m.result);
          },
          onTimeout: () => buildTimeoutReport(input, completed, timeoutMs),
        },
      );
    },
    runBattle(input: RunBattleInput): Promise<Trace> {
      const timeoutMs = input.limits?.timeoutMs ?? DEFAULT_LIMITS.timeoutMs;
      return callWorker<Trace>(opts, { kind: 'runBattle', input }, { timeoutMs, onTimeout: () => buildTimeoutTrace(input, timeoutMs) });
    },
    check(code: string): Promise<CheckResult> {
      const timeoutMs = DEFAULT_LIMITS.timeoutMs;
      return callWorker<CheckResult>(
        opts,
        { kind: 'check', input: { code } },
        {
          timeoutMs,
          onTimeout: () => ({
            ok: false,
            line: null,
            column: null,
            raw: `${ENGINE_ERROR_PREFIX.timeout} Syntax check exceeded ${timeoutMs} ms`,
          }),
        },
      );
    },
  };
}
