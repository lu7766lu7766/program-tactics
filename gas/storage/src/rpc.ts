import {
  RPC_PROTOCOL_VERSION,
  type RpcErrorCode,
  type RpcMethod,
  type RpcResponse,
  type SignInResult,
} from '@pt/contracts';
import type { DoPostEvent, StorageAdapters } from './adapters';
import { readConfig, signIn, verifySession, type BackendConfig, type Caller } from './auth';
import { MESSAGES, RpcError } from './errors';
import { MAX_RPC_BODY_CHARS } from './schema';
import { createSyncStorage, type SyncStorageApi } from './storage-service';

type Handler = (api: SyncStorageApi, args: unknown[]) => unknown;

/**
 * 白名單：只有這張表裡的方法能被 RPC 呼叫。
 * 型別為 Record<RpcMethod, …>，契約新增方法時這裡會編譯失敗，提醒補上。
 */
const HANDLERS: Record<RpcMethod, Handler> = {
  whoami: (api) => api.whoami(),
  joinClass: (api, a) => api.joinClass(a[0] as string),
  submit: (api, a) => api.submit(a[0] as Parameters<SyncStorageApi['submit']>[0]),
  listGhosts: (api, a) => api.listGhosts(a[0] as string, a[1] as string, a[2] as number | undefined),
  leaderboard: (api, a) => api.leaderboard(a[0] as string),
  getSolution: (api, a) => api.getSolution(a[0] as string, a[1] as string),
  listReleasedSolutions: (api, a) => api.listReleasedSolutions(a[0] as string),
  signOut: (api) => api.signOut(),
  createClass: (api, a) => api.createClass(a[0] as string),
  setClassArchived: (api, a) => api.setClassArchived(a[0] as string, a[1] as boolean),
  resetJoinCode: (api, a) => api.resetJoinCode(a[0] as string),
  setSolutionReleased: (api, a) =>
    api.setSolutionReleased(a[0] as string, a[1] as string, a[2] as boolean),
  listClassAIs: (api, a) => api.listClassAIs(a[0] as string, a[1] as string),
  submitBatchResults: (api, a) =>
    api.submitBatchResults(a[0] as Parameters<SyncStorageApi['submitBatchResults']>[0]),
  exportGradesCsv: (api, a) => api.exportGradesCsv(a[0] as string),
};

function fail(error: RpcErrorCode, message: string, retryAfterMs?: number): RpcResponse<never> {
  return retryAfterMs === undefined
    ? { ok: false, error, message }
    : { ok: false, error, message, retryAfterMs };
}

function toErrorResponse(adapters: StorageAdapters, err: unknown): RpcResponse<never> {
  if (err instanceof RpcError) {
    return fail(err.code, err.message, err.retryAfterMs);
  }
  // 非預期錯誤：只記錄錯誤本身，不記錄請求內容（可能含學生程式碼與帳號）
  adapters.log?.(`unexpected error: ${err instanceof Error ? `${err.name}: ${err.message}` : String(err)}`);
  return fail('INTERNAL', MESSAGES.internal);
}

/** 處理一個 RPC 請求本文（JSON 字串），永遠回傳 RpcResponse，不丟例外。 */
export function handleRpc(adapters: StorageAdapters, body: string | undefined): RpcResponse {
  try {
    if (typeof body !== 'string' || body.length === 0 || body.length > MAX_RPC_BODY_CHARS) {
      throw new RpcError('INVALID', '請求內容空白或過大。');
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch {
      throw new RpcError('INVALID', '請求格式錯誤（不是合法的 JSON）。');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new RpcError('INVALID', '請求格式錯誤。');
    }
    const req = parsed as Record<string, unknown>;

    if (req.v !== RPC_PROTOCOL_VERSION) {
      throw new RpcError('VERSION', MESSAGES.version);
    }
    if (typeof req.method !== 'string' || !Array.isArray(req.args)) {
      throw new RpcError('INVALID', '請求格式錯誤（缺少 method 或 args）。');
    }
    const config: BackendConfig = readConfig(adapters);
    const args = req.args as unknown[];

    if (req.method === 'signIn') {
      const result = signIn(adapters, config, args[0]);
      const caller: Caller = {
        email: result.identity.email,
        displayName: result.identity.displayName,
        jti: '',
        exp: result.expiresAt,
      };
      const me = createSyncStorage(adapters, caller).whoami();
      const data: SignInResult = { sessionToken: result.token, expiresAt: result.expiresAt, me };
      return { ok: true, result: data };
    }

    if (!Object.prototype.hasOwnProperty.call(HANDLERS, req.method)) {
      throw new RpcError('INVALID', '不支援的方法。');
    }
    const caller = verifySession(adapters, config, req.session);
    const handler = HANDLERS[req.method as RpcMethod];
    return { ok: true, result: handler(createSyncStorage(adapters, caller), args) };
  } catch (err) {
    return toErrorResponse(adapters, err);
  }
}

/** GAS doPost：把 RpcResponse 以 JSON 輸出（ContentService）。 */
export function handleDoPost(adapters: StorageAdapters, e?: DoPostEvent): unknown {
  const response = handleRpc(adapters, e?.postData?.contents);
  return adapters.content.createJson(JSON.stringify(response));
}

export const API_NOTICE_TEXT = [
  '戰棋程式課 API',
  '',
  '這個網址是「戰棋程式課」的後端 API 位址，不是給人直接開啟的網頁。',
  '請從老師提供的工作台網址進入；若你是站長，請把這個網址填入 Vercel 的環境變數 VITE_GAS_API_URL。',
].join('\n');

/** GAS doGet：只回一段簡短的中文說明。 */
export function handleDoGet(adapters: StorageAdapters): unknown {
  return adapters.content.createText(API_NOTICE_TEXT);
}
