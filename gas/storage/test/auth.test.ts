import { RPC_PROTOCOL_VERSION, SESSION_TTL_SECONDS, type SessionPayload } from '@pt/contracts';
import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  base64UrlDecodeText,
  base64UrlEncodeBytes,
  base64UrlEncodeText,
  constantTimeEqual,
  handleRpc,
} from '../src';
import { TEST_CLIENT_ID, TEST_SESSION_SECRET, fakeIdToken } from './fake-adapters';
import { createHarness } from './harness';

const EMAIL = 'student01@example.com';

function decodePayload(token: string): SessionPayload {
  const part = token.split('.')[0] ?? '';
  return JSON.parse(base64UrlDecodeText(part) ?? '{}') as SessionPayload;
}

function signPayload(payload: unknown, secret = TEST_SESSION_SECRET): string {
  const part = base64UrlEncodeText(JSON.stringify(payload));
  const sig = base64UrlEncodeBytes(Array.from(createHmac('sha256', secret).update(part).digest()));
  return `${part}.${sig}`;
}

describe('signIn：ID token 驗證', () => {
  it('成功：回傳可驗證的 Session，內容符合契約，且不寫入任何資料表', () => {
    const h = createHarness();
    const res = h.signInRaw(h.idToken('Student01@Example.com ', { name: '王小明' }));
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const payload = decodePayload(res.result.sessionToken);
    expect(payload.email).toBe(EMAIL);
    expect(payload.displayName).toBe('王小明');
    expect(payload.v).toBe(RPC_PROTOCOL_VERSION);
    expect(payload.jti.length).toBeGreaterThanOrEqual(32); // ≥ 16 bytes 的 hex
    expect(payload.exp - payload.iat).toBe(SESSION_TTL_SECONDS);
    expect(res.result.expiresAt).toBe(payload.exp);
    expect(res.result.me).toEqual({ email: EMAIL, displayName: '王小明', role: 'student', classes: [] });

    // 簽發出來的 Session 可以用來呼叫 API
    const me = h.ok(res.result.sessionToken, 'whoami');
    expect(me.email).toBe(EMAIL);

    // signIn／whoami 不寫入任何資料列
    for (const sheet of h.ctx.sheets.values()) {
      expect(sheet.rows).toHaveLength(0);
    }
    expect(h.ctx.fetchCalls).toHaveLength(1);
    expect(h.ctx.fetchCalls[0]?.url).toContain('https://oauth2.googleapis.com/tokeninfo?id_token=');
  });

  it('email 過長（會超出快取鍵長度上限）→ TOKEN_INVALID', () => {
    const h = createHarness();
    expect(h.signInRaw(h.idToken(`${'a'.repeat(200)}@example.com`))).toMatchObject({ ok: false, error: 'TOKEN_INVALID' });
  });

  it('displayName 缺少時改用 email 的 @ 前段', () => {
    const h = createHarness();
    const res = h.signInRaw(h.idToken(EMAIL, { name: undefined }));
    expect(res.ok && res.result.me.displayName).toBe('student01');
  });

  it('接受兩種 iss 寫法', () => {
    const h = createHarness();
    expect(h.signInRaw(h.idToken(EMAIL, { iss: 'accounts.google.com' })).ok).toBe(true);
    expect(h.signInRaw(h.idToken(EMAIL, { iss: 'https://accounts.google.com' })).ok).toBe(true);
  });

  it('JWT payload 的 aud 不符：直接 TOKEN_INVALID，不對外連線', () => {
    const h = createHarness();
    const res = h.signInRaw(h.idToken(EMAIL, { aud: 'someone-else.apps.googleusercontent.com' }));
    expect(res).toMatchObject({ ok: false, error: 'TOKEN_INVALID' });
    expect(h.ctx.fetchCalls).toHaveLength(0);
  });

  it('JWT payload 已過期：直接 TOKEN_INVALID，不對外連線', () => {
    const h = createHarness();
    const res = h.signInRaw(h.idToken(EMAIL, { exp: h.ctx.nowSec() - 10 }));
    expect(res).toMatchObject({ ok: false, error: 'TOKEN_INVALID' });
    expect(h.ctx.fetchCalls).toHaveLength(0);
  });

  it('格式不是 JWT／空字串／過長：TOKEN_INVALID，不對外連線', () => {
    const h = createHarness();
    for (const token of ['', 'abc', 'a.b', 'a.!!!.c', `x.${base64UrlEncodeText('[1]')}.z`, 'x'.repeat(5000)]) {
      expect(h.signInRaw(token)).toMatchObject({ ok: false, error: 'TOKEN_INVALID' });
    }
    expect(h.signInRaw(123 as unknown as string)).toMatchObject({ ok: false, error: 'TOKEN_INVALID' });
    expect(h.ctx.fetchCalls).toHaveLength(0);
  });

  it('tokeninfo 回覆的 aud 不符 → TOKEN_INVALID', () => {
    const h = createHarness();
    h.ctx.setFetchHandler(() => ({
      status: 200,
      body: JSON.stringify({
        aud: 'other',
        iss: 'accounts.google.com',
        exp: String(h.ctx.nowSec() + 600),
        email: EMAIL,
        email_verified: 'true',
      }),
    }));
    expect(h.signInRaw(h.idToken(EMAIL))).toMatchObject({ ok: false, error: 'TOKEN_INVALID' });
  });

  it('tokeninfo 回覆的 iss 不符或 exp 已過 → TOKEN_INVALID', () => {
    const h = createHarness();
    const base = { aud: TEST_CLIENT_ID, email: EMAIL, email_verified: 'true' };
    h.ctx.setFetchHandler(() => ({
      status: 200,
      body: JSON.stringify({ ...base, iss: 'https://evil.example.com', exp: String(h.ctx.nowSec() + 600) }),
    }));
    expect(h.signInRaw(h.idToken(EMAIL))).toMatchObject({ ok: false, error: 'TOKEN_INVALID' });

    h.ctx.setFetchHandler(() => ({
      status: 200,
      body: JSON.stringify({ ...base, iss: 'accounts.google.com', exp: String(h.ctx.nowSec() - 5) }),
    }));
    expect(h.signInRaw(h.idToken(EMAIL))).toMatchObject({ ok: false, error: 'TOKEN_INVALID' });
  });

  it("email_verified 為 'false'（或布林值、缺少）→ TOKEN_INVALID", () => {
    const h = createHarness();
    for (const verified of ['false', false, true, undefined]) {
      const res = h.signInRaw(h.idToken(EMAIL, { email_verified: verified }));
      if (verified === true) {
        // 預設 fake 會把布林值轉成字串 'true'，等同 Google 的行為
        expect(res.ok).toBe(true);
      } else {
        expect(res).toMatchObject({ ok: false, error: 'TOKEN_INVALID' });
      }
    }
    // tokeninfo 若直接回布林 true（不是字串），依契約不通過
    h.ctx.setFetchHandler(() => ({
      status: 200,
      body: JSON.stringify({
        aud: TEST_CLIENT_ID,
        iss: 'accounts.google.com',
        exp: String(h.ctx.nowSec() + 600),
        email: EMAIL,
        email_verified: true,
      }),
    }));
    expect(h.signInRaw(h.idToken(EMAIL))).toMatchObject({ ok: false, error: 'TOKEN_INVALID' });
  });

  it('tokeninfo 4xx → TOKEN_INVALID；5xx／網路錯誤／非 JSON → INTERNAL（可重試）', () => {
    const h = createHarness();
    h.ctx.setFetchHandler(() => ({ status: 400, body: '{"error":"invalid_token"}' }));
    expect(h.signInRaw(h.idToken(EMAIL))).toMatchObject({ ok: false, error: 'TOKEN_INVALID' });

    h.ctx.setFetchHandler(() => ({ status: 503, body: '' }));
    expect(h.signInRaw(h.idToken(EMAIL))).toMatchObject({ ok: false, error: 'INTERNAL' });

    h.ctx.setFetchHandler(() => 'throw');
    const thrown = h.signInRaw(h.idToken(EMAIL));
    expect(thrown).toMatchObject({ ok: false, error: 'INTERNAL' });
    expect(JSON.stringify(thrown)).not.toContain('network down'); // 不洩漏內部錯誤

    h.ctx.setFetchHandler(() => ({ status: 200, body: '<html>oops</html>' }));
    expect(h.signInRaw(h.idToken(EMAIL))).toMatchObject({ ok: false, error: 'INTERNAL' });
  });
});

