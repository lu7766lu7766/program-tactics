import type { TestReport, Trace } from '@pt/contracts';
import { describe, expect, it } from 'vitest';
import { sha256Hex } from '../util/sha256';
import { MAX_CODE_LENGTH, buildAiSubmission, buildBattleSubmission, summarizeBattle, buildExitTicketSubmission, buildTestsSubmission, codeTooLongMessage } from './build';

const info = {
  classId: 'c1',
  levelId: 'js-s1-u04',
  difficulty: 'normal' as const,
  code: 'let a = 1;',
  pasteEvents: 2,
  now: () => new Date('2026-03-01T01:02:03.000Z'),
  newId: () => 'id-1',
};

describe('組出 Submission', () => {
  it('共同欄位：冪等鍵、SHA-256、ISO 時間、貼上次數', () => {
    const s = buildTestsSubmission(info, { levelId: 'x' } as TestReport);
    expect(s).toMatchObject({
      kind: 'tests',
      submissionId: 'id-1',
      codeHash: sha256Hex('let a = 1;'),
      clientCreatedAt: '2026-03-01T01:02:03.000Z',
      pasteEvents: 2,
      classId: 'c1',
      levelId: 'js-s1-u04',
    });
  });

  it('對戰提交只帶摘要，使用 trace 的程式碼與難度（不上傳完整 trace）', () => {
    const trace = {
      seed: 5,
      actionPointsPerTurn: 3,
      code: 'battle code',
      difficulty: 'hard',
      steps: [1, 2, 3],
      result: { outcome: 'win', turns: 4, reason: '' },
    } as unknown as Trace;
    const s = buildBattleSubmission(info, trace);
    expect(s).toMatchObject({ kind: 'battle', difficulty: 'hard', code: 'battle code', summary: { seed: 5, actionPointsPerTurn: 3, outcome: 'win', turns: 4 } });
    expect(JSON.stringify(s)).not.toContain('"steps"');
  });

  it('打 PvE 的對戰提交不帶 opponentCodeHash 欄位', () => {
    const trace = { seed: 5, actionPointsPerTurn: 3, code: 'c', difficulty: 'normal', steps: [], result: { outcome: 'win', turns: 4, reason: '' } } as unknown as Trace;
    const s = buildBattleSubmission(info, trace);
    expect(s.kind === 'battle' && 'opponentCodeHash' in s.summary).toBe(false);
    expect(summarizeBattle(trace)).toEqual({ seed: 5, actionPointsPerTurn: 3, outcome: 'win', turns: 4 });
    expect('opponentCodeHash' in summarizeBattle(trace, {})).toBe(false);
  });

  it('打幽靈：傳入 opponentCodeHash 就寫進 BattleSummary', () => {
    const trace = { seed: 9, actionPointsPerTurn: 2, code: 'mine', difficulty: 'hard', steps: [], result: { outcome: 'lose', turns: 6, reason: '' } } as unknown as Trace;
    const s = buildBattleSubmission(info, trace, { opponentCodeHash: 'ghost-hash' });
    expect(s).toMatchObject({ kind: 'battle', difficulty: 'hard', code: 'mine', summary: { seed: 9, outcome: 'lose', opponentCodeHash: 'ghost-hash' } });
    expect(summarizeBattle(trace, { opponentCodeHash: 'ghost-hash' }).opponentCodeHash).toBe('ghost-hash');
  });

  it('提交 AI：kind 為 ai，帶共同欄位、沒有 report／summary', () => {
    const s = buildAiSubmission(info);
    expect(s).toMatchObject({ kind: 'ai', submissionId: 'id-1', classId: 'c1', levelId: 'js-s1-u04', difficulty: 'normal', code: 'let a = 1;', codeHash: sha256Hex('let a = 1;'), pasteEvents: 2, clientCreatedAt: '2026-03-01T01:02:03.000Z' });
    expect(s).not.toHaveProperty('report');
    expect(s).not.toHaveProperty('summary');
  });

  it('出場單提交', () => {
    const ticket = { line: 1, stepSeq: 0, battleSeed: 1, reason: 'other', note: 'x', diagnosedSample: false, lineVerified: true } as const;
    expect(buildExitTicketSubmission(info, ticket)).toMatchObject({ kind: 'exit-ticket', ticket });
  });

  it('程式太長要擋下', () => {
    expect(codeTooLongMessage('a'.repeat(MAX_CODE_LENGTH))).toBeNull();
    expect(codeTooLongMessage('a'.repeat(MAX_CODE_LENGTH + 1))).toContain('太長');
  });
});
