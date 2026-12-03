import type { BatchResultRow, ClassInfo, Submission } from '@pt/contracts';
import { createHarness, type Harness } from './harness';

export const LEVEL_1 = 'js-s1-u01';
export const LEVEL_2 = 'js-s1-u02';
export const AI_LEVEL = 'js-s2-u01';
export const SOLUTIONS: Record<string, string> = {
  [LEVEL_1]: 'function solve1() {\n  return "標準解一";\n}',
  [LEVEL_2]: 'function solve2() {\n  return "標準解二";\n}',
  [AI_LEVEL]: 'function onTurn() { attackNearest(); }',
};

export const TEACHER_A = 'teacher-a@example.com';
export const TEACHER_B = 'teacher-b@example.com';

export interface World {
  h: Harness;
  tokenA: string;
  tokenB: string;
  classA: ClassInfo;
  classB: ClassInfo;
}

/** 兩位老師各開一個班。 */
export function createWorld(): World {
  const h = createHarness(SOLUTIONS);
  h.addTeacher(TEACHER_A);
  h.addTeacher(TEACHER_B);
  const tokenA = h.login(TEACHER_A);
  const tokenB = h.login(TEACHER_B);
  const classA = h.ok(tokenA, 'createClass', '甲班');
  const classB = h.ok(tokenB, 'createClass', '乙班');
  return { h, tokenA, tokenB, classA, classB };
}

/** 學生登入並以代碼加入班級，回傳 session 與班級資訊。 */
export function joinStudent(
  h: Harness,
  email: string,
  joinCode: string,
): { token: string; info: ClassInfo } {
  const token = h.login(email);
  const res = h.ok(token, 'joinClass', joinCode);
  if (!res.ok) throw new Error(`加入失敗：${res.reason}`);
  return { token, info: res.class };
}

export function aiSubmission(
  classId: string,
  submissionId: string,
  code = 'function onTurn() {}',
  levelId = AI_LEVEL,
): Submission {
  return {
    submissionId,
    classId,
    levelId,
    difficulty: 'normal',
    code,
    codeHash: `hash-${submissionId}`,
    clientCreatedAt: '2026-12-03T00:00:00.000Z',
    clientVersion: '1.0.0',
    pasteEvents: 0,
    kind: 'ai',
  };
}

export function testsSubmission(
  classId: string,
  submissionId: string,
  overrides: Partial<Submission> = {},
): Submission {
  return {
    submissionId,
    classId,
    levelId: LEVEL_1,
    difficulty: 'normal',
    code: 'function onTurn() { moveTo(1, 0); }',
    codeHash: 'abc123',
    clientCreatedAt: '2026-12-03T00:00:00.000Z',
    clientVersion: '1.0.0',
    pasteEvents: 0,
    kind: 'tests',
    report: {
      levelId: LEVEL_1,
      usedSkeleton: false,
      results: [],
      basicPassed: 3,
      basicTotal: 3,
      hardPassed: 1,
      hardTotal: 1,
      actionPoints: 4,
    },
    ...overrides,
  } as Submission;
}

export function batchRow(
  classId: string,
  playerAlias: string,
  opponentAlias: string,
  overrides: Partial<BatchResultRow> = {},
): BatchResultRow {
  return {
    batchId: 'batch-1',
    classId,
    levelId: AI_LEVEL,
    playerAlias,
    opponentAlias,
    playerCodeHash: 'p1',
    opponentCodeHash: 'p2',
    seed: 1,
    outcome: 'win',
    turns: 10,
    ...overrides,
  };
}

export function sheetRows(h: Harness, name: string): unknown[][] {
  return h.ctx.sheets.get(name)?.rows ?? [];
}
