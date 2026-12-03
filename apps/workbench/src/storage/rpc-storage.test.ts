import { RPC_PROTOCOL_VERSION, type RpcErrorCode, type RpcResponse } from '@pt/contracts';
import { describe, expect, it } from 'vitest';
import { MemoryKv } from '../util/kv';
import { RpcError, describeError, isAuthError, isRetryableError, waitMinutes } from './rpc-error';
import { RpcStorage } from './rpc-storage';
import { SessionStore } from './session-store';

const URL_ = 'https://script.google.test/macros/s/AKfycbx/exec';

interface Call {
  url: string;
  init: RequestInit;
  body: Record<string, unknown>;
}

function fakeFetch(respond: (call: Call, n: number) => Response | Promise<Response> | Error) {
  const calls: Call[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    const call: Call = { url, init, body: JSON.parse(String(init.body)) as Record<string, unknown> };
    calls.push(call);
    const r = await respond(call, calls.length);
    if (r instanceof Error) throw r;
    return r;
  }) as unknown as typeof fetch;
  return { fn, calls };
}

const json = (v: unknown, status = 200): Response => new Response(JSON.stringify(v), { status });
const ok = <T>(result: T): Response => json({ ok: true, result } satisfies RpcResponse<T>);
const err = (error: RpcErrorCode, message = 'm', retryAfterMs?: number): Response =>
  json({ ok: false, error, message, ...(retryAfterMs !== undefined ? { retryAfterMs } : {}) } satisfies RpcResponse);

function make(respond: Parameters<typeof fakeFetch>[0], opts: { token?: string | null; timeoutMs?: number } = {}) {
  const session = new SessionStore(new MemoryKv());
  if (opts.token !== null) session.set({ sessionToken: opts.token ?? 'tok.sig', expiresAt: 9_999_999_999, email: 'a@example.test', displayName: 'A' });
  const f = fakeFetch(respond);
  const storage = new RpcStorage({ url: URL_, session, fetchFn: f.fn, clientVersion: 'test-1', ...(opts.timeoutMs ? { timeoutMs: opts.timeoutMs, teacherTimeoutMs: opts.timeoutMs } : {}) });
  return { storage, calls: f.calls, session };
}

describe('RpcStorage：請求格式', () => {
  it('POST、text/plain、credentials omit、redirect follow、body 是 RpcRequest（含 session 與 clientVersion）', async () => {
    const { storage, calls } = make(() => ok({ email: 'a@example.test', displayName: 'A', role: 'student', classes: [] }));
    await storage.whoami();
    const c = calls[0] as Call;
    expect(c.url).toBe(URL_);
    expect(c.init.method).toBe('POST');
    expect(c.init.headers).toEqual({ 'Content-Type': 'text/plain;charset=utf-8' });
    expect(c.init.credentials).toBe('omit');
    expect(c.init.redirect).toBe('follow');
    expect(c.body).toEqual({ v: RPC_PROTOCOL_VERSION, method: 'whoami', args: [], session: 'tok.sig', clientVersion: 'test-1' });
  });

  it('signIn：不帶 session，args = [idToken]', async () => {
    const { storage, calls } = make(() => ok({ sessionToken: 's', expiresAt: 1, me: { email: 'a@example.test', displayName: 'A', role: 'student', classes: [] } }), { token: null });
    const res = await storage.signIn('ID-TOKEN');
    expect(res.sessionToken).toBe('s');
    expect(calls[0]?.body).toEqual({ v: RPC_PROTOCOL_VERSION, method: 'signIn', args: ['ID-TOKEN'], clientVersion: 'test-1' });
    expect(calls[0]?.body).not.toHaveProperty('session');
  });

  it('所有方法都用同名 method，參數依序放進 args；尾端 undefined 不送', async () => {
    const { storage, calls } = make(() => ok(null));
    await storage.joinClass('ABC234');
    await storage.listGhosts('c1', 'L1');
    await storage.listGhosts('c1', 'L1', 5);
    await storage.leaderboard('c1');
    await storage.getSolution('c1', 'L1');
    await storage.listReleasedSolutions('c1');
    await storage.signOut();
    await storage.createClass('高一');
    await storage.setClassArchived('c1', true);
    await storage.resetJoinCode('c1');
    await storage.setSolutionReleased('c1', 'L1', true);
    await storage.listClassAIs('c1', 'L1');
    await storage.submitBatchResults([]);
    await storage.exportGradesCsv('c1');
    expect(calls.map((c) => [c.body.method, c.body.args])).toEqual([
      ['joinClass', ['ABC234']],
      ['listGhosts', ['c1', 'L1']],
      ['listGhosts', ['c1', 'L1', 5]],
      ['leaderboard', ['c1']],
      ['getSolution', ['c1', 'L1']],
      ['listReleasedSolutions', ['c1']],
      ['signOut', []],
      ['createClass', ['高一']],
      ['setClassArchived', ['c1', true]],
      ['resetJoinCode', ['c1']],
      ['setSolutionReleased', ['c1', 'L1', true]],
      ['listClassAIs', ['c1', 'L1']],
      ['submitBatchResults', [[]]],
      ['exportGradesCsv', ['c1']],
    ]);
  });

  it('沒有 Session → 直接丟 AUTH_REQUIRED，不送出任何請求', async () => {
    const { storage, calls } = make(() => ok(null), { token: null });
    await expect(storage.whoami()).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
    expect(calls).toHaveLength(0);
  });
});

