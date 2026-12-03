import { describe, expect, it } from 'vitest';
import { computeActionPoints } from '@pt/engine';
import { EMPTY_TALLY, newlyFilled, tallyFromReport, tallyLabel, type TallyReportLike } from './tally';

const rep = (basicPassed: number, basicTotal: number, hardPassed: number, hardTotal: number, usedSkeleton = false): TallyReportLike => ({
  actionPoints: computeActionPoints({ basicPassed, basicTotal, hardPassed, hardTotal, usedSkeleton }),
  basicPassed,
  basicTotal,
  hardPassed,
  hardTotal,
  usedSkeleton,
});

describe('tallyFromReport：虎符數量', () => {
  it('還沒跑測資：4 個槽都是凹痕', () => {
    expect(tallyFromReport(null)).toEqual(EMPTY_TALLY);
    expect(EMPTY_TALLY.count).toBe(0);
  });
  it('基本題換 0～3 枚，挑戰槽不亮', () => {
    expect(tallyFromReport(rep(0, 3, 0, 1)).slots).toEqual([false, false, false, false]);
    expect(tallyFromReport(rep(1, 3, 0, 1)).slots).toEqual([true, false, false, false]);
    expect(tallyFromReport(rep(2, 3, 0, 1)).slots).toEqual([true, true, false, false]);
    expect(tallyFromReport(rep(3, 3, 0, 1)).slots).toEqual([true, true, true, false]);
  });
  it('基本題全過、挑戰題全過：第 4 枚（金色）才亮，共 4 枚', () => {
    const t = tallyFromReport(rep(3, 3, 1, 1));
    expect(t.slots).toEqual([true, true, true, true]);
    expect(t.count).toBe(4);
  });
  it('基本題沒全過時，挑戰題全過也沒有加成', () => {
    expect(tallyFromReport(rep(2, 3, 1, 1)).count).toBe(2);
  });
  it('用了保底骨架：最多 1 枚，挑戰槽不亮', () => {
    expect(tallyFromReport(rep(3, 3, 1, 1, true)).slots).toEqual([true, false, false, false]);
    expect(tallyFromReport(rep(2, 3, 0, 1, true)).count).toBe(0);
  });
  it('枚數永遠等於引擎算出的行動點（不論各種通過數）', () => {
    for (let bt = 1; bt <= 4; bt += 1) {
      for (let bp = 0; bp <= bt; bp += 1) {
        for (let hp = 0; hp <= 2; hp += 1) {
          for (const skel of [false, true]) {
            const r = rep(bp, bt, hp, 2, skel);
            expect(tallyFromReport(r).count).toBe(r.actionPoints);
          }
        }
      }
    }
  });
});

describe('newlyFilled：這次新合上的槽（依序播動畫）', () => {
  it('從 0 到 3：依序是第 0、1、2 槽', () => {
    expect(newlyFilled(EMPTY_TALLY, tallyFromReport(rep(3, 3, 0, 1)))).toEqual([0, 1, 2]);
  });
  it('已經亮的不重播；只有新增的播', () => {
    expect(newlyFilled(tallyFromReport(rep(2, 3, 0, 1)), tallyFromReport(rep(3, 3, 1, 1)))).toEqual([2, 3]);
  });
  it('變少或不變：沒有要播的', () => {
    expect(newlyFilled(tallyFromReport(rep(3, 3, 1, 1)), tallyFromReport(rep(1, 3, 0, 1)))).toEqual([]);
    expect(newlyFilled(tallyFromReport(rep(3, 3, 0, 1)), tallyFromReport(rep(3, 3, 0, 1)))).toEqual([]);
  });
});

describe('tallyLabel：螢幕閱讀器的說明', () => {
  it('還沒測資、與有結果時的說明', () => {
    expect(tallyLabel(EMPTY_TALLY, false)).toContain('尚未');
    expect(tallyLabel(tallyFromReport(rep(3, 3, 1, 1)), true)).toBe('行動點 4：基本 3／3，挑戰 1／1');
  });
});
