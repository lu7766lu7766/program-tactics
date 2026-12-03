/**
 * 提交佇列（storage.ts 的「寫入」規則）：
 *  1. 先存 localStorage（斷線、重新整理都不會掉），再送出；
 *  2. submissionId 為冪等鍵，重試沿用同一個；
 *  3. 伺服器忙碌（回 retryAfterMs）或呼叫失敗時，以「retryAfterMs × 2^(第幾次重試-1) × (1 + 0～0.5 隨機抖動)」退避重試，
 *     重試最多 MAX_RETRIES（6）次；
 *  4. 所有 localStorage 讀寫都在 try/catch 裡（見 util/kv.ts）；
 *  5. 錯誤一律是 RpcError（見 storage/rpc-error.ts）：
 *     - AUTH_EXPIRED／AUTH_REQUIRED：**暫停**整個佇列、不消耗重試次數；重新登入後呼叫 `resume()` 續送；
 *     - BUSY／INTERNAL／NETWORK／TIMEOUT／BAD_RESPONSE（與非 RpcError 的例外）：退避重試；
 *     - RATE_LIMITED、FORBIDDEN（例如班級已封存）、INVALID、NOT_FOUND…：重試也沒用，標成失敗並附說明。
 *
 * 佇列放在登入帳號的本機儲存裡（key 依帳號分開，見 util/account-kv.ts），登出時隨帳號一起清掉。

 * 時間、隨機、計時器皆可注入，方便單元測試。
 */

import type { StorageApi, SubmitResponse, Submission } from '@pt/contracts';
import { describeError, isAuthError, isRetryableError, isRpcError } from '../storage/rpc-error';
import { readJson, writeJson, type KeyValueStore } from '../util/kv';

/** 第一次送出失敗後最多再重試幾次 */
export const MAX_RETRIES = 6;
/** 伺服器沒給 retryAfterMs（例如網路錯誤）時的預設基準毫秒 */
export const DEFAULT_RETRY_AFTER_MS = 1000;
/** 單次等待上限，避免指數成長到好幾分鐘 */
export const MAX_DELAY_MS = 60_000;
export const QUEUE_STORAGE_KEY = 'pt.submitQueue.v1';

export type QueueItemStatus = 'pending' | 'failed';

export interface QueueItem {
  submission: Submission;
  /** 已經重試了幾次（第一次送出不算） */
  retries: number;
  status: QueueItemStatus;
  /** 下一次嘗試的時間（epoch ms）；status=pending 才有意義 */
  nextAttemptAt: number;
  lastError?: string;
  /** 最近一次伺服器要求的等待基準 */
  lastRetryAfterMs?: number;
}

export interface QueueSnapshot {
  pending: number;
  failed: number;
  sent: number;
  inFlight: boolean;
  /** 因為登入過期而暫停（等重新登入後 resume） */
  paused: boolean;
  items: QueueItem[];
}

export interface QueueDeps {
  storage: Pick<StorageApi, 'submit'>;
  kv: KeyValueStore;
  now?: () => number;
  /** 回傳 [0,1) */
  random?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  onChange?: (snap: QueueSnapshot) => void;
  maxRetries?: number;
}

/**
 * 退避等待時間（純函式）：retryAfterMs × 2^(retryNumber-1) × (1 + 0～0.5 抖動)。
 * @param rand01 [0,1) 的隨機數，抖動 = rand01 × 0.5
 */
export function computeBackoffMs(retryAfterMs: number, retryNumber: number, rand01: number): number {
  const base = Math.min(Math.max(retryAfterMs, 1) * 2 ** Math.max(retryNumber - 1, 0), MAX_DELAY_MS);
  const jitter = Math.min(Math.max(rand01, 0), 1) * 0.5;
  return Math.round(base * (1 + jitter));
}

export class SubmitQueue {
  private items: QueueItem[];
  private sent = 0;
  private inFlight = false;
  private paused = false;
  private disposed = false;
  private listeners = new Set<(snap: QueueSnapshot) => void>();
  private timer: unknown;
  private readonly now: () => number;
  private readonly random: () => number;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (h: unknown) => void;
  private readonly maxRetries: number;

  constructor(private readonly deps: QueueDeps) {
    this.now = deps.now ?? (() => Date.now());
    this.random = deps.random ?? (() => Math.random());
    this.setTimer = deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = deps.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
    this.maxRetries = deps.maxRetries ?? MAX_RETRIES;
    this.items = this.load();
    if (deps.onChange) this.listeners.add(deps.onChange);
  }

