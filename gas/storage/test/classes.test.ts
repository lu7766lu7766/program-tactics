import { JOIN_CODE_ALPHABET, JOIN_CODE_LENGTH, JOIN_LOCK_MINUTES, JOIN_MAX_FAILURES } from '@pt/contracts';
import { describe, expect, it } from 'vitest';
import { SHEET_NAMES, generateClassId, generateJoinCode } from '../src';
import { createWorld, joinStudent, sheetRows } from './fixtures';
import { createHarness } from './harness';

const CODE_PATTERN = new RegExp(`^[${JOIN_CODE_ALPHABET}]{${JOIN_CODE_LENGTH}}$`);

describe('createClass', () => {
  it('老師開班：取得 6 碼代碼、預設容量，且老師本人寫進 memberships（role = teacher）', () => {
    const { h, classA } = createWorld();
    expect(classA.joinCode).toMatch(CODE_PATTERN);
    expect(classA).toMatchObject({ name: '甲班', myRole: 'teacher', archived: false, capacity: 60, memberCount: 0 });
    expect(classA.alias.length).toBeGreaterThan(0);

    const members = sheetRows(h, SHEET_NAMES.memberships);
    const teacherRow = members.find((r) => r[0] === classA.classId);
    expect(teacherRow?.[1]).toBe('teacher-a@example.com');
    expect(teacherRow?.[4]).toBe('teacher');
    expect(teacherRow?.[3]).toBe(classA.alias);

    const classRow = sheetRows(h, SHEET_NAMES.classes).find((r) => r[0] === classA.classId);
    expect(classRow?.[2]).toBe('teacher-a@example.com');
    expect(classRow?.[3]).toBe(classA.joinCode);
    expect(classRow?.[5]).toBe('false');
  });

  it('學生不能開班；班名需 1–50 字', () => {
    const { h, tokenA } = createWorld();
    const student = h.login('s1@example.com');
    expect(h.err(student, 'createClass', '我的班').error).toBe('FORBIDDEN');
    expect(h.err(tokenA, 'createClass', '   ').error).toBe('INVALID');
    expect(h.err(tokenA, 'createClass', 'x'.repeat(51)).error).toBe('INVALID');
    expect(h.err(tokenA, 'createClass', 123 as unknown as string).error).toBe('INVALID');
  });

  it('多個班的代碼與 classId 全域不重複', () => {
    const { h, tokenA } = createWorld();
    const codes = new Set<string>();
    const ids = new Set<string>();
    for (let i = 0; i < 60; i++) {
      const c = h.ok(tokenA, 'createClass', `班 ${i}`);
      codes.add(c.joinCode ?? '');
      ids.add(c.classId);
    }
    expect(codes.size).toBe(60);
    expect(ids.size).toBe(60);
  });

  it('代碼／classId 產生器遇到碰撞會重抽（單元）', () => {
    const existing = new Set(['AAAAAA']);
    let call = 0;
    // 前 6 次回傳 0（= 'AAAAAA'，已存在），之後回傳 1
    const rand = (): number => (call++ < JOIN_CODE_LENGTH ? 0 : 1);
    const code = generateJoinCode(existing, rand);
    expect(code).toBe('BBBBBB');
    expect(code).not.toBe('AAAAAA');

    const takenId = generateClassId(new Set(), () => 0);
    let n = 0;
    expect(generateClassId(new Set([takenId]), () => (n++ < 12 ? 0 : 3))).not.toBe(takenId);
  });
});

