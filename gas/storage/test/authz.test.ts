import { describe, expect, it } from 'vitest';
import { SHEET_NAMES } from '../src';
import {
  AI_LEVEL,
  LEVEL_1,
  aiSubmission,
  batchRow,
  createWorld,
  joinStudent,
  sheetRows,
  testsSubmission,
} from './fixtures';

describe('越權：學生呼叫老師 API', () => {
  it('createClass／setClassArchived／resetJoinCode／setSolutionReleased／listClassAIs／submitBatchResults／exportGradesCsv 皆 FORBIDDEN', () => {
    const { h, classA } = createWorld();
    const { token, info } = joinStudent(h, 's1@example.com', classA.joinCode ?? '');
    const id = classA.classId;
    const calls = [
      h.err(token, 'createClass', '偷開班'),
      h.err(token, 'setClassArchived', id, true),
      h.err(token, 'resetJoinCode', id),
      h.err(token, 'setSolutionReleased', id, LEVEL_1, true),
      h.err(token, 'listClassAIs', id, AI_LEVEL),
      h.err(token, 'submitBatchResults', [batchRow(id, info.alias, info.alias)]),
      h.err(token, 'exportGradesCsv', id),
    ];
    for (const res of calls) {
      expect(res.error).toBe('FORBIDDEN');
      expect(res.message).toMatch(/[一-鿿]/);
    }
    // 沒有任何副作用
    expect(sheetRows(h, SHEET_NAMES.batchResults)).toHaveLength(0);
    expect(sheetRows(h, SHEET_NAMES.solutionRelease)).toHaveLength(0);
    expect(sheetRows(h, SHEET_NAMES.classes).find((r) => r[0] === id)?.[5]).toBe('false');
  });
});

describe('越權：A 班老師操作 B 班', () => {
  it('老師端 API 對別人的班一律 FORBIDDEN，B 班資料不變', () => {
    const { h, tokenA, classA, classB } = createWorld();
    const { info: studentInB } = joinStudent(h, 'sb@example.com', classB.joinCode ?? '');
    const id = classB.classId;
    const before = JSON.stringify([...h.ctx.sheets.entries()]);

    for (const res of [
      h.err(tokenA, 'setClassArchived', id, true),
      h.err(tokenA, 'resetJoinCode', id),
      h.err(tokenA, 'setSolutionReleased', id, LEVEL_1, true),
      h.err(tokenA, 'listClassAIs', id, AI_LEVEL),
      h.err(tokenA, 'exportGradesCsv', id),
      h.err(tokenA, 'submitBatchResults', [batchRow(id, studentInB.alias, studentInB.alias)]),
      // A 班自己的列夾帶 B 班的列：整批拒絕
      h.err(tokenA, 'submitBatchResults', [
        batchRow(classA.classId, classA.alias, classA.alias),
        batchRow(id, studentInB.alias, studentInB.alias, { seed: 2 }),
      ]),
    ]) {
      expect(res.error).toBe('FORBIDDEN');
    }
    expect(JSON.stringify([...h.ctx.sheets.entries()])).toBe(before);
  });

  it('A 班老師不是 B 班成員：看不到 B 班的排行、幽靈、標準解、已開放清單', () => {
    const { h, tokenA, classB } = createWorld();
    const id = classB.classId;
    expect(h.err(tokenA, 'leaderboard', id).error).toBe('FORBIDDEN');
    expect(h.err(tokenA, 'listGhosts', id, AI_LEVEL).error).toBe('FORBIDDEN');
    expect(h.err(tokenA, 'getSolution', id, LEVEL_1).error).toBe('FORBIDDEN');
    expect(h.err(tokenA, 'listReleasedSolutions', id).error).toBe('FORBIDDEN');
  });
});

