import { JOIN_CODE_ALPHABET, JOIN_CODE_LENGTH, JOIN_MAX_FAILURES, type Submission } from '@pt/contracts';
import { describe, expect, it } from 'vitest';
import { mockWorld } from '../test-support/mock-world';
import { MemoryKv } from '../util/kv';
import { MockStorage, mockIdToken } from './mock-storage';
import { RpcError } from './rpc-error';
import { SessionStore } from './session-store';

const T = 'teacher@example.test';
const A = 'student-a@example.test';
const B = 'student-b@example.test';

const sub = (classId: string, id = 'sub-1', extra: Partial<Submission> = {}): Submission =>
  ({ kind: 'ai', submissionId: id, classId, levelId: 'js-s1-u01', difficulty: 'normal', code: 'x', codeHash: 'h', clientCreatedAt: '2026-09-07T08:00:00.000Z', clientVersion: 't', pasteEvents: 0, ...extra }) as Submission;

async function setup() {
  const w = mockWorld({ solutions: { 'js-s1-u01': '// 標準解 U1', 'js-s1-u02': '// 標準解 U2' } });
  await w.signInAs(T, '老師', 'teacher');
  const cls = await w.mock.createClass('高一 3 班');
  return { ...w, cls };
}

describe('MockStorage：登入', () => {
  it('只接受假憑證；真的 ID token → TOKEN_INVALID', async () => {
    const { mock } = mockWorld();
    await expect(mock.signIn('eyJhbGciOi.real.token')).rejects.toMatchObject({ code: 'TOKEN_INVALID' });
    await expect(mock.signIn(mockIdToken('not-an-email', 'x', 'student'))).rejects.toMatchObject({ code: 'TOKEN_INVALID' });
  });

  it('signIn 不建立班級（classes = []）；身分是 student，除非用老師憑證', async () => {
    const w = mockWorld();
    const res = await w.signInAs(A, '學生甲');
    expect(res.me).toEqual({ email: A, displayName: '學生甲', role: 'student', classes: [] });
    expect((await w.signInAs(T, '老師', 'teacher')).me.role).toBe('teacher');
  });

  it('沒登入 → AUTH_REQUIRED；Session 過期 → AUTH_EXPIRED；signOut 後 Session 失效', async () => {
    const w = mockWorld();
    await expect(w.mock.whoami()).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
    await w.signInAs(A);
    await expect(w.mock.whoami()).resolves.toMatchObject({ email: A });
    w.mock.expireSessions();
    await expect(w.mock.whoami()).rejects.toMatchObject({ code: 'AUTH_EXPIRED' });
    await w.signInAs(A);
    await w.mock.signOut();
    await expect(w.mock.whoami()).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
  });
});

