import { describe, expect, it } from 'vitest';
import {
  BASE_VARIANT_ID,
  applyParams,
  findPlaceholders,
  resolveLevelVariant,
  variantIdsOf,
  type Level,
  type TestCase,
  type VariantParams,
} from '@pt/contracts';
import { runTestsSync } from '@pt/engine';
import { BLANK, rawLevelFiles } from './load';
import { ANSWER_POSITION_LEVELS, MIN_VARIANTS, NAIVE_ANSWERS, applyNaive, blankAnswer } from './fixtures';

/**
 * 題目變體驗證（設計第 3.4 節）：
 *  - 結構：id、params、測資 id／tier 分布、佔位符、不含答案欄位；
 *  - 行為：標準解跑 v0 與每個 vN 驗證 expected；骨架、sampleBug、起始碼、天真解在每個版本都符合規則。
 */

const levels = rawLevelFiles.map((f) => f.level);
const ids = (tests: TestCase[]) => tests.map((t) => t.id).sort();
const tiers = (tests: TestCase[]) => tests.map((t) => `${t.id}:${t.tier}`).sort();
const paramsOf = (level: Level, vid: string): VariantParams =>
  vid === BASE_VARIANT_ID ? level.params : (level.task.variants.find((v) => v.id === vid)?.params as VariantParams);
const testsOf = (level: Level, vid: string): TestCase[] =>
  vid === BASE_VARIANT_ID ? level.task.tests : (level.task.variants.find((v) => v.id === vid)?.tests as TestCase[]);

/** 把數字、字串值都收集起來（比較兩版題目是否真的不同） */
function fingerprint(tests: TestCase[]): string {
  return JSON.stringify(tests.map((t) => [t.id, t.args, t.expected]));
}

function numbersIn(x: unknown, out: number[] = []): number[] {
  if (typeof x === 'number') out.push(x);
  else if (Array.isArray(x)) for (const v of x) numbersIn(v, out);
  else if (typeof x === 'object' && x !== null) for (const v of Object.values(x)) numbersIn(v, out);
  return out;
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
  }
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => Object.hasOwn(b, k) && deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

describe('變體：佔位符替換（contracts 純函式）', () => {
  it('applyParams 替換 {{key}}、允許空白、未定義的 key 原樣保留', () => {
    expect(applyParams('攻擊力 {{atk}} 與 {{ hp }}', { atk: 4, hp: '十' })).toBe('攻擊力 4 與 十');
    expect(applyParams('{{missing}}', { atk: 4 })).toBe('{{missing}}');
    expect(findPlaceholders('{{a}} {{ b }} {c}')).toEqual(['a', 'b']);
  });

  it('resolveLevelVariant：未知變體丟錯；v0 與 vN 的 params、tests 各自生效；sampleBug 不動', () => {
    const lv = levels.find((l) => l.id === 'js-s1-u01') as Level;
    expect(() => resolveLevelVariant(lv, 'v999')).toThrow(/Unknown variant/);
    const v0 = resolveLevelVariant(lv, 'v0');
    expect(v0.params).toEqual(lv.params);
    expect(v0.task.tests.map((t) => t.id)).toEqual(lv.task.tests.map((t) => t.id));
    expect(v0.sampleBug).toEqual(lv.sampleBug);
  });
});