describe('越權：學生跨班', () => {
  it('學生讀別班的排行與幽靈 → FORBIDDEN；不存在的班同樣 FORBIDDEN（不洩漏是否存在）', () => {
    const { h, classA, classB } = createWorld();
    const { token } = joinStudent(h, 's1@example.com', classA.joinCode ?? '');
    expect(h.err(token, 'leaderboard', classB.classId).error).toBe('FORBIDDEN');
    expect(h.err(token, 'listGhosts', classB.classId, AI_LEVEL).error).toBe('FORBIDDEN');
    expect(h.err(token, 'listReleasedSolutions', classB.classId).error).toBe('FORBIDDEN');
    expect(h.err(token, 'leaderboard', 'c-doesnotexist').error).toBe('FORBIDDEN');
    expect(h.err(token, 'listGhosts', 'c-doesnotexist', AI_LEVEL).error).toBe('FORBIDDEN');
    // 自己的班可以
    expect(h.ok(token, 'leaderboard', classA.classId)).toEqual([]);
    expect(h.ok(token, 'listGhosts', classA.classId, AI_LEVEL)).toEqual([]);
  });

  it('學生不能提交到別班或不存在的班，也沒有任何資料被寫入', () => {
    const { h, classA, classB } = createWorld();
    const { token } = joinStudent(h, 's1@example.com', classA.joinCode ?? '');
    expect(h.err(token, 'submit', aiSubmission(classB.classId, 'x1')).error).toBe('FORBIDDEN');
    expect(h.err(token, 'submit', aiSubmission('c-nope', 'x2')).error).toBe('FORBIDDEN');
    expect(sheetRows(h, SHEET_NAMES.submissions)).toHaveLength(0);
  });

  it('幽靈名單只含該班提交；不洩漏 email', () => {
    const { h, classA, classB } = createWorld();
    const a = joinStudent(h, 'sa@example.com', classA.joinCode ?? '');
    const b = joinStudent(h, 'sb@example.com', classB.joinCode ?? '');
    h.ok(a.token, 'submit', aiSubmission(classA.classId, 'a1', 'code-of-A'));
    h.ok(b.token, 'submit', aiSubmission(classB.classId, 'b1', 'code-of-B'));
    const ghosts = h.ok(a.token, 'listGhosts', classA.classId, AI_LEVEL);
    expect(ghosts.map((g) => g.code)).toEqual(['code-of-A']);
    expect(JSON.stringify(ghosts)).not.toContain('example.com');
  });

  it('listClassAIs 只回開班老師自己班的提交', () => {
    const { h, tokenA, classA, classB } = createWorld();
    const a = joinStudent(h, 'sa@example.com', classA.joinCode ?? '');
    const b = joinStudent(h, 'sb@example.com', classB.joinCode ?? '');
    h.ok(a.token, 'submit', aiSubmission(classA.classId, 'a1', 'A-code'));
    h.ok(b.token, 'submit', aiSubmission(classB.classId, 'b1', 'B-code'));
    expect(h.ok(tokenA, 'listClassAIs', classA.classId, AI_LEVEL).map((e) => e.code)).toEqual(['A-code']);
  });
});