describe('RpcStorage：解析 RpcResponse', () => {
  it('ok:true → 回傳 result', async () => {
    const { storage } = make(() => ok({ released: true, code: 'x' }));
    expect(await storage.getSolution('c', 'l')).toEqual({ released: true, code: 'x' });
  });

  it.each(['AUTH_REQUIRED', 'AUTH_EXPIRED', 'TOKEN_INVALID', 'FORBIDDEN', 'NOT_FOUND', 'INVALID', 'RATE_LIMITED', 'BUSY', 'VERSION', 'INTERNAL'] as const)(
    'ok:false error=%s → 丟出 RpcError(code)，帶 message 與 retryAfterMs',
    async (code) => {
      const { storage } = make(() => err(code, '原文', 1234));
      const e = await storage.whoami().then(
        () => null,
        (x: unknown) => x,
      );
      expect(e).toBeInstanceOf(RpcError);
      expect(e).toMatchObject({ code, message: '原文', retryAfterMs: 1234 });
    },
  );

  it('沒有 retryAfterMs 時為 undefined', async () => {
    const { storage } = make(() => err('FORBIDDEN'));
    const e = (await storage.whoami().catch((x: unknown) => x)) as RpcError;
    expect(e.retryAfterMs).toBeUndefined();
  });

  it('不認得的錯誤碼 → INTERNAL', async () => {
    const { storage } = make(() => json({ ok: false, error: 'WEIRD', message: 'x' }));
    await expect(storage.whoami()).rejects.toMatchObject({ code: 'INTERNAL' });
  });

  it('不是 JSON（GAS 配額錯誤頁）→ BAD_RESPONSE', async () => {
    const { storage } = make(() => new Response('<html>Quota exceeded</html>', { status: 200 }));
    await expect(storage.whoami()).rejects.toMatchObject({ code: 'BAD_RESPONSE' });
  });

  it('JSON 但沒有 ok 欄位 → BAD_RESPONSE', async () => {
    const { storage } = make(() => json({ hello: 1 }));
    await expect(storage.whoami()).rejects.toMatchObject({ code: 'BAD_RESPONSE' });
  });

  it('連線失敗（fetch 丟例外）→ NETWORK', async () => {
    const { storage } = make(() => new TypeError('Failed to fetch'));
    await expect(storage.whoami()).rejects.toMatchObject({ code: 'NETWORK' });
  });

  it('逾時 → TIMEOUT（有中止 fetch）', async () => {
    const f = fakeFetch(() => new Promise<Response>(() => undefined));
    const abortable = (async (url: string, init: RequestInit) => {
      const p = f.fn(url, init);
      return new Promise<Response>((resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        void p.then(resolve, reject);
      });
    }) as unknown as typeof fetch;
    const session = new SessionStore(new MemoryKv());
    session.set({ sessionToken: 't', expiresAt: 9e9, email: 'a@example.test', displayName: 'A' });
    const storage = new RpcStorage({ url: URL_, session, fetchFn: abortable, timeoutMs: 20 });
    await expect(storage.whoami()).rejects.toMatchObject({ code: 'TIMEOUT' });
  });

  it('HTTP 錯誤狀態＋非 JSON 內容 → BAD_RESPONSE（可重試）', async () => {
    const { storage } = make(() => new Response('Bad Gateway', { status: 502 }));
    const e = (await storage.whoami().catch((x: unknown) => x)) as RpcError;
    expect(e.code).toBe('BAD_RESPONSE');
    expect(isRetryableError(e)).toBe(true);
  });
});

