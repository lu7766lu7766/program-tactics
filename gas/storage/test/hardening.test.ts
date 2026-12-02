import type { Submission } from '@pt/contracts';
import { describe, expect, it } from 'vitest';
import { createStorageApi, escapeCsvCell } from '../src';
import { createFakeAdapters } from './fake-adapters';

function ai(submissionId: string, classId: string, code: string): Submission {
  return {
    submissionId,
    classId,
    levelId: 'js-s2-u01',
    difficulty: 'normal',
    code,
    codeHash: `hash-${submissionId}`,
    clientCreatedAt: '2026-12-03T00:00:00.000Z',
    clientVersion: '1.0.0',
    pasteEvents: 0,
    kind: 'ai',
  };
}

describe('Opus 驗收補強', () => {
  it('CSV 公式注入：= + - @ 開頭的文字加單引號，數字不受影響', () => {
    expect(escapeCsvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(escapeCsvCell('+1')).toBe("'+1");
    expect(escapeCsvCell('@a')).toBe("'@a");
    expect(escapeCsvCell(-3)).toBe('-3');
    expect(escapeCsvCell('js-s1-u04')).toBe('js-s1-u04');
  });

  it('levelId 格式不符時拒絕提交', async () => {
    const ctx = createFakeAdapters('student01@example.edu');
    const api = createStorageApi(ctx.adapters);
    const res = await api.submit({ ...ai('x1', 'class-101', 'v'), levelId: '=IMPORTXML("evil")' });
    expect(res.ok).toBe(false);
  });

  it('listGhosts 只回傳呼叫者自己班上的提交', async () => {
    const ctx = createFakeAdapters('student01@example.edu');
    const api = createStorageApi(ctx.adapters);
    await api.submit(ai('a1', 'class-101', 'mine'));
    ctx.setActiveEmail('student02@example.edu');
    await api.submit(ai('a2', 'class-202', 'other-class'));

    ctx.setActiveEmail('student01@example.edu');
    const ghosts = await api.listGhosts('js-s2-u01');
    expect(ghosts.map((g) => g.code)).toEqual(['mine']);
  });

  it('學生不能查別班排行榜', async () => {
    const ctx = createFakeAdapters('student01@example.edu');
    const api = createStorageApi(ctx.adapters);
    await api.submit(ai('a1', 'class-101', 'mine'));
    await expect(api.leaderboard('class-202')).rejects.toThrow();
    await expect(api.leaderboard('class-101')).resolves.toEqual([]);
  });

  it('去重只讀 submissionId 一欄，不讀整張 submissions', async () => {
    const ctx = createFakeAdapters('student01@example.edu');
    const api = createStorageApi(ctx.adapters);
    await api.submit(ai('a1', 'class-101', 'x'.repeat(1000)));
    ctx.resetSheetReadCounts();
    await api.submit(ai('a2', 'class-101', 'y'));
    expect(ctx.getSheetReadCount('submissions')).toBe(0);
  });
});
