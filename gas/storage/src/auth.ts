import {
  RPC_PROTOCOL_VERSION,
  SESSION_TTL_SECONDS,
  type SessionPayload,
} from '@pt/contracts';
import type { StorageAdapters } from './adapters';
import {
  base64UrlDecodeText,
  base64UrlEncodeBytes,
  base64UrlEncodeText,
  constantTimeEqual,
} from './codec';
import { MESSAGES, RpcError } from './errors';
import {
  CACHE_MAX_TTL_SEC,
  GOOGLE_ISSUERS,
  MAX_DISPLAY_NAME_LENGTH,
  MAX_ID_TOKEN_LENGTH,
  PROPERTY_KEYS,
  SESSION_SECRET_MIN_LENGTH,
  TOKENINFO_URL,
} from './schema';

export interface BackendConfig {
  googleClientId: string;
  sessionSecret: string;
}

/** 呼叫者身分：只來自已驗證的 Session，絕不來自前端傳入的欄位。 */
export interface Caller {
  email: string;
  displayName: string;
  jti: string;
  /** Session 到期時間（Unix 秒），signOut 撤銷名單保存到這個時間 */
  exp: number;
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/**
 * 讀取並檢查指令碼屬性。缺少任一必要設定 → INTERNAL，附上中文設定提示。
 * SPREADSHEET_ID 由試算表 adapter 實際使用，這裡只確認它存在，讓錯誤在最前面一致地出現。
 */
export function readConfig(adapters: StorageAdapters): BackendConfig {
  const read = (key: string): string => (adapters.properties.get(key) ?? '').trim();
  const googleClientId = read(PROPERTY_KEYS.googleClientId);
  const sessionSecret = read(PROPERTY_KEYS.sessionSecret);
  const spreadsheetId = read(PROPERTY_KEYS.spreadsheetId);

  const missing: string[] = [];
  if (!googleClientId) missing.push(PROPERTY_KEYS.googleClientId);
  if (!sessionSecret) missing.push(PROPERTY_KEYS.sessionSecret);
  if (!spreadsheetId) missing.push(PROPERTY_KEYS.spreadsheetId);
  if (missing.length > 0) {
    throw new RpcError(
      'INTERNAL',
      `後端尚未設定完成：缺少指令碼屬性 ${missing.join('、')}。請站長到 Apps Script →「專案設定」→「指令碼屬性」補上（說明見 gas/storage/README.md）。`,
    );
  }
  if (sessionSecret.length < SESSION_SECRET_MIN_LENGTH) {
    throw new RpcError(
      'INTERNAL',
      `後端設定錯誤：SESSION_SECRET 太短（至少 ${SESSION_SECRET_MIN_LENGTH} 字元）。請站長改用隨機產生的長字串（做法見 gas/storage/README.md）。`,
    );
  }
  return { googleClientId, sessionSecret };
}

function nowSec(adapters: StorageAdapters): number {
  return Math.floor(adapters.utilities.nowMs() / 1000);
}

function sign(adapters: StorageAdapters, secret: string, payloadPart: string): string {
  return base64UrlEncodeBytes(adapters.utilities.hmacSha256(secret, payloadPart));
}

export function issueSession(
  adapters: StorageAdapters,
  config: BackendConfig,
  identity: { email: string; displayName: string },
): { token: string; expiresAt: number } {
  const iat = nowSec(adapters);
  const exp = iat + SESSION_TTL_SECONDS;
  const payload: SessionPayload = {
    email: identity.email,
    displayName: identity.displayName,
    jti: adapters.utilities.randomId(),
    iat,
    exp,
    v: RPC_PROTOCOL_VERSION,
  };
  const payloadPart = base64UrlEncodeText(JSON.stringify(payload));
  return { token: `${payloadPart}.${sign(adapters, config.sessionSecret, payloadPart)}`, expiresAt: exp };
}

function revokedKey(jti: string): string {
  return `revoked:${jti}`;
}

/**
 * 驗證 Session：先驗 HMAC（常數時間比較），再解析 payload。
 * 簽章錯、格式錯、已撤銷 → AUTH_REQUIRED；簽章正確但過期 → AUTH_EXPIRED。
 */
export function verifySession(
  adapters: StorageAdapters,
  config: BackendConfig,
  token: unknown,
): Caller {
  if (typeof token !== 'string' || token.length === 0 || token.length > 4096) {
    throw new RpcError('AUTH_REQUIRED', MESSAGES.authRequired);
  }
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new RpcError('AUTH_REQUIRED', MESSAGES.authRequired);
  }
  const [payloadPart, sigPart] = parts as [string, string];
  const expected = sign(adapters, config.sessionSecret, payloadPart);
  if (!constantTimeEqual(expected, sigPart)) {
    throw new RpcError('AUTH_REQUIRED', MESSAGES.authRequired);
  }

