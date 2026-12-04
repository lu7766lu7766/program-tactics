import { describe, expect, it } from 'vitest';
import { GHOST_ARCHIVED_NOTICE, GHOST_BASIC_NOTICE, GHOST_FREE_NOTICE, describeGhostPanel, type GhostPanelInput } from './ghost-panel';

const base: GhostPanelInput = {
  mode: 'class',
  archived: false,
  levelId: 'js-s1-u15',
  basicPassed: 3,
  basicTotal: 3,
  actionPoints: 4,
  currentCodeHash: 'h1',
  testedCodeHash: 'h1',
  ghostCount: 2,
  battling: false,
  loading: false,
};

describe('describeGhostPanel：什麼時候哪些按鈕可以按', () => {
  it('班級、基本題全過、程式是測過的那份：載入、挑戰、提交都可以', () => {
    expect(describeGhostPanel(base)).toMatchObject({ notice: null, canLoad: true, canChallenge: true, canSubmit: true });
  });

  it('自由練習：全部不能按，顯示中文說明（不載入幽靈、不提交）', () => {
    const v = describeGhostPanel({ ...base, mode: 'free' });
    expect(v).toMatchObject({ notice: GHOST_FREE_NOTICE, canLoad: false, canChallenge: false, canSubmit: false });
    expect(GHOST_FREE_NOTICE).toContain('自由練習');
  });

  it('已結束（封存）班級：可以載入幽靈挑戰，但不能提交 AI', () => {
    const v = describeGhostPanel({ ...base, archived: true });
    expect(v).toMatchObject({ notice: GHOST_ARCHIVED_NOTICE, canLoad: true, canChallenge: true, canSubmit: false });
    expect(v.submitHint).toContain('已結束');
  });

  it('基本題沒全過（或還沒跑測資）：不能載入、不能挑戰、不能提交', () => {
    for (const [p, t] of [[2, 3], [0, 0]] as const) {
      const v = describeGhostPanel({ ...base, basicPassed: p, basicTotal: t });
      expect(v).toMatchObject({ notice: GHOST_BASIC_NOTICE, canLoad: false, canChallenge: false, canSubmit: false });
    }
  });

  it('過測資後又改了程式：還可以載入、挑戰，但不能提交，並提示重新執行測資', () => {
    const v = describeGhostPanel({ ...base, currentCodeHash: 'h2' });
    expect(v).toMatchObject({ canLoad: true, canChallenge: true, canSubmit: false });
    expect(v.submitHint).toContain('執行測資');
  });

  it('還沒載入幽靈或名單是空的：不能挑戰；對戰中也不能再挑戰', () => {
    expect(describeGhostPanel({ ...base, ghostCount: null }).canChallenge).toBe(false);
    expect(describeGhostPanel({ ...base, ghostCount: 0 }).canChallenge).toBe(false);
    expect(describeGhostPanel({ ...base, battling: true }).canChallenge).toBe(false);
  });

  it('載入中：載入鈕暫時不能按', () => {
    expect(describeGhostPanel({ ...base, loading: true }).canLoad).toBe(false);
  });

  it('非幽靈關卡不能提交 AI（防呆）', () => {
    expect(describeGhostPanel({ ...base, levelId: 'js-s1-u14' }).canSubmit).toBe(false);
  });
});