describe('錯誤分類與中文說明', () => {
  it('isAuthError：只有 AUTH_EXPIRED／AUTH_REQUIRED', () => {
    expect(isAuthError(new RpcError('AUTH_EXPIRED', ''))).toBe(true);
    expect(isAuthError(new RpcError('AUTH_REQUIRED', ''))).toBe(true);
    expect(isAuthError(new RpcError('TOKEN_INVALID', ''))).toBe(false);
    expect(isAuthError(new Error('x'))).toBe(false);
  });

  it('isRetryableError：BUSY／INTERNAL／連線類可重試；RATE_LIMITED、FORBIDDEN 等不可', () => {
    for (const c of ['BUSY', 'INTERNAL', 'NETWORK', 'TIMEOUT', 'BAD_RESPONSE'] as const) expect(isRetryableError(new RpcError(c, '')), c).toBe(true);
    for (const c of ['RATE_LIMITED', 'FORBIDDEN', 'INVALID', 'NOT_FOUND', 'VERSION', 'TOKEN_INVALID', 'AUTH_EXPIRED'] as const) expect(isRetryableError(new RpcError(c, '')), c).toBe(false);
    expect(isRetryableError(new Error('其他例外'))).toBe(true);
  });

  it('waitMinutes：無條件進位、至少 1 分鐘', () => {
    expect(waitMinutes(undefined)).toBe(1);
    expect(waitMinutes(0)).toBe(1);
    expect(waitMinutes(30_000)).toBe(1);
    expect(waitMinutes(60_000)).toBe(1);
    expect(waitMinutes(60_001)).toBe(2);
    expect(waitMinutes(10 * 60_000)).toBe(10);
  });

  it('describeError：每個錯誤碼都有中文說明；RATE_LIMITED 寫出要等幾分鐘；不洩漏伺服器原文', () => {
    const codes: RpcError['code'][] = ['AUTH_REQUIRED', 'AUTH_EXPIRED', 'TOKEN_INVALID', 'FORBIDDEN', 'NOT_FOUND', 'INVALID', 'RATE_LIMITED', 'BUSY', 'VERSION', 'INTERNAL', 'NETWORK', 'TIMEOUT', 'BAD_RESPONSE'];
    for (const c of codes) {
      const t = describeError(new RpcError(c, 'SERVER-INTERNAL-DETAIL'));
      expect(t, c).toMatch(/[一-鿿]/);
      expect(t, c).not.toContain('SERVER-INTERNAL-DETAIL');
    }
    expect(describeError(new RpcError('RATE_LIMITED', '', 10 * 60_000))).toContain('10 分鐘');
    expect(describeError(new Error('plain'))).toBe('plain');
  });
});