  const payload = parsePayload(payloadPart);
  if (!payload) {
    throw new RpcError('AUTH_REQUIRED', MESSAGES.authRequired);
  }
  if (payload.exp <= nowSec(adapters)) {
    throw new RpcError('AUTH_EXPIRED', MESSAGES.authExpired);
  }
  if (adapters.cache.get(revokedKey(payload.jti)) !== null) {
    throw new RpcError('AUTH_REQUIRED', MESSAGES.authRequired);
  }
  return { email: payload.email, displayName: payload.displayName, jti: payload.jti, exp: payload.exp };
}

function parsePayload(payloadPart: string): SessionPayload | null {
  const json = base64UrlDecodeText(payloadPart);
  if (json === null) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  if (
    typeof p.email !== 'string' ||
    p.email.length === 0 ||
    typeof p.displayName !== 'string' ||
    typeof p.jti !== 'string' ||
    p.jti.length === 0 ||
    typeof p.iat !== 'number' ||
    typeof p.exp !== 'number' ||
    !Number.isFinite(p.exp) ||
    p.v !== RPC_PROTOCOL_VERSION
  ) {
    return null;
  }
  return p as unknown as SessionPayload;
}

/** 把 jti 記入撤銷名單，保存到 Session 到期為止（CacheService 上限 6 小時 = Session TTL）。 */
export function revokeSession(adapters: StorageAdapters, caller: Caller): void {
  const remaining = caller.exp - nowSec(adapters);
  const ttl = Math.min(CACHE_MAX_TTL_SEC, Math.max(1, Math.ceil(remaining)));
  adapters.cache.put(revokedKey(caller.jti), '1', ttl);
}

// ── signIn ──

function decodeJwtPayload(idToken: string): Record<string, unknown> | null {
  const parts = idToken.split('.');
  if (parts.length !== 3 || !parts[1]) return null;
  const json = base64UrlDecodeText(parts[1]);
  if (json === null) return null;
  try {
    const raw: unknown = JSON.parse(json);
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function toSeconds(value: unknown): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim() !== '') return Number(value);
  return Number.NaN;
}

function tokenInvalid(): RpcError {
  return new RpcError('TOKEN_INVALID', MESSAGES.tokenInvalid);
}

/**
 * 驗證 Google ID token 並簽發 Session。
 * 1) 先解 JWT payload（不驗簽）檢查 aud／exp，不符直接拒絕，省下外連；
 * 2) 再呼叫 tokeninfo，以 Google 的回應為準驗證 aud、iss、exp、email_verified（字串 'true'）。
 */
export function signIn(
  adapters: StorageAdapters,
  config: BackendConfig,
  idToken: unknown,
): { identity: { email: string; displayName: string }; token: string; expiresAt: number } {
  if (typeof idToken !== 'string' || idToken.length === 0 || idToken.length > MAX_ID_TOKEN_LENGTH) {
    throw tokenInvalid();
  }
  const now = nowSec(adapters);

  const claims = decodeJwtPayload(idToken);
  if (!claims || claims.aud !== config.googleClientId || !(toSeconds(claims.exp) > now)) {
    throw tokenInvalid();
  }

  let response;
  try {
    response = adapters.urlFetch.get(`${TOKENINFO_URL}${encodeURIComponent(idToken)}`);
  } catch {
    throw new RpcError('INTERNAL', MESSAGES.tokenServiceDown);
  }
  if (response.status >= 400 && response.status < 500) {
    // Google 對無效／過期的 token 回 400
    throw tokenInvalid();
  }
  if (response.status !== 200) {
    throw new RpcError('INTERNAL', MESSAGES.tokenServiceDown);
  }

  let info: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(response.body);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('shape');
    info = parsed as Record<string, unknown>;
  } catch {
    throw new RpcError('INTERNAL', MESSAGES.tokenServiceDown);
  }

  const issuerOk = typeof info.iss === 'string' && GOOGLE_ISSUERS.includes(info.iss);
  if (
    info.aud !== config.googleClientId ||
    !issuerOk ||
    !(toSeconds(info.exp) > now) ||
    info.email_verified !== 'true' ||
    typeof info.email !== 'string'
  ) {
    throw tokenInvalid();
  }
  const email = normalizeEmail(info.email);
  // 上限 200：email 會被用在 CacheService 鍵（上限 250 字元）
  if (!email || email.indexOf('@') <= 0 || email.length > 200) {
    throw tokenInvalid();
  }

  const rawName = typeof info.name === 'string' ? info.name.trim() : '';
  const displayName = (rawName || email.slice(0, email.indexOf('@'))).slice(0, MAX_DISPLAY_NAME_LENGTH);

  const identity = { email, displayName };
  const session = issueSession(adapters, config, identity);
  return { identity, token: session.token, expiresAt: session.expiresAt };
}