describe('joinClass', () => {
  it('成功：加入後 whoami 看得到班級，學生看不到代碼，memberships 有一列且 alias 非空', () => {
    const { h, classA } = createWorld();
    const { token, info } = joinStudent(h, 'S1@Example.com', classA.joinCode ?? '');
    expect(info).toMatchObject({ classId: classA.classId, name: '甲班', myRole: 'student', archived: false });
    expect(info.alias.length).toBeGreaterThan(0);
    expect(info.joinCode).toBeUndefined();
    expect(info.capacity).toBeUndefined();

    const me = h.ok(token, 'whoami');
    expect(me.role).toBe('student');
    expect(me.classes).toEqual([info]);

    const row = sheetRows(h, SHEET_NAMES.memberships).find((r) => r[1] === 's1@example.com');
    expect(row?.slice(0, 5)).toEqual([classA.classId, 's1@example.com', '用戶 S1', info.alias, 'student']);
  });

  it('代碼忽略大小寫與前後空白', () => {
    const { h, classA } = createWorld();
    const code = classA.joinCode ?? '';
    expect(h.ok(h.login('s1@example.com'), 'joinClass', `  ${code.toLowerCase()}  `).ok).toBe(true);
    const mixed = code.slice(0, 3).toLowerCase() + code.slice(3);
    expect(h.ok(h.login('s2@example.com'), 'joinClass', mixed).ok).toBe(true);
  });

  it('重複加入 → ALREADY_MEMBER，不會多一列；老師加入自己的班也是 ALREADY_MEMBER', () => {
    const { h, tokenA, classA } = createWorld();
    const { token } = joinStudent(h, 's1@example.com', classA.joinCode ?? '');
    const before = sheetRows(h, SHEET_NAMES.memberships).length;
    expect(h.ok(token, 'joinClass', classA.joinCode ?? '')).toEqual({ ok: false, reason: 'ALREADY_MEMBER' });
    expect(h.ok(tokenA, 'joinClass', classA.joinCode ?? '')).toEqual({ ok: false, reason: 'ALREADY_MEMBER' });
    expect(sheetRows(h, SHEET_NAMES.memberships)).toHaveLength(before);
  });

  it('容量已滿 → FULL（老師不佔名額）', () => {
    const { h, classA } = createWorld();
    const code = classA.joinCode ?? '';
    const classes = h.ctx.sheets.get(SHEET_NAMES.classes);
    const idx = classes?.rows.findIndex((r) => r[0] === classA.classId) ?? -1;
    classes!.rows[idx]![4] = 2;

    expect(h.ok(h.login('s1@example.com'), 'joinClass', code).ok).toBe(true);
    expect(h.ok(h.login('s2@example.com'), 'joinClass', code).ok).toBe(true);
    const third = h.login('s3@example.com');
    expect(h.ok(third, 'joinClass', code)).toEqual({ ok: false, reason: 'FULL' });
    expect(sheetRows(h, SHEET_NAMES.memberships).filter((r) => r[0] === classA.classId)).toHaveLength(3); // 老師＋2 學生
    // 容量是業務結果，不算猜碼失敗
    expect(h.ctx.cacheStore.has('joinfail:s3@example.com')).toBe(false);
  });

  it('已封存 → ARCHIVED；解除封存後可加入', () => {
    const { h, tokenA, classA } = createWorld();
    const code = classA.joinCode ?? '';
    expect(h.ok(tokenA, 'setClassArchived', classA.classId, true).archived).toBe(true);
    const s = h.login('s1@example.com');
    expect(h.ok(s, 'joinClass', code)).toEqual({ ok: false, reason: 'ARCHIVED' });
    expect(h.ok(tokenA, 'setClassArchived', classA.classId, false).archived).toBe(false);
    expect(h.ok(s, 'joinClass', code).ok).toBe(true);
  });

  it('找不到代碼 → NOT_FOUND；格式怪異的輸入也只是 NOT_FOUND，非字串為 INVALID', () => {
    const { h } = createWorld();
    // 每個輸入用不同帳號，避免累積到失敗上限
    for (const [i, code] of ['ZZZZZZ', '', '   ', '0O1IL!', 'AB', 'x'.repeat(40)].entries()) {
      expect(h.ok(h.login(`probe${i}@example.com`), 'joinClass', code)).toEqual({ ok: false, reason: 'NOT_FOUND' });
    }
    const s = h.login('s1@example.com');
    expect(h.err(s, 'joinClass', 42 as unknown as string).error).toBe('INVALID');
    expect(h.err(s, 'joinClass', 'x'.repeat(100)).error).toBe('INVALID');
  });

  it(`失敗 ${JOIN_MAX_FAILURES} 次後鎖 ${JOIN_LOCK_MINUTES} 分鐘（RATE_LIMITED＋retryAfterMs），連正確代碼也擋；時間到恢復`, () => {
    const { h, classA } = createWorld();
    const code = classA.joinCode ?? '';
    const s = h.login('s1@example.com');
    for (let i = 0; i < JOIN_MAX_FAILURES; i++) {
      expect(h.ok(s, 'joinClass', 'ZZZZZZ')).toEqual({ ok: false, reason: 'NOT_FOUND' });
    }
    const locked = h.err(s, 'joinClass', code);
    expect(locked.error).toBe('RATE_LIMITED');
    expect(locked.retryAfterMs).toBeGreaterThan((JOIN_LOCK_MINUTES - 1) * 60_000);
    expect(locked.retryAfterMs).toBeLessThanOrEqual(JOIN_LOCK_MINUTES * 60_000);
    expect(locked.message).toMatch(/分鐘/);
    expect(sheetRows(h, SHEET_NAMES.memberships).some((r) => r[1] === 's1@example.com')).toBe(false);

    // 其他帳號不受影響（以帳號計）
    expect(h.ok(h.login('s2@example.com'), 'joinClass', code).ok).toBe(true);

    // 鎖期間重複嘗試不延長鎖
    h.ctx.advanceTimeMs((JOIN_LOCK_MINUTES * 60 - 30) * 1000);
    expect(h.err(s, 'joinClass', code).error).toBe('RATE_LIMITED');
    h.ctx.advanceTimeMs(60_000);
    expect(h.ok(s, 'joinClass', code).ok).toBe(true);
  });

  it('鎖到期後失敗次數重新計算；成功加入會清掉累計', () => {
    const { h, classA, classB } = createWorld();
    const s = h.login('s1@example.com');
    for (let i = 0; i < JOIN_MAX_FAILURES; i++) h.ok(s, 'joinClass', 'ZZZZZZ');
    h.ctx.advanceTimeMs((JOIN_LOCK_MINUTES * 60 + 1) * 1000);
    // 到期後再錯 4 次不會立刻鎖
    for (let i = 0; i < JOIN_MAX_FAILURES - 1; i++) h.ok(s, 'joinClass', 'ZZZZZZ');
    expect(h.ok(s, 'joinClass', classA.joinCode ?? '').ok).toBe(true);
    // 成功後清零：再錯 4 次仍可正常加入下一班
    for (let i = 0; i < JOIN_MAX_FAILURES - 1; i++) h.ok(s, 'joinClass', 'ZZZZZZ');
    expect(h.ok(s, 'joinClass', classB.joinCode ?? '').ok).toBe(true);
  });

  it('同班 alias 唯一（即使亂數一直抽到同一個）；同一人可加入多個班', () => {
    const { h, classA, classB } = createWorld();
    const tokens = Array.from({ length: 6 }, (_, i) => h.login(`s${i}@example.com`));
    const original = h.adapters.utilities.randomInt;
    h.adapters.utilities.randomInt = () => 0; // 最糟情況：永遠抽到同一組
    try {
      for (const t of tokens) h.ok(t, 'joinClass', classA.joinCode ?? '');
    } finally {
      h.adapters.utilities.randomInt = original;
    }
    const aliases = sheetRows(h, SHEET_NAMES.memberships)
      .filter((r) => r[0] === classA.classId)
      .map((r) => r[3]);
    expect(aliases).toHaveLength(7); // 老師＋6 學生
    expect(new Set(aliases).size).toBe(7);

    // 加入第二個班：兩個班各有一列，whoami 兩個都看得到
    expect(h.ok(tokens[0]!, 'joinClass', classB.joinCode ?? '').ok).toBe(true);
    expect(h.ok(tokens[0]!, 'whoami').classes.map((c) => c.name).sort()).toEqual(['乙班', '甲班']);
  });

  it('拿不到鎖 → BUSY＋retryAfterMs，且不算猜碼失敗', () => {
    const { h, classA } = createWorld();
    const s = h.login('s1@example.com');
    h.ctx.setLockBusy(true);
    const res = h.err(s, 'joinClass', classA.joinCode ?? '');
    expect(res.error).toBe('BUSY');
    expect(res.retryAfterMs).toBe(1_500);
    h.ctx.setLockBusy(false);
    expect(h.ctx.cacheStore.has('joinfail:s1@example.com')).toBe(false);
    expect(h.ok(s, 'joinClass', classA.joinCode ?? '').ok).toBe(true);
  });
});

