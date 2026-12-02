import { describe, expect, it } from 'vitest';
import type { Level, Point, TestCase } from '@pt/contracts';
import { BLANK, levelFiles } from './load';

/**
 * 行為驗證：不借助 WP1 引擎，直接用 Node 的 new Function 執行 task 函式。
 * task 模式只注入純函式 distance、log（見 student-api.ts TASK_MODE_GLOBALS），
 * distance 為曼哈頓距離。
 */

/** 骨架空格的「正解填空字串」不在 Level 型別裡，放在這張對照表（換關卡要補一列）。 */
const BLANK_ANSWERS: Record<string, string> = {
  'js-s1-u01': '4',
  'js-s1-u02': 'unit.potion',
  'js-s1-u03': 'hp / atk',
  'js-s1-u04': 'me.range',
};

/**
 * 「天真解」：通過全部 basic、但故意漏掉挑戰題考的重點。
 * 用來證明 hard 測資真的有鑑別力（單位 1 的挑戰題只是送分的型別檢查，所以沒有天真解）。
 */
const NAIVE_ANSWERS: Record<string, { replace: [string, string]; failsHard: string[] } | null> = {
  'js-s1-u01': null,
  'js-s1-u02': { replace: ['hp = hp + unit.potion;', 'hp = hp + 3;'], failsHard: ['h1', 'h2'] },
  'js-s1-u03': { replace: ['Math.ceil(hp / atk)', 'hp / atk'], failsHard: ['h1', 'h2', 'h3'] },
  'js-s1-u04': {
    replace: ['  if (!enemy.alive) {\n    return false;\n  }\n', ''],
    failsHard: ['h1'],
  },
};

function manhattan(a: Point, b: Point): number {
  if (!a || !b) return Infinity;
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

/** 把整份程式放進沙盒函式，取出 task 函式（onTurn 只是宣告，不會被呼叫）。 */
function loadTaskFunction(code: string, functionName: string): (...args: unknown[]) => unknown {
  const factory = new Function('distance', 'log', `${code}\n;return ${functionName};`);
  const fn = factory(manhattan, () => {}) as unknown;
  if (typeof fn !== 'function') throw new Error(`找不到函式 ${functionName}`);
  return fn as (...args: unknown[]) => unknown;
}

interface Outcome { id: string; passed: boolean; actual: unknown }

function runTests(code: string, level: Level): Outcome[] {
  const fn = loadTaskFunction(code, level.task.functionName);
  return level.task.tests.map((t: TestCase) => {
    let actual: unknown;
    try {
      actual = fn(...structuredClone(t.args));
    } catch (e) {
      actual = `例外：${(e as Error).message}`;
    }
    return { id: t.id, passed: deepEqual(actual, t.expected), actual };
  });
}

const tierOf = (level: Level, id: string) => level.task.tests.find((t) => t.id === id)?.tier;
const failedOf = (level: Level, rs: Outcome[], tier: 'basic' | 'hard') =>
  rs.filter((r) => tierOf(level, r.id) === tier && !r.passed);

describe('行為驗證：直接執行各關程式', () => {
  it('對照表涵蓋所有關卡', () => {
    for (const { level } of levelFiles) {
      expect(BLANK_ANSWERS[level.id], `${level.id} 缺少骨架正解`).toBeTruthy();
      expect(level.id in NAIVE_ANSWERS, `${level.id} 缺少天真解設定`).toBe(true);
    }
  });

  describe.each(levelFiles.map((f) => [f.level.id, f.level] as const))('%s', (id, level) => {
    it('標準解：basic 與 hard 全部通過', () => {
      const rs = runTests(level.solution, level);
      expect(rs.filter((r) => !r.passed), JSON.stringify(rs)).toEqual([]);
    });

    it('骨架填入正解後：basic 全部通過', () => {
      const filled = level.skeleton.code.replace(BLANK, BLANK_ANSWERS[id] as string);
      expect(filled).not.toContain(BLANK);
      const rs = runTests(filled, level);
      expect(failedOf(level, rs, 'basic'), JSON.stringify(rs)).toEqual([]);
    });

    it('骨架沒填空（原樣）執行不會通過所有 basic：空格確實是關鍵', () => {
      // /*__*/ 是註解，拿掉後 return 後面是空的 → 回傳 undefined 或語法錯誤，都不該全過
      let allPass = true;
      try {
        allPass = failedOf(level, runTests(level.skeleton.code, level), 'basic').length === 0;
      } catch {
        allPass = false;
      }
      expect(allPass).toBe(false);
    });

    it('範例錯誤 sampleBug：至少一題 basic 不通過', () => {
      const rs = runTests(level.sampleBug.code, level);
      expect(failedOf(level, rs, 'basic').length, JSON.stringify(rs)).toBeGreaterThanOrEqual(1);
    });

    it('範例錯誤的 bugLine 那一行，與標準解的任何一行都不同（行號確實指到有問題的寫法）', () => {
      const bugLine = level.sampleBug.code.split('\n')[level.sampleBug.bugLine - 1] ?? '';
      expect(level.solution.split('\n')).not.toContain(bugLine);
    });

    it('起始碼（學生還沒動手）不會直接通過所有 basic', () => {
      const rs = runTests(level.starterCode, level);
      expect(failedOf(level, rs, 'basic').length).toBeGreaterThanOrEqual(1);
    });

    it('起始碼不含骨架空格標記', () => {
      expect(level.starterCode).not.toContain(BLANK);
    });

    const naive = NAIVE_ANSWERS[id];
    if (naive) {
      it('天真解：通過所有 basic，但卡在挑戰題（hard 有鑑別力）', () => {
        expect(level.solution).toContain(naive.replace[0]);
        const code = level.solution.replace(naive.replace[0], naive.replace[1]);
        const rs = runTests(code, level);
        expect(failedOf(level, rs, 'basic'), JSON.stringify(rs)).toEqual([]);
        expect(failedOf(level, rs, 'hard').map((r) => r.id).sort()).toEqual([...naive.failsHard].sort());
      });
    }
  });
});

describe('AP 換算（依 level.ts 的公式）模擬', () => {
  const ap = (basicPassed: number, basicTotal: number, hardPassed: number, hardTotal: number) =>
    Math.min(4, Math.round((basicPassed / basicTotal) * 3) + (hardTotal > 0 && hardPassed === hardTotal ? 1 : 0));

  it.each(levelFiles.map((f) => [f.level.id, f.level] as const))('%s：標準解 4 AP、天真解 3 AP（若有）', (id, level) => {
    const bt = level.task.tests.filter((t) => t.tier === 'basic').length;
    const ht = level.task.tests.filter((t) => t.tier === 'hard').length;
    expect(ap(bt, bt, ht, ht)).toBe(4);
    if (NAIVE_ANSWERS[id]) expect(ap(bt, bt, 0, ht)).toBe(3);
  });
});
