/**
 * 前端（Vercel）↔ GAS Web App（doPost）的 RPC 與登入 Session 契約（v2）。
 *
 * ── 請求 ──
 * fetch(GAS_API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
 *                      body: JSON.stringify(RpcRequest), credentials: 'omit', redirect: 'follow' })
 * text/plain 是 simple request，不觸發 CORS preflight；GAS 會 302 轉到 script.googleusercontent.com 回 JSON。
 *
 * ── 登入流程 ──
 * 1. 前端以 Google Identity Services 取得 ID token（只要 openid email profile）。
 * 2. 呼叫 method = 'signIn'，args = [idToken]。後端以 UrlFetchApp 呼叫
 *    https://oauth2.googleapis.com/tokeninfo?id_token=… 驗證：
 *    aud === Script Property GOOGLE_CLIENT_ID、iss ∈ {accounts.google.com, https://accounts.google.com}、
 *    exp 未過期、email_verified === 'true'（tokeninfo 回字串）。不檢查網域（開放所有 Google 帳號）。
 * 3. 驗證通過後，後端簽發 Session token（見 SESSION_*）並回傳 SignInResult。
 * 4. 前端把 sessionToken 存在 sessionStorage（關掉瀏覽器即失效，適合共用電腦），
 *    之後所有呼叫帶 session，後端只驗 HMAC，不再外連。
 * 5. Session 過期 → 回 AUTH_EXPIRED，前端重新走 GIS 取得 ID token 再 signIn。
 *
 * ── Session token 格式 ──
 * base64url(JSON SessionPayload) + "." + base64url(HMAC-SHA256(payload 部分, Script Property SESSION_SECRET))
 * SESSION_SECRET 為 ≥ 32 bytes 隨機字串，只存在 GAS 的指令碼屬性，不進 repo。
 */

import type { StorageApi, WhoAmI } from './storage';

export const RPC_PROTOCOL_VERSION = 2;
/** Session 有效時間：8 小時（涵蓋一天課程） */
export const SESSION_TTL_SECONDS = 8 * 60 * 60;

export interface SessionPayload {
  /** 已驗證的 Google 帳號 email（小寫） */
  email: string;
  /** 簽發時間、到期時間（Unix 秒） */
  iat: number;
  exp: number;
  /** 協定版本，變更格式時遞增使舊 Session 失效 */
  v: typeof RPC_PROTOCOL_VERSION;
}

export type RpcMethod = keyof StorageApi;

export type RpcRequest =
  | { v: typeof RPC_PROTOCOL_VERSION; method: 'signIn'; args: [idToken: string]; clientVersion: string }
  | { v: typeof RPC_PROTOCOL_VERSION; method: RpcMethod; args: unknown[]; session: string; clientVersion: string };

export interface SignInResult {
  sessionToken: string;
  /** Unix 秒 */
  expiresAt: number;
  /** 顯示用；前端不得把 email 送回後端作為身分 */
  email: string;
  displayName: string;
  me: WhoAmI;
}

export type RpcErrorCode =
  | 'AUTH_REQUIRED'   // 沒帶 session 或 session 無效
  | 'AUTH_EXPIRED'    // session 過期 → 前端重新登入
  | 'TOKEN_INVALID'   // signIn 的 ID token 驗證失敗
  | 'FORBIDDEN'       // 權限不足（非老師、非本班、非開班老師）
  | 'NOT_FOUND'
  | 'INVALID'         // 參數格式錯誤
  | 'RATE_LIMITED'    // 頻率限制；附 retryAfterMs
  | 'BUSY'            // 拿不到鎖或併發上限；附 retryAfterMs，可重試
  | 'VERSION'         // 協定版本不符 → 前端提示重新整理
  | 'INTERNAL';

export type RpcResponse<T = unknown> =
  | { ok: true; result: T }
  | { ok: false; error: RpcErrorCode; message: string; retryAfterMs?: number };

/** 可重試的錯誤（前端提交佇列依此決定退避重試） */
export const RETRYABLE_RPC_ERRORS: readonly RpcErrorCode[] = ['BUSY', 'RATE_LIMITED', 'INTERNAL'];