describe('setClassArchived／resetJoinCode', () => {
  it('開班老師可封存與解除；回傳完整 ClassInfo（含代碼與人數）', () => {
    const { h, tokenA, classA } = createWorld();
    joinStudent(h, 's1@example.com', classA.joinCode ?? '');
    const archived = h.ok(tokenA, 'setClassArchived', classA.classId, true);
    expect(archived).toMatchObject({ archived: true, memberCount: 1, joinCode: classA.joinCode, myRole: 'teacher' });
    const row = sheetRows(h, SHEET_NAMES.classes).find((r) => r[0] === classA.classId);
    expect(row?.[5]).toBe('true');
    expect(h.err(tokenA, 'setClassArchived', classA.classId, 'yes' as unknown as boolean).error).toBe('INVALID');
  });

  it('resetJoinCode：新代碼不同且全域唯一，舊代碼立刻失效', () => {
    const { h, tokenA, classA, classB } = createWorld();
    const oldCode = classA.joinCode ?? '';
    const updated = h.ok(tokenA, 'resetJoinCode', classA.classId);
    expect(updated.joinCode).toMatch(CODE_PATTERN);
    expect(updated.joinCode).not.toBe(oldCode);
    expect(updated.joinCode).not.toBe(classB.joinCode);

    const s = h.login('s1@example.com');
    expect(h.ok(s, 'joinClass', oldCode)).toEqual({ ok: false, reason: 'NOT_FOUND' });
    expect(h.ok(s, 'joinClass', updated.joinCode ?? '').ok).toBe(true);
  });

  it('classId 格式錯誤 → INVALID；不存在的班 → NOT_FOUND', () => {
    const { h, tokenA } = createWorld();
    expect(h.err(tokenA, 'resetJoinCode', '../x').error).toBe('INVALID');
    expect(h.err(tokenA, 'resetJoinCode', 'c-nonexistent').error).toBe('NOT_FOUND');
  });
});

