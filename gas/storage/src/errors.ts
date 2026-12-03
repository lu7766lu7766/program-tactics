import type { RpcErrorCode } from '@pt/contracts';

/**
 * 後端內部丟出的「已分類錯誤」，由 rpc.ts 統一轉成 RpcResponse。
 * message 一律是給學生／老師看的繁體中文；不得塞入內部細節（堆疊、試算表 ID、金鑰）。
 */
export class RpcError extends Error {
  readonly code: RpcErrorCode;
  readonly retryAfterMs?: number;

  constructor(code: RpcErrorCode, message: string, retryAfterMs?: number) {
    super(message);
    this.name = 'RpcError';
    this.code = code;
    if (retryAfterMs !== undefined) {
      this.retryAfterMs = retryAfterMs;
    }
  }
}

export const MESSAGES = {
  authRequired: '尚未登入或登入資訊無效，請重新登入。',
  authExpired: '登入已過期，請重新登入。',
  tokenInvalid: 'Google 登入憑證驗證失敗，請重新登入。',
  tokenServiceDown: '暫時無法連線到 Google 驗證服務，請稍後再試。',
  busy: '目前同時送出的人較多，請稍候幾秒後自動重試。',
  internal: '系統發生錯誤，請稍後再試；若持續發生請通知老師。',
  version: '工作台版本與伺服器不符，請重新整理頁面。',
  notMember: '你不是這個班級的成員。',
  notTeacher: '只有老師可以使用這個功能。',
  notOwner: '只有開這個班的老師可以進行這項操作。',
  classNotFound: '找不到這個班級。',
  classArchived: '這個班級已封存，無法再提交。',
} as const;