describe.each(levels.map((l) => [l.id, l] as const))('%s 題目變體', (levelId, level) => {
  const vids = variantIdsOf(level);

  describe('結構', () => {
    it(`至少 ${MIN_VARIANTS} 個變體（v1…vN）、id 依序且唯一，v0 保留給 task.tests`, () => {
      expect(level.task.variants.length).toBeGreaterThanOrEqual(MIN_VARIANTS);
      expect(level.task.variants.map((v) => v.id)).toEqual(level.task.variants.map((_v, i) => `v${i + 1}`));
    });

    it('params：值是數字或單行字串；所有版本的 key 集合一致', () => {
      const keys = Object.keys(level.params).sort();
      for (const vid of vids) {
        const p = paramsOf(level, vid);
        expect(Object.keys(p).sort(), vid).toEqual(keys);
        for (const [k, v] of Object.entries(p)) {
          expect(['number', 'string'], `${vid}.${k}`).toContain(typeof v);
          if (typeof v === 'string') expect(v, `${vid}.${k} 不得含換行`).not.toMatch(/[\r\n]/);
          if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true);
        }
      }
    });

    it('變體測資：與 task.tests 相同的 id 集合與 tier 分布；不含答案欄位', () => {
      for (const v of level.task.variants) {
        expect(Object.keys(v).sort(), v.id).toEqual(['id', 'params', 'tests']);
        expect(ids(v.tests), v.id).toEqual(ids(level.task.tests));
        expect(tiers(v.tests), v.id).toEqual(tiers(level.task.tests));
        for (const t of v.tests) {
          expect(Object.keys(t).sort(), `${v.id}/${t.id}`).toEqual(['args', 'expected', 'id', 'label', 'tier']);
        }
      }
    });

    it('內容規則：每個版本的題目都和其他版本不同；數字是整數', () => {
      const prints = vids.map((vid) => fingerprint(testsOf(level, vid)));
      expect(new Set(prints).size, '兩個版本的測資參數與期望值完全相同').toBe(prints.length);
      for (const vid of vids) {
        for (const n of numbersIn(testsOf(level, vid).map((t) => [t.args, t.expected]))) expect(Number.isInteger(n), `${vid} 有非整數 ${n}`).toBe(true);
      }
    });

    it('同一個版本內，任兩題測資的 args 不得完全相同（U1 零參數常數關除外）', () => {
      if (level.unit === 1) return;
      for (const vid of vids) {
        const ts = testsOf(level, vid);
        for (let i = 0; i < ts.length; i++) {
          for (let j = i + 1; j < ts.length; j++) {
            expect(deepEqual(ts[i]!.args, ts[j]!.args), `${vid} 的 ${ts[i]!.id} 與 ${ts[j]!.id} args 相同`).toBe(false);
          }
        }
      }
    });

    it('params 非空；每個 vN 的 params 與 v0 不同、各版之間也不同', () => {
      expect(Object.keys(level.params).length, 'v0 的 params 不得為空（起始碼註解與 label 要用）').toBeGreaterThan(0);
      const prints = vids.map((vid) => JSON.stringify(paramsOf(level, vid)));
      expect(new Set(prints).size, '有兩個版本的 params 完全相同').toBe(prints.length);
      for (const v of level.task.variants) expect(Object.keys(v.params).length, `${v.id} 的 params 不得為空`).toBeGreaterThan(0);
    });

    it('學生看得到的文字：每個 params 的 key 都至少被某個版本的起始碼、提示或 label 用到（沒有白放的參數）', () => {
      const texts = [level.starterCode, level.hints.concept, level.hints.pseudo, level.hints.fillIn, level.skeleton.code, level.solution, ...level.task.tests.map((t) => t.label), ...level.task.variants.flatMap((v) => v.tests.map((t) => t.label))].join('\n');
      const used = new Set(findPlaceholders(texts));
      const naive = NAIVE_ANSWERS[levelId];
      if (naive) for (const x of naive.replace) for (const k of findPlaceholders(x)) used.add(k);
      for (const k of Object.keys(level.params)) expect(used.has(k), `params.${k} 沒有任何地方使用`).toBe(true);
    });

    it('佔位符：使用的 key 都在該版本的 params 內；替換後不殘留 {{', () => {
      for (const vid of vids) {
        const p = paramsOf(level, vid);
        const raw = [level.starterCode, level.hints.concept, level.hints.pseudo, level.hints.fillIn, level.skeleton.code, level.solution, ...testsOf(level, vid).map((t) => t.label)];
        for (const text of raw) for (const key of findPlaceholders(text)) expect(Object.hasOwn(p, key), `${vid} 缺少佔位符 key「${key}」`).toBe(true);
        const resolved = resolveLevelVariant(level, vid);
        expect(JSON.stringify([resolved.starterCode, resolved.hints, resolved.skeleton, resolved.task.tests, resolved.solution])).not.toMatch(/\{\{/);
      }
    });

    it('teacherNotes 不做佔位符替換，不得含 {{', () => {
      for (const n of level.teacherNotes) expect(n, n).not.toMatch(/\{\{/);
    });

    it('sampleBug.code 不含佔位符；U2 起 solution 不含佔位符', () => {
      expect(level.sampleBug.code).not.toMatch(/\{\{/);
      if (level.unit >= 2) expect(level.solution).not.toMatch(/\{\{/);
    });

    it('骨架：替換後 blankLine 那一行仍是空格行、空格只有一個', () => {
      for (const vid of vids) {
        const sk = resolveLevelVariant(level, vid).skeleton;
        expect(sk.code.split(BLANK).length - 1, vid).toBe(1);
        expect(sk.code.split('\n')[sk.blankLine - 1], vid).toContain(BLANK);
      }
    });
  });

  describe('行為（正式引擎）', () => {
    it('標準解跑每個版本：全部測資通過（expected 與 solution 一致）、AP 4、報表帶 variantId', () => {
      for (const vid of vids) {
        const v = resolveLevelVariant(level, vid);
        const r = runTestsSync({ level, code: v.solution, usedSkeleton: false, variantId: vid });
        expect(r.results.filter((x) => !x.passed), `${vid} ${JSON.stringify(r.results)}`).toEqual([]);
        expect(r.actionPoints, vid).toBe(4);
        expect(r.variantId).toBe(vid);
      }
    });

    it('骨架填入正解：每個版本 basic 全過、AP 1', () => {
      for (const vid of vids) {
        const v = resolveLevelVariant(level, vid);
        const filled = v.skeleton.code.replace(BLANK, blankAnswer(levelId, v.params));
        const r = runTestsSync({ level, code: filled, usedSkeleton: true, variantId: vid });
        expect(r.basicPassed, vid).toBe(r.basicTotal);
        expect(r.actionPoints, vid).toBe(1);
      }
    });

    it('sampleBug：每個版本至少一題 basic 不過', () => {
      for (const vid of vids) {
        const r = runTestsSync({ level, code: level.sampleBug.code, usedSkeleton: false, variantId: vid });
        expect(r.basicPassed, `${vid} ${JSON.stringify(r.results)}`).toBeLessThan(r.basicTotal);
      }
    });

    it('起始碼（什麼都沒改）：每個版本 basic 一題都不過、AP 0', () => {
      for (const vid of vids) {
        const v = resolveLevelVariant(level, vid);
        const r = runTestsSync({ level, code: v.starterCode, usedSkeleton: false, variantId: vid });
        expect(r.basicPassed, `${vid} ${JSON.stringify(r.results)}`).toBe(0);
        expect(r.actionPoints, vid).toBe(0);
      }
    });

    const naive = NAIVE_ANSWERS[levelId];
    if (naive) {
      it('天真解：每個版本都 basic 全過、卡在挑戰題', () => {
        for (const vid of vids) {
          const v = resolveLevelVariant(level, vid);
          const r = runTestsSync({ level, code: applyNaive(v.solution, naive, v.params), usedSkeleton: false, variantId: vid });
          expect(r.basicPassed, `${vid} ${JSON.stringify(r.results)}`).toBe(r.basicTotal);
          expect(r.results.filter((x) => !x.passed).map((x) => x.id).sort(), vid).toEqual([...naive.failsHard].sort());
        }
      });
    }

    it('引擎找不到的 variantId 會丟錯，而不是默默跑 v0', () => {
      expect(() => runTestsSync({ level, code: level.starterCode, usedSkeleton: false, variantId: 'v999' })).toThrow(/Unknown variant/);
    });
  });
});

function findAnswerIndex(t: TestCase): number {
  const list = t.args[1];
  if (!Array.isArray(list)) throw new Error(`${t.id} args[1] 不是陣列`);
  const exp = t.expected;
  if (typeof exp === 'object' && exp !== null && 'id' in exp) {
    const targetId = (exp as { id: string }).id;
    return list.findIndex((item) => typeof item === 'object' && item !== null && (item as { id?: unknown }).id === targetId);
  }
  if (typeof exp === 'string') {
    return list.findIndex((item) => typeof item === 'object' && item !== null && (item as { id?: unknown }).id === exp);
  }
  if (typeof exp === 'number') {
    const me = t.args[0] as { y?: unknown } | undefined;
    return list.findIndex(
      (item) => typeof item === 'object' && item !== null && (item as { y?: unknown }).y === me?.y && (item as { x?: unknown }).x === exp,
    );
  }
  throw new Error(`${t.id} 不支援的預期值型別：${typeof exp}`);
}

describe('答案位置類關卡（ANSWER_POSITION_LEVELS）：各版正解與陣列索引組合皆兩兩互異', () => {
  it.each(ANSWER_POSITION_LEVELS)('%s：所有版本（v0..vN）basic 的預期答案組合與陣列索引組合互不重複', (levelId) => {
    const level = levels.find((l) => l.id === levelId);
    expect(level, `找不到關卡 ${levelId}`).toBeDefined();
    if (!level) return;

    const vids = variantIdsOf(level);
    const basicOf = (vid: string) => testsOf(level, vid).filter((t) => t.tier === 'basic');

    const expectedTuples = vids.map((vid) =>
      JSON.stringify(
        basicOf(vid).map((t) =>
          typeof t.expected === 'object' && t.expected !== null && 'id' in t.expected
            ? (t.expected as { id: string }).id
            : t.expected,
        ),
      ),
    );
    expect(new Set(expectedTuples).size, `${levelId} 有兩個版本的 basic 預期答案組合完全相同`).toBe(vids.length);

    const indexTuples = vids.map((vid) =>
      JSON.stringify(
        basicOf(vid).map((t) => {
          const idx = findAnswerIndex(t);
          expect(idx, `${levelId}/${vid}/${t.id} 找不到正解在 args[1] 中的位置`).toBeGreaterThanOrEqual(0);
          return idx;
        }),
      ),
    );
    expect(new Set(indexTuples).size, `${levelId} 有兩個版本的 basic 正解陣列索引組合完全相同`).toBe(vids.length);
  });
});
