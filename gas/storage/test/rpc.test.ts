import { RPC_PROTOCOL_VERSION, type RpcResponse } from '@pt/contracts';
import { describe, expect, it } from 'vitest';
import { API_NOTICE_TEXT, handleDoGet, handleRpc } from '../src';
import type { FakeContentOutput } from './fake-adapters';
import { AI_LEVEL, aiSubmission, createWorld, joinStudent } from './fixtures';
import { createHarness, doPostJson } from './harness';

const HAS_CJK = /[一-鿿]/;

describe('doPost 封包', () => {
  it('回傳 JSON 內容（ContentService），可解析為 RpcResponse', () => {
    const h = createHarness();
    h.addTeacher('t@example.com');
    const body = JSON.stringify({
      v: RPC_PROTOCOL_VERSION,
      method: 'signIn',
      args: [h.idToken('t@example.com')],
      clientVersion: 'test',
    });
    const out = doPostJson(h, body);
    expect(out.kind).toBe('json');
    const res = JSON.parse(out.text) as RpcResponse<{ sessionToken: string; me: { role: string } }>;
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.result.me.role).toBe('teacher');
  });

  it('沒有 postData 時回 INVALID，不丟例外', () => {
    const h = createHarness();
    const out = doPostJsonRaw(h, undefined);
    expect(JSON.parse(out.text)).toMatchObject({ ok: false, error: 'INVALID' });
  });

  it('協定版本不符 → VERSION（含缺少 v、舊版 v=1），且不碰任何設定或資料表', () => {
    const h = createHarness();
    h.ctx.properties.clear(); // 即使設定缺失，版本檢查仍先發生
    for (const v of [1, 3, undefined, '2']) {
      const res = handleRpc(h.adapters, JSON.stringify({ v, method: 'whoami', args: [], session: 'x', clientVersion: 't' }));
      expect(res).toMatchObject({ ok: false, error: 'VERSION' });
    }
    expect(h.ctx.sheets.size).toBe(0);
  });

  it('壞請求 → INVALID：非 JSON、陣列、缺 method／args、未知方法', () => {
    const h = createHarness();
    const token = h.login('s@example.com');
    const send = (body: unknown): RpcResponse =>
      handleRpc(h.adapters, typeof body === 'string' ? body : JSON.stringify(body));
    const base = { v: RPC_PROTOCOL_VERSION, session: token, clientVersion: 't' };

    expect(send('not json')).toMatchObject({ ok: false, error: 'INVALID' });
    expect(send('')).toMatchObject({ ok: false, error: 'INVALID' });
    expect(send('[]')).toMatchObject({ ok: false, error: 'INVALID' });
    expect(send('null')).toMatchObject({ ok: false, error: 'INVALID' });
    expect(send({ ...base, args: [] })).toMatchObject({ ok: false, error: 'INVALID' });
    expect(send({ ...base, method: 'whoami' })).toMatchObject({ ok: false, error: 'INVALID' });
    expect(send({ ...base, method: 'whoami', args: 'x' })).toMatchObject({ ok: false, error: 'INVALID' });
    for (const method of ['dropTable', 'constructor', '__proto__', 'toString', 'hasOwnProperty', 'doGet', 'handleRpc']) {
      expect(send({ ...base, method, args: [] })).toMatchObject({ ok: false, error: 'INVALID' });
    }
    expect(send('x'.repeat(5_000_001))).toMatchObject({ ok: false, error: 'INVALID' });
  });

  it('沒帶 session → AUTH_REQUIRED；signIn 以外的方法都要 session', () => {
    const h = createHarness();
    const res = handleRpc(h.adapters, JSON.stringify({ v: RPC_PROTOCOL_VERSION, method: 'whoami', args: [], clientVersion: 't' }));
    expect(res).toMatchObject({ ok: false, error: 'AUTH_REQUIRED' });
  });

  it('參數型別錯誤一律 INVALID，不會 500', () => {
    const { h, tokenA, classA } = createWorld();
    const cases: Array<[string, unknown[]]> = [
      ['createClass', []],
      ['setClassArchived', [classA.classId]],
      ['listGhosts', [classA.classId, AI_LEVEL, -1]],
      ['listGhosts', [classA.classId, AI_LEVEL, 'many']],
      ['getSolution', [null, null]],
      ['submit', [null]],
      ['submit', ['str']],
      ['submitBatchResults', [{}]],
    ];
    for (const [method, args] of cases) {
      const res = h.call(tokenA, method as 'whoami', ...(args as []));
      expect(res, method).toMatchObject({ ok: false, error: 'INVALID' });
    }
  });

  it('非預期例外 → INTERNAL（中文通用訊息，不洩漏內部細節），並寫入 log', () => {
    const h = createHarness();
    const token = h.login('s@example.com');
    h.adapters.spreadsheet.ensureSheet = () => {
      throw new Error('SECRET-INTERNAL-DETAIL spreadsheet exploded');
    };
    const res = h.err(token, 'whoami');
    expect(res.error).toBe('INTERNAL');
    expect(res.message).toMatch(HAS_CJK);
    expect(JSON.stringify(res)).not.toContain('SECRET-INTERNAL-DETAIL');
    expect(h.ctx.logs.join('\n')).toContain('SECRET-INTERNAL-DETAIL');
  });

  it('BUSY 與 RATE_LIMITED 都附 retryAfterMs；其他錯誤沒有', () => {
    const { h, classA } = createWorld();
    const s = h.login('s1@example.com');
    h.ctx.setLockBusy(true);
    expect(h.err(s, 'joinClass', classA.joinCode ?? '')).toMatchObject({ error: 'BUSY', retryAfterMs: 1_500 });
    h.ctx.setLockBusy(false);
    for (let i = 0; i < 5; i++) h.ok(s, 'joinClass', 'ZZZZZZ');
    expect(h.err(s, 'joinClass', 'ZZZZZZ').retryAfterMs).toBeGreaterThan(0);
    expect(h.err(s, 'getSolution', 'c-x', '=bad')).not.toHaveProperty('retryAfterMs');
  });

  it('所有給使用者看的錯誤訊息都是繁體中文，且每個 error code 都屬於 RpcErrorCode', () => {
    const { h, tokenA, classA, classB } = createWorld();
    const s = joinStudent(h, 's1@example.com', classA.joinCode ?? '');
    const expiredToken = h.login('old@example.com');
    const failures = [
      h.err('garbage', 'whoami'),
      h.err(s.token, 'createClass', 'x'),
      h.err(s.token, 'leaderboard', classB.classId),
      h.err(tokenA, 'resetJoinCode', classB.classId),
      h.err(tokenA, 'resetJoinCode', 'c-none'),
      h.err(s.token, 'getSolution', classA.classId, 'bad'),
      h.signInRaw('garbage') as Extract<RpcResponse, { ok: false }>,
    ];
    h.ctx.advanceTimeMs(7 * 3600 * 1000);
    failures.push(h.err(expiredToken, 'whoami'));
    const codes = [
      'AUTH_REQUIRED', 'AUTH_EXPIRED', 'TOKEN_INVALID', 'FORBIDDEN', 'NOT_FOUND', 'INVALID',
      'RATE_LIMITED', 'BUSY', 'VERSION', 'INTERNAL',
    ];
    for (const f of failures) {
      expect(codes).toContain(f.error);
      expect(f.message).toMatch(HAS_CJK);
    }
  });
});

describe('doGet', () => {
  it('只回一段簡短的中文說明（API 位址），不含任何資料或設定', () => {
    const h = createHarness();
    const out = handleDoGet(h.adapters) as FakeContentOutput;
    expect(out.kind).toBe('text');
    expect(out.text).toBe(API_NOTICE_TEXT);
    expect(out.text).toMatch(HAS_CJK);
    expect(out.text).toContain('API');
    expect(out.text.length).toBeLessThan(300);
    expect(h.ctx.sheets.size).toBe(0);
  });
});

describe('冪等去重（經 RPC）', () => {
  it('同一個 submissionId 重送，只有第一次寫入', () => {
    const { h, classA } = createWorld();
    const s = joinStudent(h, 's1@example.com', classA.joinCode ?? '');
    const sub = aiSubmission(classA.classId, 'dup-1');
    expect(h.ok(s.token, 'submit', sub)).toEqual({ ok: true });
    expect(h.ok(s.token, 'submit', sub)).toEqual({ ok: true, duplicate: true });
  });
});

function doPostJsonRaw(h: ReturnType<typeof createHarness>, contents: string | undefined): FakeContentOutput {
  return doPostJson(h, contents as string);
}