describe('指令碼屬性檢查', () => {
  it.each(['GOOGLE_CLIENT_ID', 'SESSION_SECRET', 'SPREADSHEET_ID'])('缺少 %s → INTERNAL 並附中文提示', (key) => {
    const h = createHarness();
    const token = h.idToken(EMAIL);
    h.ctx.properties.delete(key);
    const res = h.signInRaw(token);
    expect(res).toMatchObject({ ok: false, error: 'INTERNAL' });
    if (!res.ok) {
      expect(res.message).toContain(key);
      expect(res.message).toMatch(/指令碼屬性/);
    }
    expect(h.ctx.fetchCalls).toHaveLength(0);
  });

  it('SESSION_SECRET 太短 → INTERNAL', () => {
    const h = createHarness();
    h.ctx.properties.set('SESSION_SECRET', 'too-short');
    const res = h.signInRaw(h.idToken(EMAIL));
    expect(res).toMatchObject({ ok: false, error: 'INTERNAL' });
    if (!res.ok) expect(res.message).toContain('SESSION_SECRET');
  });

  it('已簽入的 Session 在設定遺失時，一般呼叫同樣回 INTERNAL（不放行）', () => {
    const h = createHarness();
    const token = h.login(EMAIL);
    h.ctx.properties.delete('SESSION_SECRET');
    expect(h.err(token, 'whoami').error).toBe('INTERNAL');
  });
});

