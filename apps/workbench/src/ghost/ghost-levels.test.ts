/**
 * 幽靈關卡自動驗證：GHOST_LEVEL_IDS 內每一關的 hard 戰場都必須是 1v1 點對稱鏡像競技場
 * （docs/levels-u08-u15-u16-spec.md 第 2 節）。
 */
import type { BattleSpec as BattleSetup, Level, UnitSpec as UnitSetup } from '@pt/contracts';
import { describe, expect, it } from 'vitest';
import { rawLevels } from '../test-support/raw-levels';
import { GHOST_LEVEL_IDS } from './ghost-levels';

const prefixOf = (id: string): string => id.replace(/-\d+$/, '');

/** 回傳違反鏡像規則的描述；全部符合回傳空陣列 */
export function mirrorViolations(battle: BattleSetup): string[] {
  const out: string[] = [];
  const players = battle.units.filter((u) => u.controlledByStudent);
  const enemies = battle.units.filter((u) => u.team === 'enemy');
  if (battle.units.length !== 2 || players.length !== 1 || enemies.length !== 1) {
    return [`必須恰好 1 個玩家單位對 1 個敵方單位（目前 ${players.length} 對 ${enemies.length}，共 ${battle.units.length} 個單位）`];
  }
  const u1 = players[0] as UnitSetup;
  const u2 = enemies[0] as UnitSetup;
  if (prefixOf(u1.id) !== prefixOf(u2.id)) out.push(`兵種前綴不同：${u1.id} vs ${u2.id}`);
  for (const k of ['hp', 'atk', 'range', 'move'] as const) {
    if (u1[k] !== u2[k]) out.push(`${k} 不同：${u1[k]} vs ${u2[k]}`);
  }
  const { width, height, obstacles } = battle.board;
  if (u2.x !== width - 1 - u1.x || u2.y !== height - 1 - u1.y) {
    out.push(`單位座標不是點對稱：(${u1.x},${u1.y}) 的對稱點應為 (${width - 1 - u1.x},${height - 1 - u1.y})，實際 (${u2.x},${u2.y})`);
  }
  const has = (x: number, y: number) => obstacles.some((o) => o.x === x && o.y === y);
  for (const o of obstacles) {
    if (!has(width - 1 - o.x, height - 1 - o.y)) out.push(`障礙物 (${o.x},${o.y}) 的對稱點 (${width - 1 - o.x},${height - 1 - o.y}) 不在障礙物中`);
  }
  return out;
}

const byId = new Map<string, Level>(rawLevels.map((l) => [l.id, l]));

describe('mirrorViolations 本身（驗證器自測）', () => {
  const unit = (id: string, team: 'player' | 'enemy', x: number, y: number, extra: Partial<UnitSetup> = {}): UnitSetup =>
    ({ id, name: '兵', team, hp: 10, atk: 3, range: 1, move: 2, x, y, ...(team === 'player' ? { controlledByStudent: true } : {}), ...extra }) as UnitSetup;
  const battle = (units: UnitSetup[], obstacles: Array<{ x: number; y: number }> = []): BattleSetup =>
    ({ board: { width: 7, height: 5, obstacles }, units, enemyAI: { builtin: 'chaser' }, enemyActionPointsPerTurn: 2, winCondition: { type: 'eliminate' }, maxTurns: 10 }) as BattleSetup;

  it('合格的鏡像戰場沒有違規', () => {
    expect(mirrorViolations(battle([unit('knight-01', 'player', 0, 1), unit('knight-02', 'enemy', 6, 3)], [{ x: 3, y: 1 }, { x: 3, y: 3 }]))).toEqual([]);
  });
  it('抓出：座標不對稱、數值不同、前綴不同、障礙不對稱、單位數量不對', () => {
    expect(mirrorViolations(battle([unit('knight-01', 'player', 0, 1), unit('knight-02', 'enemy', 6, 2)])).join()).toContain('點對稱');
    expect(mirrorViolations(battle([unit('knight-01', 'player', 0, 1), unit('knight-02', 'enemy', 6, 3, { hp: 11 })])).join()).toContain('hp 不同');
    expect(mirrorViolations(battle([unit('knight-01', 'player', 0, 1), unit('archer-02', 'enemy', 6, 3)])).join()).toContain('兵種前綴');
    expect(mirrorViolations(battle([unit('knight-01', 'player', 0, 1), unit('knight-02', 'enemy', 6, 3)], [{ x: 3, y: 1 }])).join()).toContain('障礙物');
    expect(mirrorViolations(battle([unit('knight-01', 'player', 0, 1), unit('slime-01', 'enemy', 6, 3), unit('slime-02', 'enemy', 5, 3)])).join()).toContain('恰好 1 個');
  });
});

describe('幽靈關卡：hard 戰場必須是 1v1 點對稱鏡像競技場', () => {
  // 合併後移除暫時守衛：改為驗證全部 GHOST_LEVEL_IDS 皆存在
  // （本分支只有 U15；U8 與 U16 在另一條分支，合併後由主控改成「三關都必須存在」）
  it('js-s1-u15 必須存在（本分支的必備關卡）', () => {
    expect(byId.has('js-s1-u15')).toBe(true);
  });

  const loaded = GHOST_LEVEL_IDS.filter((id) => byId.has(id));
  it('至少載入了一關幽靈關卡', () => {
    expect(loaded.length).toBeGreaterThanOrEqual(1);
  });

  for (const id of loaded) {
    it(`${id} 的 hard 戰場符合鏡像規則`, () => {
      const level = byId.get(id) as Level;
      expect(mirrorViolations(level.battles.hard)).toEqual([]);
    });
  }
});
