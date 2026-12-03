/**
 * RpcStorage：以 fetch POST 呼叫 GAS Web App 的 doPost，實作 `StorageApi`（協定見 contracts 的 rpc.ts）。
 *
 *  - `Content-Type: text/plain;charset=utf-8`：simple request，不觸發 CORS preflight（GAS 不支援 OPTIONS）；
 *  - `credentials: 'omit'`、`redirect: 'follow'`（GAS 會 302 到 script.googleusercontent.com）；
 *  - 身分一律是 Session（sessionStorage 裡的 token），前端不送 email；
 *  - 失敗一律丟 `RpcError`：伺服器回的錯誤碼原樣帶出（含 retryAfterMs），連不上／逾時／格式不對另有
 *    NETWORK／TIMEOUT／BAD_RESPONSE，提交佇列依此決定要不要重試。
 */

import {
  RPC_PROTOCOL_VERSION,
  type BatchResultRow,
  type ClassAIEntry,
  type ClassInfo,
  type GhostEntry,
  type JoinClassResult,
  type LeaderboardRow,
  type RpcMethod,
  type RpcRequest,
  type RpcResponse,
  type SignInResult,
  type SolutionResult,
  type StorageApi,
  type Submission,
  type SubmitResponse,
  type WhoAmI,
} from '@pt/contracts';
import { CLIENT_VERSION } from '../submit/build';
import { RpcError, SERVER_ERROR_CODES } from './rpc-error';
import type { SessionStore } from './session-store';

export const DEFAULT_TIMEOUT_MS = 60_000;
/** 批次寫入、匯出較慢 */
export const DEFAULT_TEACHER_TIMEOUT_MS = 180_000;

export interface RpcStorageOptions {
  /** GAS Web App 網址（https://script.google.com/macros/s/…/exec） */
  url: string;
  session: Pick<SessionStore, 'token'>;
  clientVersion?: string;
  /** 測試時傳假的 fetch */
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  teacherTimeoutMs?: number;
}

/** 登入用的額外介面（不屬於 StorageApi：還沒有 Session 時才呼叫） */
export interface SignInApi {
  signIn(idToken: string): Promise<SignInResult>;
}

/** 尾端的 undefined 不送（JSON 陣列會把它變成 null） */
function trimTrailingUndefined(args: unknown[]): unknown[] {
  let n = args.length;
  while (n > 0 && args[n - 1] === undefined) n -= 1;
  return args.slice(0, n);
}

export class RpcStorage implements StorageApi, SignInApi {
  private readonly fetchFn: typeof fetch;
  private readonly timeoutMs: number;
  private readonly teacherTimeoutMs: number;
  private readonly clientVersion: string;

  constructor(private readonly opts: RpcStorageOptions) {
    this.fetchFn = opts.fetchFn ?? ((input, init) => globalThis.fetch(input, init));
    this.timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.teacherTimeoutMs = opts.teacherTimeoutMs ?? DEFAULT_TEACHER_TIMEOUT_MS;
    this.clientVersion = opts.clientVersion ?? CLIENT_VERSION;
  }

  /** 送出一個 RpcRequest，解析 RpcResponse；失敗丟 RpcError */
  private async post<T>(req: RpcRequest, timeoutMs: number): Promise<T> {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    let text: string;
    let status = 0;
    try {
      const res = await this.fetchFn(this.opts.url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(req),
        credentials: 'omit',
        redirect: 'follow',
        signal: controller.signal,
      });
      status = res.status;
      text = await res.text();
    } catch (e) {
      if (timedOut) throw new RpcError('TIMEOUT', '伺服器太久沒有回應');
      throw new RpcError('NETWORK', e instanceof Error ? e.message : '連不上伺服器');
    } finally {
      clearTimeout(timer);
    }

    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      // GAS 在配額用盡、部署權限錯誤時會回 HTML 頁面
      throw new RpcError('BAD_RESPONSE', `伺服器回應不是 JSON（HTTP ${status}）`);
    }
    if (typeof body !== 'object' || body === null || typeof (body as { ok?: unknown }).ok !== 'boolean') {
      throw new RpcError('BAD_RESPONSE', '伺服器回應格式不對');
    }
    const resp = body as RpcResponse<T>;
    if (resp.ok) return resp.result;
    const code = SERVER_ERROR_CODES.includes(resp.error) ? resp.error : 'INTERNAL';
    const retryAfter = typeof resp.retryAfterMs === 'number' && Number.isFinite(resp.retryAfterMs) ? resp.retryAfterMs : undefined;
    throw new RpcError(code, typeof resp.message === 'string' ? resp.message : '', retryAfter);
  }

  private call<T>(method: RpcMethod, args: unknown[], teacher = false): Promise<T> {
    const session = this.opts.session.token();
    if (!session) return Promise.reject(new RpcError('AUTH_REQUIRED', '尚未登入'));
    return this.post<T>(
      { v: RPC_PROTOCOL_VERSION, method, args: trimTrailingUndefined(args), session, clientVersion: this.clientVersion },
      teacher ? this.teacherTimeoutMs : this.timeoutMs,
    );
  }

  signIn(idToken: string): Promise<SignInResult> {
    return this.post<SignInResult>(
      { v: RPC_PROTOCOL_VERSION, method: 'signIn', args: [idToken], clientVersion: this.clientVersion },
      this.timeoutMs,
    );
  }

  // ── 所有登入者 ──
  whoami(): Promise<WhoAmI> {
    return this.call('whoami', []);
  }
  joinClass(code: string): Promise<JoinClassResult> {
    return this.call('joinClass', [code]);
  }
  submit(s: Submission): Promise<SubmitResponse> {
    return this.call('submit', [s]);
  }
  listGhosts(classId: string, levelId: string, limit?: number): Promise<GhostEntry[]> {
    return this.call('listGhosts', [classId, levelId, limit]);
  }
  leaderboard(classId: string): Promise<LeaderboardRow[]> {
    return this.call('leaderboard', [classId]);
  }
  getSolution(classId: string, levelId: string): Promise<SolutionResult> {
    return this.call('getSolution', [classId, levelId]);
  }
  listReleasedSolutions(classId: string): Promise<string[]> {
    return this.call('listReleasedSolutions', [classId]);
  }
  signOut(): Promise<{ ok: true }> {
    return this.call('signOut', []);
  }

  // ── 老師 ──
  createClass(name: string): Promise<ClassInfo> {
    return this.call('createClass', [name], true);
  }
  setClassArchived(classId: string, archived: boolean): Promise<ClassInfo> {
    return this.call('setClassArchived', [classId, archived], true);
  }
  resetJoinCode(classId: string): Promise<ClassInfo> {
    return this.call('resetJoinCode', [classId], true);
  }
  setSolutionReleased(classId: string, levelId: string, released: boolean): Promise<{ ok: true }> {
    return this.call('setSolutionReleased', [classId, levelId, released], true);
  }
  listClassAIs(classId: string, levelId: string): Promise<ClassAIEntry[]> {
    return this.call('listClassAIs', [classId, levelId], true);
  }
  submitBatchResults(rows: BatchResultRow[]): Promise<SubmitResponse> {
    return this.call('submitBatchResults', [rows], true);
  }
  exportGradesCsv(classId: string): Promise<string> {
    return this.call('exportGradesCsv', [classId], true);
  }
}