  /** 訂閱佇列變化（可多個）；回傳取消訂閱函式 */
  subscribe(fn: (snap: QueueSnapshot) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** 載入上次留在 localStorage 的未送出項目（重新整理後繼續送） */
  private load(): QueueItem[] {
    const raw = readJson<unknown>(this.deps.kv, QUEUE_STORAGE_KEY, []);
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (x): x is QueueItem =>
        typeof x === 'object' &&
        x !== null &&
        typeof (x as QueueItem).submission?.submissionId === 'string' &&
        typeof (x as QueueItem).retries === 'number',
    );
  }

  private persist(): void {
    if (this.disposed) return; // 登出清除本機資料後，不能再把佇列寫回去
    writeJson(this.deps.kv, QUEUE_STORAGE_KEY, this.items);
  }

  snapshot(): QueueSnapshot {
    return {
      pending: this.items.filter((i) => i.status === 'pending').length,
      failed: this.items.filter((i) => i.status === 'failed').length,
      sent: this.sent,
      inFlight: this.inFlight,
      paused: this.paused,
      items: this.items.map((i) => ({ ...i })),
    };
  }

  private emit(): void {
    const snap = this.snapshot();
    for (const fn of [...this.listeners]) {
      try {
        fn(snap);
      } catch {
        /* UI 回呼出錯不能影響佇列 */
      }
    }
  }

  /** 加入佇列並立刻嘗試送出。同一個 submissionId 重複加入會被忽略。 */
  enqueue(submission: Submission): void {
    if (this.items.some((i) => i.submission.submissionId === submission.submissionId)) return;
    this.items.push({ submission, retries: 0, status: 'pending', nextAttemptAt: this.now() });
    this.persist();
    this.emit();
    void this.flush();
  }

  /** 重新啟動：載入時如果有殘留項目，呼叫一次即可繼續送 */
  start(): void {
    this.emit();
    void this.flush();
  }

  /** 重新登入後繼續送出（暫停期間沒有消耗任何重試次數） */
  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    this.emit();
    void this.flush();
  }

  /** 把失敗的項目重新排進去（學生按「重新送出」） */
  retryFailed(): void {
    for (const item of this.items) {
      if (item.status === 'failed') {
        item.status = 'pending';
        item.retries = 0;
        item.nextAttemptAt = this.now();
        delete item.lastError;
      }
    }
    this.persist();
    this.emit();
    void this.flush();
  }

  /** 依序送出所有到期的項目；一次只有一個請求在飛。 */
  async flush(): Promise<void> {
    if (this.inFlight || this.paused) return;
    this.inFlight = true;
    this.emit();
    try {
      for (;;) {
        if (this.paused) break;
        const due = this.items.find((i) => i.status === 'pending' && i.nextAttemptAt <= this.now());
        if (!due) break;
        await this.attempt(due);
      }
    } finally {
      this.inFlight = false;
      this.scheduleNext();
      this.emit();
    }
  }

  private async attempt(item: QueueItem): Promise<void> {
    let res: SubmitResponse | undefined;
    let error: unknown;
    try {
      res = await this.deps.storage.submit(item.submission);
    } catch (e) {
      error = e;
    }

    if (res?.ok) {
      this.items = this.items.filter((i) => i !== item);
      this.sent += 1;
      this.persist();
      return;
    }

    // 登入過期：整個佇列暫停，這一筆維持 pending、不增加 retries
    if (isAuthError(error)) {
      this.paused = true;
      item.lastError = describeError(error);
      this.persist();
      return;
    }

    item.lastError = error === undefined ? '伺服器沒有確認收到' : describeError(error);
    const serverWait = isRpcError(error) ? error.retryAfterMs : undefined;
    if (serverWait !== undefined) item.lastRetryAfterMs = serverWait;

    // RATE_LIMITED、FORBIDDEN（班級已封存）、INVALID… 重試也沒用，直接標失敗
    if ((error !== undefined && !isRetryableError(error)) || item.retries >= this.maxRetries) {
      item.status = 'failed';
      this.persist();
      return;
    }

    item.retries += 1;
    const base = serverWait ?? item.lastRetryAfterMs ?? DEFAULT_RETRY_AFTER_MS;
    item.nextAttemptAt = this.now() + computeBackoffMs(base, item.retries, this.random());
    this.persist();
  }

  private scheduleNext(): void {
    if (this.timer !== undefined) {
      this.clearTimer(this.timer);
      this.timer = undefined;
    }
    const pending = this.items.filter((i) => i.status === 'pending');
    if (pending.length === 0 || this.paused) return;
    const next = Math.min(...pending.map((i) => i.nextAttemptAt));
    const wait = Math.max(next - this.now(), 0);
    this.timer = this.setTimer(() => {
      this.timer = undefined;
      void this.flush();
    }, wait);
  }

  /** 測試／卸載用 */
  dispose(): void {
    this.disposed = true;
    if (this.timer !== undefined) this.clearTimer(this.timer);
    this.timer = undefined;
  }
}