describe('whoami', () => {
  it('不寫入資料；學生沒有班級時 classes 為空；老師看得到自己班的代碼與人數', () => {
    const { h, tokenA, classA } = createWorld();
    const s = h.login('lonely@example.com');
    const snapshot = JSON.stringify([...h.ctx.sheets.entries()]);
    expect(h.ok(s, 'whoami')).toMatchObject({ role: 'student', classes: [] });
    joinStudent(h, 's1@example.com', classA.joinCode ?? '');
    const before = JSON.stringify([...h.ctx.sheets.entries()]);
    h.ok(tokenA, 'whoami');
    h.ok(tokenA, 'whoami');
    expect(JSON.stringify([...h.ctx.sheets.entries()])).toBe(before);
    expect(snapshot).not.toBe(before); // 加入班級才會寫入

    const teacher = h.ok(tokenA, 'whoami');
    expect(teacher.role).toBe('teacher');
    expect(teacher.classes).toHaveLength(1);
    expect(teacher.classes[0]).toMatchObject({ joinCode: classA.joinCode, memberCount: 1, capacity: 60 });
  });

  it('teachers 分頁只讀 A 欄：email 不分大小寫與空白；其他欄位的 email 不算', () => {
    const h = createHarness();
    h.adapters.spreadsheet
      .ensureSheet(SHEET_NAMES.teachers, ['email', 'note'])
      .appendRows([[' Teacher@Example.com ', 'other@example.com'], ['', 'sneaky@example.com']]);
    expect(h.ok(h.login('teacher@example.com'), 'whoami').role).toBe('teacher');
    expect(h.ok(h.login('other@example.com'), 'whoami').role).toBe('student');
    expect(h.ok(h.login('sneaky@example.com'), 'whoami').role).toBe('student');
  });

  it('老師被移出 teachers 名單後立即失去老師身分與開班權限', () => {
    const { h, tokenA, classA } = createWorld();
    h.ctx.sheets.get(SHEET_NAMES.teachers)!.rows = [['teacher-b@example.com', '']];
    expect(h.ok(tokenA, 'whoami').role).toBe('student');
    expect(h.err(tokenA, 'createClass', '新班').error).toBe('FORBIDDEN');
    expect(h.err(tokenA, 'resetJoinCode', classA.classId).error).toBe('FORBIDDEN');
    expect(h.ok(tokenA, 'whoami').classes[0]?.joinCode).toBeUndefined();
  });
});
