import { describe, expect, it } from 'vitest';
import example from '../examples/js-s1-u04.json';
import index from '../examples/index.json';
import { EXIT_TICKET_REASONS, GRADE_CSV_COLUMNS, LEVEL_SCHEMA_VERSIONS, STUDENT_ENTRY_POINT, type Level, type LevelIndex } from '../src';

const level = example as unknown as Level;
const levelIndex = index as unknown as LevelIndex;

describe('範例關卡 js-s1-u04 符合契約', () => {
  it('schemaVersion 與 id 慣例', () => {
    expect(LEVEL_SCHEMA_VERSIONS).toContain(level.schemaVersion);
    expect(level.schemaVersion).toBe(1);
    expect(levelIndex.schemaVersion).toBe(1);
    expect(level.id).toBe(`${level.course}-s${level.semester}-u${String(level.unit).padStart(2, '0')}`);
  });

  it('測資 id 唯一、至少一題 basic', () => {
    const ids = level.task.tests.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(level.task.tests.some((t) => t.tier === 'basic')).toBe(true);
  });

  it('骨架：空格在 blankLine、含 onTurn、給 1 AP', () => {
    const lines = level.skeleton.code.split('\n');
    expect(lines[level.skeleton.blankLine - 1]).toContain('/*__*/');
    expect(level.skeleton.code).toContain(`function ${STUDENT_ENTRY_POINT}(`);
    expect(level.skeleton.actionPoints).toBe(1);
  });

  it('範例錯誤：bugLine 在範圍內、錯因合法', () => {
    expect(level.sampleBug.bugLine).toBeGreaterThanOrEqual(1);
    expect(level.sampleBug.bugLine).toBeLessThanOrEqual(level.sampleBug.code.split('\n').length);
    expect(EXIT_TICKET_REASONS).toContain(level.sampleBug.expectedReason);
  });

  for (const d of ['normal', 'hard'] as const) {
    it(`${d}：恰好一個學生控制單位、單位 id 補零且唯一`, () => {
      const { units } = level.battles[d];
      expect(units.filter((u) => u.controlledByStudent)).toHaveLength(1);
      for (const u of units) expect(u.id).toMatch(/-\d{2}$/);
      expect(new Set(units.map((u) => u.id)).size).toBe(units.length);
    });

    it(`${d}：單位都在棋盤內、不在障礙物上、不重疊`, () => {
      const { board, units } = level.battles[d];
      const seen = new Set<string>();
      for (const u of units) {
        expect(u.x).toBeGreaterThanOrEqual(0);
        expect(u.x).toBeLessThan(board.width);
        expect(u.y).toBeGreaterThanOrEqual(0);
        expect(u.y).toBeLessThan(board.height);
        expect(board.obstacles.some((o) => o.x === u.x && o.y === u.y)).toBe(false);
        const key = `${u.x},${u.y}`;
        expect(seen.has(key)).toBe(false);
        seen.add(key);
      }
    });
  }

  it('題目變體：params、toolbox 與 variants 符合契約（v1 與 v0 同樣的測資 id 與 tier）', () => {
    expect(level.params).toEqual({});
    expect(Array.isArray(level.toolbox.new)).toBe(true);
    expect(Array.isArray(level.toolbox.review)).toBe(true);
    expect(level.task.variants.length).toBeGreaterThanOrEqual(1);
    const shape = (tests: Level['task']['tests']) => tests.map((t) => `${t.id}:${t.tier}`).sort();
    for (const v of level.task.variants) {
      expect(v.id).toMatch(/^v[1-9]\d*$/);
      expect(shape(v.tests)).toEqual(shape(level.task.tests));
    }
  });

  it('成績 CSV 欄位：variantId 在最後', () => {
    expect(GRADE_CSV_COLUMNS.at(-1)).toBe('variantId');
    expect(GRADE_CSV_COLUMNS[0]).toBe('email');
  });

  it('關卡索引列出此關', () => {
    expect(levelIndex.levels.some((l) => l.id === level.id && l.file === `${level.id}.json`)).toBe(true);
  });
});