describe('MockStorage：班級與加入代碼', () => {
  it('老師開班：6 碼代碼（字母表內）、老師有匿名代號、只有老師看得到 joinCode', async () => {
    const { cls, mock, signInAs } = await setup();
    expect(cls.joinCode).toHaveLength(JOIN_CODE_LENGTH);
    expect([...(cls.joinCode as string)].every((c) => JOIN_CODE_ALPHABET.includes(c))).toBe(true);
    expect(cls).toMatchObject({ name: '高一 3 班', myRole: 'teacher', archived: false, memberCount: 0 });
    expect(cls.alias).not.toBe('');
    await signInAs(A, '學生甲');
    const joined = await mock.joinClass(cls.joinCode as string);
    expect(joined.ok && joined.class.joinCode).toBeFalsy();
  });

  it('學生不能開班／封存／重設代碼（FORBIDDEN）', async () => {
    const { cls, mock, signInAs } = await setup();
    await signInAs(A);
    await expect(mock.createClass('x')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(mock.setClassArchived(cls.classId, true)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(mock.resetJoinCode(cls.classId)).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('joinClass：成功（代碼不分大小寫）→ whoami 看得到班級與匿名代號；再加入 → ALREADY_MEMBER', async () => {
    const { cls, mock, signInAs } = await setup();
    await signInAs(A, '學生甲');
    const r = await mock.joinClass((cls.joinCode as string).toLowerCase());
    expect(r).toMatchObject({ ok: true, class: { classId: cls.classId, myRole: 'student', archived: false } });
    expect(r.ok && r.class.alias).toMatch(/#\d\d$/);
    expect((await mock.whoami()).classes.map((c) => c.classId)).toEqual([cls.classId]);
    expect(await mock.joinClass(cls.joinCode as string)).toEqual({ ok: false, reason: 'ALREADY_MEMBER' });
  });

  it('joinClass：找不到、封存', async () => {
    const { cls, mock, signInAs } = await setup();
    await signInAs(A);
    expect(await mock.joinClass('ZZZZZZ')).toEqual({ ok: false, reason: 'NOT_FOUND' });
    await signInAs(T, '老師', 'teacher');
    await mock.setClassArchived(cls.classId, true);
    await signInAs(A);
    expect(await mock.joinClass(cls.joinCode as string)).toEqual({ ok: false, reason: 'ARCHIVED' });
    await signInAs(T, '老師', 'teacher');
  });

  it('FULL：人數達上限就不能再加入', async () => {
    const { cls, mock, signInAs } = await setup();
    // 直接把班級容量調成 1（mock 內部資料）
    (mock as unknown as { db: { classes: Array<{ classId: string; capacity: number }> } }).db.classes.find((c) => c.classId === cls.classId)!.capacity = 1;
    await signInAs(A);
    expect((await mock.joinClass(cls.joinCode as string)).ok).toBe(true);
    await signInAs(B);
    expect(await mock.joinClass(cls.joinCode as string)).toEqual({ ok: false, reason: 'FULL' });
  });

  it('連續輸入錯誤代碼 5 次 → 第 6 次起 RATE_LIMITED（附 retryAfterMs，約 10 分鐘），時間到解除', async () => {
    let now = 1_700_000_000_000;
    const w = mockWorld({ now: () => now });
    await w.signInAs(A);
    for (let i = 0; i < JOIN_MAX_FAILURES; i += 1) expect(await w.mock.joinClass('QQQQQQ')).toEqual({ ok: false, reason: 'NOT_FOUND' });
    const e = (await w.mock.joinClass('QQQQQQ').catch((x: unknown) => x)) as RpcError;
    expect(e).toBeInstanceOf(RpcError);
    expect(e.code).toBe('RATE_LIMITED');
    expect(e.retryAfterMs).toBeGreaterThan(9 * 60_000);
    expect(e.retryAfterMs).toBeLessThanOrEqual(10 * 60_000);
    now += 10 * 60_000 + 1;
    expect(await w.mock.joinClass('QQQQQQ')).toEqual({ ok: false, reason: 'NOT_FOUND' });
  });

  it('重設代碼：舊代碼失效、新代碼可用', async () => {
    const { cls, mock, signInAs } = await setup();
    const oldCode = cls.joinCode as string;
    const next = await mock.resetJoinCode(cls.classId);
    expect(next.joinCode).not.toBe(oldCode);
    await signInAs(A);
    expect(await mock.joinClass(oldCode)).toEqual({ ok: false, reason: 'NOT_FOUND' });
    expect((await mock.joinClass(next.joinCode as string)).ok).toBe(true);
  });

  it('多班：同一人可加入多個班，匿名代號以班為單位', async () => {
    const w = await setup();
    const cls2 = await w.mock.createClass('二班');
    await w.signInAs(A);
    await w.mock.joinClass(w.cls.joinCode as string);
    await w.mock.joinClass(cls2.joinCode as string);
    expect((await w.mock.whoami()).classes.map((c) => c.name).sort()).toEqual(['二班', '高一 3 班']);
  });
});

describe('MockStorage：提交與封存', () => {
  it('成員可以提交；非成員 FORBIDDEN；重複 submissionId 回 duplicate', async () => {
    const { cls, mock, signInAs } = await setup();
    await signInAs(A);
    await expect(mock.submit(sub(cls.classId))).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await mock.joinClass(cls.joinCode as string);
    expect(await mock.submit(sub(cls.classId))).toEqual({ ok: true });
    expect(await mock.submit(sub(cls.classId))).toEqual({ ok: true, duplicate: true });
    expect(mock.submissions).toHaveLength(1);
  });

  it('封存的班：submit 回 FORBIDDEN；排行榜與 getSolution 仍可查', async () => {
    const { cls, mock, signInAs } = await setup();
    await signInAs(A);
    await mock.joinClass(cls.joinCode as string);
    await signInAs(T, '老師', 'teacher');
    await mock.setSolutionReleased(cls.classId, 'js-s1-u01', true);
    await mock.setClassArchived(cls.classId, true);
    await signInAs(A);
    await expect(mock.submit(sub(cls.classId))).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(mock.leaderboard(cls.classId)).resolves.toEqual([]);
    expect(await mock.getSolution(cls.classId, 'js-s1-u01')).toMatchObject({ released: true });
    expect((await mock.whoami()).classes[0]?.archived).toBe(true);
  });

  it('busyFirstN：前 N 次 submit 丟 BUSY（附 retryAfterMs）', async () => {
    const w = mockWorld({ busyFirstN: 2, retryAfterMs: 50 });
    await w.signInAs(T, '老師', 'teacher');
    const cls = await w.mock.createClass('x');
    await w.signInAs(A);
    await w.mock.joinClass(cls.joinCode as string);
    await expect(w.mock.submit(sub(cls.classId))).rejects.toMatchObject({ code: 'BUSY', retryAfterMs: 50 });
    await expect(w.mock.submit(sub(cls.classId))).rejects.toMatchObject({ code: 'BUSY' });
    expect(await w.mock.submit(sub(cls.classId))).toEqual({ ok: true });
  });
});

describe('MockStorage：標準解開放', () => {
  it('預設未開放；開放後本班學生拿得到；別班的人 FORBIDDEN；關掉又拿不到', async () => {
    const { cls, mock, signInAs } = await setup();
    await signInAs(A);
    await mock.joinClass(cls.joinCode as string);
    expect(await mock.getSolution(cls.classId, 'js-s1-u01')).toEqual({ released: false });
    expect(await mock.listReleasedSolutions(cls.classId)).toEqual([]);

    await signInAs(T, '老師', 'teacher');
    await mock.setSolutionReleased(cls.classId, 'js-s1-u01', true);
    await signInAs(A);
    expect(await mock.getSolution(cls.classId, 'js-s1-u01')).toEqual({ released: true, code: '// 標準解 U1' });
    expect(await mock.getSolution(cls.classId, 'js-s1-u02')).toEqual({ released: false });
    expect(await mock.listReleasedSolutions(cls.classId)).toEqual(['js-s1-u01']);

    await signInAs(B);
    await expect(mock.getSolution(cls.classId, 'js-s1-u01')).rejects.toMatchObject({ code: 'FORBIDDEN' });

    await signInAs(T, '老師', 'teacher');
    await mock.setSolutionReleased(cls.classId, 'js-s1-u01', false);
    await signInAs(A);
    expect(await mock.getSolution(cls.classId, 'js-s1-u01')).toEqual({ released: false });
  });

  it('開班老師不需開放就能看；學生不能設定開放；不存在的關卡 INVALID／NOT_FOUND', async () => {
    const { cls, mock, signInAs } = await setup();
    expect(await mock.getSolution(cls.classId, 'js-s1-u02')).toEqual({ released: true, code: '// 標準解 U2' });
    await expect(mock.setSolutionReleased(cls.classId, 'nope', true)).rejects.toMatchObject({ code: 'INVALID' });
    await expect(mock.getSolution(cls.classId, 'nope')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await signInAs(A);
    await mock.joinClass(cls.joinCode as string);
    await expect(mock.setSolutionReleased(cls.classId, 'js-s1-u01', true)).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('沒有注入標準解時回說明文字，不是真的標準解', async () => {
    const w = mockWorld();
    await w.signInAs(T, '老師', 'teacher');
    const cls = await w.mock.createClass('x');
    const r = await w.mock.getSolution(cls.classId, 'js-s1-u01');
    expect(r).toMatchObject({ released: true });
    expect(r.released && r.code).toContain('沒有內建標準解');
  });
});

describe('MockStorage：幽靈名單 listGhosts', () => {
  it('只列「提交 AI（kind: ai）」的最新一份，每人一筆，含自己的（前端用 alias 排除）；不是 battle 提交', async () => {
    const { cls, mock, signInAs } = await setup();
    await signInAs(A, '學生甲');
    const joinedA = await mock.joinClass(cls.joinCode as string);
    await mock.submit(sub(cls.classId, 'a1', { code: 'old', codeHash: 'ha1' }));
    await mock.submit(sub(cls.classId, 'a2', { code: 'newer', codeHash: 'ha2' }));
    await mock.submit(sub(cls.classId, 'a3', { kind: 'battle', code: 'battle only', codeHash: 'hb', summary: { seed: 1, actionPointsPerTurn: 3, outcome: 'win', turns: 2 } } as Partial<Submission>));
    await signInAs(B, '學生乙');
    const joinedB = await mock.joinClass(cls.joinCode as string);
    await mock.submit(sub(cls.classId, 'b1', { code: 'bee', codeHash: 'hbee' }));
    const ghosts = await mock.listGhosts(cls.classId, 'js-s1-u01');
    expect(ghosts.map((g) => [g.codeHash, g.code])).toEqual([['hbee', 'bee'], ['ha2', 'newer']]);
    const aliasA = joinedA.ok ? joinedA.class.alias : '';
    const aliasB = joinedB.ok ? joinedB.class.alias : '';
    expect(ghosts.map((g) => g.alias)).toEqual([aliasB, aliasA]);
    expect(await mock.listGhosts(cls.classId, 'js-s1-u02')).toEqual([]);
  });
});

describe('MockStorage：老師功能與 CSV', () => {
  it('別的老師開的班不能管理', async () => {
    const { cls, mock, signInAs } = await setup();
    await signInAs('teacher2@example.test', '老師二', 'teacher');
    await expect(mock.setClassArchived(cls.classId, true)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(mock.listClassAIs(cls.classId, 'js-s1-u01')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(mock.exportGradesCsv(cls.classId)).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('exportGradesCsv：只含學生（排除老師），欄位順序固定', async () => {
    const { cls, mock, signInAs } = await setup();
    await signInAs(A, '學生甲');
    await mock.joinClass(cls.joinCode as string);
    await mock.submit(sub(cls.classId, 's1', {
      kind: 'tests',
      report: { levelId: 'js-s1-u01', usedSkeleton: false, results: [], basicPassed: 3, basicTotal: 3, hardPassed: 1, hardTotal: 2, actionPoints: 3 },
    } as Partial<Submission>));
    await signInAs(T, '老師', 'teacher');
    const csv = await mock.exportGradesCsv(cls.classId);
    const lines = csv.trim().split('\n');
    expect(lines[0]).toBe('email,alias,classId,levelId,basicPassed,basicTotal,hardPassed,hardTotal,usedSkeleton,exitTicketLevel,pasteEvents,lastSubmittedAt,variantId');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain(A);
    // 測資報告沒有 variantId（舊資料）→ v0
    expect(lines[1]?.split(',').at(-1)).toBe('v0');
    expect(csv).not.toContain(T);
  });

  it('submitBatchResults：不是自己的班 → FORBIDDEN；不存在的代號 → INVALID', async () => {
    const { cls, mock } = await setup();
    const row = { batchId: 'b', classId: cls.classId, levelId: 'js-s1-u01', playerAlias: '紅色獅鷲 #01', opponentAlias: '藍色獅鷲 #07', playerCodeHash: 'a', opponentCodeHash: 'b', seed: 1, outcome: 'win' as const, turns: 3 };
    expect(await mock.submitBatchResults([row])).toEqual({ ok: true });
    await expect(mock.submitBatchResults([{ ...row, classId: 'other' }])).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(mock.submitBatchResults([{ ...row, playerAlias: '不存在 #99' }])).rejects.toMatchObject({ code: 'INVALID' });
  });
});

describe('MockStorage：持久化', () => {
  it('persist 給 sessionStorage 型的 KV 時，重新建立後班級與 Session 還在', async () => {
    const persist = new MemoryKv();
    const session = new SessionStore(new MemoryKv());
    const a = new MockStorage({ session, persist });
    const res = await a.signIn(mockIdToken(T, '老師', 'teacher'));
    session.set({ sessionToken: res.sessionToken, expiresAt: res.expiresAt, email: T, displayName: '老師' });
    const cls = await a.createClass('持久班');
    const b = new MockStorage({ session, persist });
    expect((await b.whoami()).classes.map((c) => c.classId)).toEqual([cls.classId]);
  });
});
