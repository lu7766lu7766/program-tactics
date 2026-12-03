/** RPC 錯誤：伺服器回的 RpcErrorCode，加上前端自己產生的連線類錯誤。 */

import type { RpcErrorCode } from '@pt/contracts';

/** 前端自己產生的錯誤（沒有拿到伺服器的正常回應） */
export type ClientErrorCode = 'NETWORK' | 'TIMEOUT' | 'BAD_RESPONSE';
export type RpcClientErrorCode = RpcErrorCode | ClientErrorCode;

export const SERVER_ERROR_CODES: readonly RpcErrorCode[] = [
  'AUTH_REQUIRED',
  'AUTH_EXPIRED',
  'TOKEN_INVALID',
  'FORBIDDEN',
  'NOT_FOUND',
  'INVALID',
  'RATE_LIMITED',
  'BUSY',
  'VERSION',
  'INTERNAL',
];

export class RpcError extends Error {
  readonly name = 'RpcError';

  constructor(
    readonly code: RpcClientErrorCode,
    message: string,
    readonly retryAfterMs?: number,
  ) {
    super(message);
  }
}

export function isRpcError(e: unknown): e is RpcError {
  return e instanceof RpcError;
}

/** 需要重新登入的錯誤 */
export function isAuthError(e: unknown): boolean {
  return isRpcError(e) && (e.code === 'AUTH_EXPIRED' || e.code === 'AUTH_REQUIRED');
}

/**
 * 可以自動退避重試的錯誤：契約的 BUSY／INTERNAL，加上沒拿到正常回應的連線問題。
 * 不是 RpcError 的例外（例如其他程式丟的 Error）也視為可重試。
 */
export function isRetryableError(e: unknown): boolean {
  if (!isRpcError(e)) return true;
  return e.code === 'BUSY' || e.code === 'INTERNAL' || e.code === 'NETWORK' || e.code === 'TIMEOUT' || e.code === 'BAD_RESPONSE';
}

/** 毫秒 → 至少 1 的整數分鐘（RATE_LIMITED 顯示「請等 N 分鐘」） */
export function waitMinutes(ms: number | undefined): number {
  if (ms === undefined || !Number.isFinite(ms) || ms <= 0) return 1;
  return Math.max(1, Math.ceil(ms / 60_000));
}

/** 給學生／老師看的中文說明（依錯誤碼；不顯示伺服器原文，避免洩漏內部訊息） */
export function describeError(e: unknown): string {
  if (!isRpcError(e)) return e instanceof Error && e.message ? e.message : '發生未知的錯誤';
  switch (e.code) {
    case 'AUTH_REQUIRED':
    case 'AUTH_EXPIRED':
      return '登入已過期，請重新登入。';
    case 'TOKEN_INVALID':
      return 'Google 登入驗證失敗，請再試一次。';
    case 'FORBIDDEN':
      return '你沒有權限做這件事（可能不在這個班級，或這個班級已結束）。';
    case 'NOT_FOUND':
      return '找不到資料，請重新整理後再試。';
    case 'INVALID':
      return '送出的資料格式不正確。';
    case 'RATE_LIMITED':
      return `嘗試太多次，請等 ${waitMinutes(e.retryAfterMs)} 分鐘後再試。`;
    case 'BUSY':
      return '伺服器目前很忙，請稍後再試。';
    case 'VERSION':
      return '網頁版本太舊，請重新整理頁面。';
    case 'NETWORK':
      return '連不上伺服器，請檢查網路。';
    case 'TIMEOUT':
      return '伺服器太久沒有回應，請稍後再試。';
    case 'BAD_RESPONSE':
      return '伺服器回應格式不對，請稍後再試。';
    default:
      return '伺服器發生錯誤，請稍後再試。';
  }
}