describe('submitBatchResults：整批驗證', () => {
  it('夾帶非本班 alias（玩家或對手）→ 整批拒絕，一列都不寫', () => {
    const { h, tokenA, classA, classB } = createWorld();
    const sa = joinStudent(h, 'sa@example.com', classA.joinCode ?? '');
    const sb = joinStudent(h, 'sb@example.com', classB.joinCode ?? '');
    const good = batchRow(classA.classId, classA.alias, sa.info.alias, { seed: 1 });

    expect(h.err(tokenA, 'submitBatchResults', [good, batchRow(classA.classId, sa.info.alias, sb.info.alias, { seed: 2 })]).error).toBe('FORBIDDEN');
    expect(h.err(tokenA, 'submitBatchResults', [good, batchRow(classA.classId, sb.info.alias, sa.info.alias, { seed: 3 })]).error).toBe('FORBIDDEN');
    expect(h.err(tokenA, 'submitBatchResults', [good, batchRow(classA.classId, '不存在 #99', sa.info.alias, { seed: 4 })]).error).toBe('FORBIDDEN');
    expect(sheetRows(h, SHEET_NAMES.batchResults)).toHaveLength(0);

    // 全部合法才寫入（老師本人 alias 也算本班成員）
    expect(h.ok(tokenA, 'submitBatchResults', [good, batchRow(classA.classId, sa.info.alias, classA.alias, { seed: 5, outcome: 'lose' })])).toEqual({ ok: true });
    expect(sheetRows(h, SHEET_NAMES.batchResults)).toHaveLength(2);
  });

  it('任一列格式不合法 → INVALID，整批不寫', () => {
    const { h, tokenA, classA } = createWorld();
    const sa = joinStudent(h, 'sa@example.com', classA.joinCode ?? '');
    const good = batchRow(classA.classId, classA.alias, sa.info.alias);
    const bads = [
      { ...good, outcome: 'victory' },
      { ...good, seed: 'x' },
      { ...good, levelId: '=cmd()' },
      { ...good, classId: '../etc' },
      { ...good, playerAlias: '' },
      { ...good, turns: Number.NaN },
      'not a row',
      null,
    ];
    for (const bad of bads) {
      const res = h.err(tokenA, 'submitBatchResults', [good, bad] as never);
      expect(res.error).toBe('INVALID');
    }
    expect(h.err(tokenA, 'submitBatchResults', 'nope' as never).error).toBe('INVALID');
    expect(sheetRows(h, SHEET_NAMES.batchResults)).toHaveLength(0);
  });

  it('同批可含多個「自己開的班」；去重鍵 (batchId, player, opponent, seed)', () => {
    const { h, tokenA } = createWorld();
    const c1 = h.ok(tokenA, 'createClass', '甲二');
    const rows = [
      batchRow(c1.classId, c1.alias, c1.alias, { seed: 1 }),
      batchRow(c1.classId, c1.alias, c1.alias, { seed: 1 }), // 重複
      batchRow(c1.classId, c1.alias, c1.alias, { seed: 2 }),
    ];
    expect(h.ok(tokenA, 'submitBatchResults', rows)).toEqual({ ok: true });
    expect(sheetRows(h, SHEET_NAMES.batchResults)).toHaveLength(2);
    expect(h.ok(tokenA, 'submitBatchResults', rows)).toEqual({ ok: true, duplicate: true });
    expect(h.ok(tokenA, 'submitBatchResults', [])).toEqual({ ok: true });
  });
});

describe('封存班', () => {
  it('submit → FORBIDDEN；排行、幽靈、匯出、標準解仍可查', () => {
    const { h, tokenA, classA } = createWorld();
    const s = joinStudent(h, 's1@example.com', classA.joinCode ?? '');
    h.ok(s.token, 'submit', aiSubmission(classA.classId, 'before-archive', 'old'));
    h.ok(tokenA, 'setSolutionReleased', classA.classId, LEVEL_1, true);
    h.ok(tokenA, 'setClassArchived', classA.classId, true);

    const res = h.err(s.token, 'submit', aiSubmission(classA.classId, 'after-archive', 'new'));
    expect(res.error).toBe('FORBIDDEN');
    expect(res.message).toMatch(/封存/);
    expect(sheetRows(h, SHEET_NAMES.submissions)).toHaveLength(1);

    expect(h.ok(s.token, 'leaderboard', classA.classId)).toEqual([]);
    expect(h.ok(s.token, 'listGhosts', classA.classId, AI_LEVEL).map((g) => g.code)).toEqual(['old']);
    expect(h.ok(s.token, 'getSolution', classA.classId, LEVEL_1).released).toBe(true);
    expect(h.ok(tokenA, 'exportGradesCsv', classA.classId)).toContain('email,alias');
    expect(h.ok(s.token, 'whoami').classes[0]?.archived).toBe(true);
  });
});

describe('匯出成績', () => {
  it('排除開班老師本人；只含該班學生', () => {
    const { h, tokenA, classA, classB } = createWorld();
    const s1 = joinStudent(h, 's1@example.com', classA.joinCode ?? '');
    const sb = joinStudent(h, 'sb@example.com', classB.joinCode ?? '');
    h.ok(s1.token, 'submit', testsSubmission(classA.classId, 'sub-s1'));
    h.ok(sb.token, 'submit', testsSubmission(classB.classId, 'sub-sb'));
    // 老師自己也提交（試玩）
    h.ok(tokenA, 'submit', testsSubmission(classA.classId, 'sub-teacher'));

    const csv = h.ok(tokenA, 'exportGradesCsv', classA.classId);
    const lines = csv.split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain('s1@example.com');
    expect(csv).not.toContain('teacher-a@example.com');
    expect(csv).not.toContain('sb@example.com');
  });
});
