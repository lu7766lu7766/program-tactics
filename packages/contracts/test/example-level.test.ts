import { describe, expect, it } from 'vitest';
import example from '../examples/js-s1-u04.json';
import { LEVEL_SCHEMA_VERSION, type Level } from '../src';

const level = example as unknown as Level;

describe('範例關卡 js-s1-u04 符合契約', () => {
  it('schemaVersion 與 id 慣例', () => {
    expect(level.schemaVersion).toBe(LEVEL_SCHEMA_VERSION);
    expect(level.id).toBe(`${level.course}-s${level.semester}-u${String(level.unit).padStart(2, '0')}`);
  });

  it('骨架的空格標記在 blankLine 那一行', () => {
    const lines = level.skeleton.code.split('\n');
    expect(lines[level.skeleton.blankLine - 1]).toContain('/*__*/');
    expect(level.skeleton.actionPoints).toBe(1);
  });

  for (const d of ['normal', 'hard'] as const) {
    it(`${d}：恰好一個學生控制單位、測資 id 唯一、至少一題 basic`, () => {
      const v = level.variants[d];
      expect(v.battle.units.filter((u) => u.controlledByStudent)).toHaveLength(1);
      const ids = v.task.tests.map((t) => t.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(v.task.tests.some((t) => t.tier === 'basic')).toBe(true);
    });

    it(`${d}：單位都在棋盤內且不在障礙物上`, () => {
      const { board, units } = level.variants[d].battle;
      for (const u of units) {
        expect(u.x).toBeGreaterThanOrEqual(0);
        expect(u.x).toBeLessThan(board.width);
        expect(u.y).toBeGreaterThanOrEqual(0);
        expect(u.y).toBeLessThan(board.height);
        expect(board.obstacles.some((o) => o.x === u.x && o.y === u.y)).toBe(false);
      }
    });
  }
});
