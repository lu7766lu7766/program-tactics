import { describe, expect, it } from 'vitest';
import { rawLevels } from '../test-support/raw-levels';
import { unitDisplayName, unitGlyph, unitKind } from './units';

const u = (id: string, team: 'player' | 'enemy', name = '某單位') => ({ id, name, team });

describe('unitGlyph：依單位 id 前綴決定印璽上的字', () => {
  it('knight- 騎、archer- 弓、guard- 盾、soldier- 步', () => {
    expect(unitGlyph(u('knight-01', 'player'))).toBe('騎');
    expect(unitGlyph(u('archer-01', 'player'))).toBe('弓');
    expect(unitGlyph(u('guard-02', 'player'))).toBe('盾');
    expect(unitGlyph(u('soldier-03', 'player'))).toBe('步');
  });
  it('slime- 與其他敵方顯示「賊」', () => {
    expect(unitGlyph(u('slime-01', 'enemy'))).toBe('賊');
    expect(unitGlyph(u('bandit-01', 'enemy'))).toBe('賊');
    expect(unitGlyph(u('boss', 'enemy'))).toBe('賊');
  });
  it('前綴優先於陣營：敵方的 archer- 仍然是「弓」', () => {
    expect(unitGlyph(u('archer-01', 'enemy'))).toBe('弓');
  });
  it('沒有連字號、補零或大小寫不同也認得', () => {
    expect(unitGlyph(u('knight', 'player'))).toBe('騎');
    expect(unitGlyph(u('Guard2', 'player'))).toBe('盾');
    expect(unitKind('slime-1')).toBe('slime');
  });
  it('不認得的我方單位退回名稱第一個字；沒有名稱就用「兵」', () => {
    expect(unitGlyph(u('mage-01', 'player', '法師'))).toBe('法');
    expect(unitGlyph(u('???', 'player', ''))).toBe('兵');
  });
  it('目前所有關卡的單位都對得到一個字', () => {
    for (const lv of rawLevels) {
      for (const b of Object.values(lv.battles)) {
        for (const unit of b.units) expect(Array.from(unitGlyph(unit))).toHaveLength(1);
      }
    }
  });
});

describe('unitDisplayName：讀關卡單位的 name 欄位', () => {
  it('用 name；空白時退回 id', () => {
    expect(unitDisplayName({ id: 'slime-01', name: '黃巾兵' })).toBe('黃巾兵');
    expect(unitDisplayName({ id: 'slime-01', name: '  ' })).toBe('slime-01');
  });
});
