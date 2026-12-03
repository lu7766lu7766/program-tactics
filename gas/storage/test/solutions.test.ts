import { describe, expect, it } from 'vitest';
import { SHEET_NAMES } from '../src';
import { LEVEL_1, LEVEL_2, SOLUTIONS, createWorld, joinStudent, sheetRows } from './fixtures';

describe('getSolution', () => {
  it('未開放時學生拿不到；開放後拿得到；關閉後又拿不到', () => {
    const { h, tokenA, classA } = createWorld();
    const s = joinStudent(h, 's1@example.com', classA.joinCode ?? '');
    expect(h.ok(s.token, 'getSolution', classA.classId, LEVEL_1)).toEqual({ released: false });

    expect(h.ok(tokenA, 'setSolutionReleased', classA.classId, LEVEL_1, true)).toEqual({ ok: true });
    expect(h.ok(s.token, 'getSolution', classA.classId, LEVEL_1)).toEqual({
      released: true,
      code: SOLUTIONS[LEVEL_1],
    });
    // 只開放了這一關
    expect(h.ok(s.token, 'getSolution', classA.classId, LEVEL_2)).toEqual({ released: false });

    h.ok(tokenA, 'setSolutionReleased', classA.classId, LEVEL_1, false);
    expect(h.ok(s.token, 'getSolution', classA.classId, LEVEL_1)).toEqual({ released: false });
    // 反覆開關只會更新同一列，不會長出多列
    h.ok(tokenA, 'setSolutionReleased', classA.classId, LEVEL_1, true);
    expect(sheetRows(h, SHEET_NAMES.solutionRelease)).toHaveLength(1);
  });

  it('開班老師不需開放就拿得到（需同時仍是 teacher）', () => {
    const { h, tokenA, classA } = createWorld();
    expect(h.ok(tokenA, 'getSolution', classA.classId, LEVEL_1)).toEqual({
      released: true,
      code: SOLUTIONS[LEVEL_1],
    });
    // 被移出 teachers 名單後，退回成「一般成員」：未開放就拿不到
    h.ctx.sheets.get(SHEET_NAMES.teachers)!.rows = [];
    expect(h.ok(tokenA, 'getSolution', classA.classId, LEVEL_1)).toEqual({ released: false });
  });

  it('開放是「每班獨立」：A 班開放不影響 B 班', () => {
    const { h, tokenA, classA, classB } = createWorld();
    const sb = joinStudent(h, 'sb@example.com', classB.joinCode ?? '');
    h.ok(tokenA, 'setSolutionReleased', classA.classId, LEVEL_1, true);
    expect(h.ok(sb.token, 'getSolution', classB.classId, LEVEL_1)).toEqual({ released: false });
    expect(h.ok(sb.token, 'listReleasedSolutions', classB.classId)).toEqual([]);
  });

  it('非班級成員拿不到（FORBIDDEN），即使該班已開放', () => {
    const { h, tokenA, classA } = createWorld();
    h.ok(tokenA, 'setSolutionReleased', classA.classId, LEVEL_1, true);
    const outsider = h.login('outsider@example.com');
    expect(h.err(outsider, 'getSolution', classA.classId, LEVEL_1).error).toBe('FORBIDDEN');
    expect(h.err(outsider, 'listReleasedSolutions', classA.classId).error).toBe('FORBIDDEN');
  });

  it('listReleasedSolutions：只列出已開放的關卡，學生與老師皆可查', () => {
    const { h, tokenA, classA } = createWorld();
    const s = joinStudent(h, 's1@example.com', classA.joinCode ?? '');
    h.ok(tokenA, 'setSolutionReleased', classA.classId, LEVEL_2, true);
    h.ok(tokenA, 'setSolutionReleased', classA.classId, LEVEL_1, true);
    h.ok(tokenA, 'setSolutionReleased', classA.classId, LEVEL_1, false);
    expect(h.ok(s.token, 'listReleasedSolutions', classA.classId)).toEqual([LEVEL_2]);
    expect(h.ok(tokenA, 'listReleasedSolutions', classA.classId)).toEqual([LEVEL_2]);
  });

  it('參數驗證與不洩漏：不存在的關卡', () => {
    const { h, tokenA, classA } = createWorld();
    const s = joinStudent(h, 's1@example.com', classA.joinCode ?? '');
    expect(h.err(s.token, 'getSolution', classA.classId, '=bad').error).toBe('INVALID');
    expect(h.err(tokenA, 'setSolutionReleased', classA.classId, 'js-s1-u99', true).error).toBe('NOT_FOUND');
    expect(h.err(tokenA, 'setSolutionReleased', classA.classId, LEVEL_1, 'yes' as unknown as boolean).error).toBe('INVALID');
    // 老師查不存在的關：NOT_FOUND；學生查未開放的不存在關：只回 released:false，不透露有沒有這一關
    expect(h.err(tokenA, 'getSolution', classA.classId, 'js-s1-u99').error).toBe('NOT_FOUND');
    expect(h.ok(s.token, 'getSolution', classA.classId, 'js-s1-u99')).toEqual({ released: false });
    // prototype 名稱不會被當成關卡
    expect(h.err(s.token, 'getSolution', classA.classId, '__proto__').error).toBe('INVALID');
  });

  it('標準解不會出現在 whoami、排行、幽靈等其他回應', () => {
    const { h, tokenA, classA } = createWorld();
    const s = joinStudent(h, 's1@example.com', classA.joinCode ?? '');
    const responses = [
      h.ok(s.token, 'whoami'),
      h.ok(s.token, 'leaderboard', classA.classId),
      h.ok(s.token, 'listReleasedSolutions', classA.classId),
      h.ok(tokenA, 'whoami'),
    ];
    for (const r of responses) expect(JSON.stringify(r)).not.toContain('標準解');
  });
});
