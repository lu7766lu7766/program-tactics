import type { GhostEntry } from '@pt/contracts';
import { describe, expect, it } from 'vitest';
import { allBasicPassed, canLoadGhosts, canSubmitAi, filterOtherGhosts } from './ghost-gate';
import { GHOST_LEVEL_IDS, batchDifficultyOnLevelChange, isGhostLevel } from './ghost-levels';

const ghost = (alias: string): GhostEntry => ({ alias, levelId: 'js-s1-u15', codeHash: `h-${alias}`, code: 'x', submittedAt: '2026-12-01T00:00:00.000Z' });

describe('isGhostLevel', () => {
  it('只有上學期 U8、U15、U16 與下學期 S2-U4 是幽靈關卡', () => {
    expect([...GHOST_LEVEL_IDS]).toEqual(['js-s1-u08', 'js-s1-u15', 'js-s1-u16', 'js-s2-u04', 'js-s2-u08']);
    for (const id of GHOST_LEVEL_IDS) expect(isGhostLevel(id)).toBe(true);
    for (const id of ['js-s1-u01', 'js-s1-u07', 'js-s1-u09', 'js-s1-u14', '', 'js-s2-u15']) expect(isGhostLevel(id)).toBe(false);
  });
});

describe('batchDifficultyOnLevelChange（老師批次結算的預設難度）', () => {
  it('幽靈關卡一律預設 hard（老師仍可手動改回）', () => {
    for (const id of GHOST_LEVEL_IDS) {
      expect(batchDifficultyOnLevelChange(id, 'normal')).toBe('hard');
      expect(batchDifficultyOnLevelChange(id, 'hard')).toBe('hard');
    }
  });
  it('其他關卡保留老師目前的選擇', () => {
    expect(batchDifficultyOnLevelChange('js-s1-u14', 'normal')).toBe('normal');
    expect(batchDifficultyOnLevelChange('js-s1-u14', 'hard')).toBe('hard');
  });
});

describe('allBasicPassed', () => {
  it('全過才算；沒有基本題（total 0）不算', () => {
    expect(allBasicPassed(3, 3)).toBe(true);
    expect(allBasicPassed(2, 3)).toBe(false);
    expect(allBasicPassed(0, 0)).toBe(false);
  });
});

describe('canLoadGhosts', () => {
  it('班級模式且基本題全過才能載入', () => {
    expect(canLoadGhosts({ mode: 'class', basicPassed: 3, basicTotal: 3 })).toBe(true);
  });
  it('自由練習不能載入（不呼叫 listGhosts）', () => {
    expect(canLoadGhosts({ mode: 'free', basicPassed: 3, basicTotal: 3 })).toBe(false);
  });
  it('基本題沒全過、或總數為 0 都不能載入', () => {
    expect(canLoadGhosts({ mode: 'class', basicPassed: 2, basicTotal: 3 })).toBe(false);
    expect(canLoadGhosts({ mode: 'class', basicPassed: 0, basicTotal: 0 })).toBe(false);
  });
});

describe('filterOtherGhosts', () => {
  it('排除自己的 alias，保留其他人與原順序', () => {
    const out = filterOtherGhosts([ghost('甲'), ghost('我'), ghost('乙')], '我');
    expect(out.map((g) => g.alias)).toEqual(['甲', '乙']);
  });
  it('沒有自己時原樣回傳（新陣列，不改動輸入）', () => {
    const input = [ghost('甲')];
    const out = filterOtherGhosts(input, '我');
    expect(out).toEqual(input);
    expect(out).not.toBe(input);
  });
});

describe('canSubmitAi', () => {
  const ok = { mode: 'class' as const, archived: false, levelId: 'js-s1-u15', basicPassed: 3, basicTotal: 3, currentCodeHash: 'aaa', testedCodeHash: 'aaa' };

  it('未封存班級、幽靈關卡、基本題全過、程式碼就是測過的那份 → 可提交', () => {
    expect(canSubmitAi(ok)).toBe(true);
  });
  it('自由練習不可提交', () => {
    expect(canSubmitAi({ ...ok, mode: 'free' })).toBe(false);
  });
  it('已封存班級不可提交', () => {
    expect(canSubmitAi({ ...ok, archived: true })).toBe(false);
  });
  it('非幽靈關卡不可提交', () => {
    expect(canSubmitAi({ ...ok, levelId: 'js-s1-u14' })).toBe(false);
  });
  it('基本題沒全過（或總數為 0）不可提交', () => {
    expect(canSubmitAi({ ...ok, basicPassed: 2 })).toBe(false);
    expect(canSubmitAi({ ...ok, basicPassed: 0, basicTotal: 0 })).toBe(false);
  });
  it('過測資後又改了程式（codeHash 不同）不可提交', () => {
    expect(canSubmitAi({ ...ok, currentCodeHash: 'bbb' })).toBe(false);
  });
  it('還沒跑過測資（沒有 testedCodeHash）不可提交', () => {
    expect(canSubmitAi({ ...ok, testedCodeHash: null })).toBe(false);
    expect(canSubmitAi({ ...ok, testedCodeHash: undefined })).toBe(false);
    expect(canSubmitAi({ ...ok, testedCodeHash: '', currentCodeHash: '' })).toBe(false);
  });
});