describe('Session 驗證', () => {
  it('竄改 payload（沿用舊簽章）→ AUTH_REQUIRED', () => {
    const h = createHarness();
    const token = h.login(EMAIL);
    const [payloadPart, sig] = token.split('.') as [string, string];
    const payload = JSON.parse(base64UrlDecodeText(payloadPart) ?? '{}') as SessionPayload;
    const forged = `${base64UrlEncodeText(JSON.stringify({ ...payload, email: 'teacher@example.com' }))}.${sig}`;
    expect(h.err(forged, 'whoami').error).toBe('AUTH_REQUIRED');
  });

  it('竄改簽章 → AUTH_REQUIRED', () => {
    const h = createHarness();
    const token = h.login(EMAIL);
    const flipped = token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A');
    expect(h.err(flipped, 'whoami').error).toBe('AUTH_REQUIRED');
    expect(h.err(token.split('.')[0] + '.', 'whoami').error).toBe('AUTH_REQUIRED');
  });

  it('用別的金鑰簽出來的 Session → AUTH_REQUIRED', () => {
    const h = createHarness();
    const now = h.ctx.nowSec();
    const forged = signPayload(
      { email: EMAIL, displayName: 'x', jti: 'j'.repeat(32), iat: now, exp: now + 3600, v: 2 },
      'another-secret-another-secret-another',
    );
    expect(h.err(forged, 'whoami').error).toBe('AUTH_REQUIRED');
  });

  it('簽章正確但 payload 缺欄位或協定版本不符 → AUTH_REQUIRED', () => {
    const h = createHarness();
    const now = h.ctx.nowSec();
    const good = { email: EMAIL, displayName: 'x', jti: 'j'.repeat(32), iat: now, exp: now + 3600, v: 2 };
    expect(h.ok(signPayload(good), 'whoami').email).toBe(EMAIL);
    expect(h.err(signPayload({ ...good, v: 1 }), 'whoami').error).toBe('AUTH_REQUIRED');
    expect(h.err(signPayload({ ...good, jti: undefined }), 'whoami').error).toBe('AUTH_REQUIRED');
    expect(h.err(signPayload({ ...good, exp: 'soon' }), 'whoami').error).toBe('AUTH_REQUIRED');
    expect(h.err(signPayload('not an object'), 'whoami').error).toBe('AUTH_REQUIRED');
  });

  it('各種格式錯誤的 session → AUTH_REQUIRED', () => {
    const h = createHarness();
    for (const bad of ['', 'abc', 'a.b.c', '.', 'x'.repeat(5000)]) {
      expect(h.err(bad, 'whoami').error).toBe('AUTH_REQUIRED');
    }
    // 完全沒帶 session
    const raw = JSON.stringify({ v: RPC_PROTOCOL_VERSION, method: 'whoami', args: [], clientVersion: 't' });
    expect(handleRpc(h.adapters, raw)).toMatchObject({ ok: false, error: 'AUTH_REQUIRED' });
  });

  it('過期 → AUTH_EXPIRED；到期前一刻仍有效', () => {
    const h = createHarness();
    const token = h.login(EMAIL);
    h.ctx.advanceTimeMs((SESSION_TTL_SECONDS - 5) * 1000);
    expect(h.ok(token, 'whoami').email).toBe(EMAIL);
    h.ctx.advanceTimeMs(10_000);
    const res = h.err(token, 'whoami');
    expect(res.error).toBe('AUTH_EXPIRED');
    expect(res.message).toMatch(/重新登入/);
  });

  it('signOut 後該 Session 失效（AUTH_REQUIRED），同帳號的其他 Session 不受影響', () => {
    const h = createHarness();
    const a = h.login(EMAIL);
    const b = h.login(EMAIL);
    expect(h.ok(a, 'signOut')).toEqual({ ok: true });
    expect(h.err(a, 'whoami').error).toBe('AUTH_REQUIRED');
    expect(h.err(a, 'signOut').error).toBe('AUTH_REQUIRED');
    expect(h.ok(b, 'whoami').email).toBe(EMAIL);

    // 撤銷名單只保存到 Session 到期為止（≤ 6 小時，CacheService 上限）
    const jti = decodePayload(a).jti;
    expect(h.ctx.cacheStore.has(`revoked:${jti}`)).toBe(true);
  });

  it('同一個 ID token 可再簽入，但每次拿到不同的 jti', () => {
    const h = createHarness();
    const idToken = h.idToken(EMAIL);
    const r1 = h.signInRaw(idToken);
    const r2 = h.signInRaw(idToken);
    expect(r1.ok && r2.ok).toBe(true);
    if (r1.ok && r2.ok) {
      expect(decodePayload(r1.result.sessionToken).jti).not.toBe(decodePayload(r2.result.sessionToken).jti);
    }
  });

  it('fakeIdToken 工具本身可被 signIn 的解析流程接受（防止測試工具誤判）', () => {
    const h = createHarness();
    const t = fakeIdToken({
      iss: 'accounts.google.com',
      aud: TEST_CLIENT_ID,
      email: EMAIL,
      email_verified: true,
      exp: h.ctx.nowSec() + 100,
    });
    expect(h.signInRaw(t).ok).toBe(true);
  });
});

describe('constantTimeEqual', () => {
  it('相同字串為 true；長度不同或內容不同為 false', () => {
    expect(constantTimeEqual('abc', 'abc')).toBe(true);
    expect(constantTimeEqual('', '')).toBe(true);
    expect(constantTimeEqual('abc', 'abd')).toBe(false);
    expect(constantTimeEqual('abc', 'abcd')).toBe(false);
    expect(constantTimeEqual('abcd', 'abc')).toBe(false);
    expect(constantTimeEqual('a\u0000', 'a')).toBe(false);
  });
});
