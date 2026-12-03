import { describe, expect, it } from 'vitest';
import { resolveLevelVariant, variantIdsOf, type Level, type ToolboxEntry } from '@pt/contracts';
import { rawLevelFiles, toolbox } from './load';
import { GENERIC_PROPS } from './fixtures';
import { extractSemanticKeys } from './semantic-keys';

/**
 * 兵書（content/toolbox.json）測試：
 *  1. 字典本身的格式（id 唯一、example 短、不含 {{key}}、不是解答）；
 *  2. 每關 toolbox 引用（id 存在、new／review 規則、跨關一致）；
 *  3. 覆蓋：用 acorn AST 抽出標準解與起始碼的語意鍵，必須都被本關 new ∪ review 條目的 covers 涵蓋。
 */

const CJK = /[一-鿿]/;
const KINDS = ['function', 'property', 'syntax', 'operator', 'value'];
const KEY_RE = /^(syntax|op|fn|method|prop|value):\S+$/;
const MAX_EXAMPLE_LENGTH = 80;
/** example 的行如果和某關標準解的行相同（且不是該關起始碼等公開欄位本來就有的行），就是洩漏解答 */
const MIN_ANSWER_LINE = 8;
/** 純結構行（只有括號、標點的行，以及 `} else {`）不含解答資訊，不拿來比對；`} else if (條件) {` 的條件是解答邏輯，仍要比對 */
const STRUCTURE_LINE = /^(?:[{}()[\];,\s]*|\}?\s*else\s*\{)$/;

/**
 * 階段二暫時：U5–U7、U12 由另一分支（Hydrogen）提供，本分支沒有這幾關。
 * 為了讓本分支的跨關檢查（review 必須在更早單元 new 教過）能過，先把那幾關依「new 歸屬表」
 * （docs/levels-u05-u14-spec.md）會教的兵書條目當作已教過。合併時由 Opus 移除這個常數與下方的使用處。
 */
const PHASE2_TEMP_TAUGHT_BY_OTHER_BRANCH: Record<number, string[]> = {
  5: ['syntax-else-if', 'op-mul', 'op-gte'],
  6: ['syntax-for', 'op-add-assign', 'op-increment', 'op-lt', 'op-sub'],
  7: ['syntax-while', 'op-gt', 'op-sub-assign', 'op-and'],
  12: ['value-null', 'op-or'],
};

const byId = new Map<string, ToolboxEntry>(toolbox.entries.map((e) => [e.id, e]));
const levels = rawLevelFiles.map((f) => f.level);

function linesOf(text: string): string[] {
  return text.split(/\r?\n/).map((l) => l.trim());
}

/** 一關公開欄位（不含 solution、teacherNotes）出現過的所有行 */
function publicLines(level: Level): Set<string> {
  const out = new Set<string>();
  const walk = (x: unknown, top: boolean): void => {
    if (typeof x === 'string') for (const l of linesOf(x)) out.add(l);
    else if (Array.isArray(x)) for (const v of x) walk(v, false);
    else if (typeof x === 'object' && x !== null) {
      for (const [k, v] of Object.entries(x)) {
        if (top && (k === 'solution' || k === 'teacherNotes')) continue;
        walk(v, false);
      }
    }
  };
  walk(level, true);
  return out;
}

describe('兵書字典 content/toolbox.json', () => {
  it('schemaVersion 1、至少有核心條目', () => {
    expect(toolbox.schemaVersion).toBe(1);
    expect(toolbox.entries.length).toBeGreaterThanOrEqual(60);
  });

  it('語意鍵只由一個條目負責（不會有兩個條目搶同一個鍵）', () => {
    const owner = new Map<string, string>();
    for (const e of toolbox.entries) {
      for (const k of e.covers) {
        expect(owner.has(k), `${k} 同時被 ${owner.get(k)} 與 ${e.id} 涵蓋`).toBe(false);
        owner.set(k, e.id);
      }
    }
  });

  it('id 唯一、格式正確', () => {
    const ids = toolbox.entries.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id, id).toMatch(/^[a-z][A-Za-z0-9]*(-[A-Za-z0-9]+)+$/);
  });

  describe.each(toolbox.entries.map((e) => [e.id, e] as const))('%s', (_id, e) => {
    it('欄位完整：name、desc 是中文、kind 合法', () => {
      expect(e.name.trim().length).toBeGreaterThan(0);
      expect(KINDS).toContain(e.kind);
      expect(e.desc.trim().length).toBeGreaterThan(0);
      expect(CJK.test(e.desc), e.desc).toBe(true);
      if (e.result !== undefined) expect(e.result.trim().length).toBeGreaterThan(0);
    });

    it(`example 非空、< ${MAX_EXAMPLE_LENGTH} 字元、不含 {{key}} 佔位符`, () => {
      expect(e.example.trim().length).toBeGreaterThan(0);
      expect(e.example.length).toBeLessThan(MAX_EXAMPLE_LENGTH);
      for (const text of [e.name, e.desc, e.example, e.result ?? '']) expect(text).not.toMatch(/\{\{/);
    });

    it('covers 是語意鍵（syntax:/op:/fn:/method:/prop:/value:）', () => {
      expect(Array.isArray(e.covers)).toBe(true);
      for (const k of e.covers) expect(k, k).toMatch(KEY_RE);
    });

    it('example 不是任何關卡的答案（沒有一行與任何版本的標準解相同）', () => {
      for (const level of levels) {
        const pub = publicLines(level);
        for (const vid of variantIdsOf(level)) {
          const sol = new Set(linesOf(resolveLevelVariant(level, vid).solution).filter((l) => l.length >= MIN_ANSWER_LINE && !STRUCTURE_LINE.test(l) && !pub.has(l)));
          for (const l of linesOf(e.example)) {
            expect(sol.has(l), `${level.id}/${vid} 的標準解行「${l}」出現在兵書 ${e.id} 的 example`).toBe(false);
          }
        }
      }
    });
  });
});

describe('各關的兵書引用', () => {
  describe.each(levels.map((l) => [l.id, l] as const))('%s', (_id, level) => {
    it('toolbox 有 new 與 review 陣列、id 都存在於字典', () => {
      expect(Array.isArray(level.toolbox.new)).toBe(true);
      expect(Array.isArray(level.toolbox.review)).toBe(true);
      for (const id of [...level.toolbox.new, ...level.toolbox.review]) expect(byId.has(id), `未知的兵書條目 ${id}`).toBe(true);
    });

    it('本關 new 與 review 沒有重複、也不互相重疊', () => {
      const all = [...level.toolbox.new, ...level.toolbox.review];
      expect(new Set(all).size).toBe(all.length);
    });

    it('語意鍵覆蓋：標準解與起始碼（每個版本）用到的語法都有兵書條目', () => {
      const covered = new Set<string>();
      for (const id of [...level.toolbox.new, ...level.toolbox.review]) for (const k of byId.get(id)?.covers ?? []) covered.add(k);
      for (const vid of variantIdsOf(level)) {
        const v = resolveLevelVariant(level, vid);
        for (const [what, code] of [['solution', v.solution], ['starterCode', v.starterCode]] as const) {
          for (const key of extractSemanticKeys(code, { functionName: level.task.functionName })) {
            // 任務專屬的測資欄位（例如 unit.medicine）不要求兵書涵蓋；只檢查通用屬性
            if (key.startsWith('prop:') && !GENERIC_PROPS.has(key.slice(5))) continue;
            expect(covered.has(key), `${level.id}/${vid} 的 ${what} 用到 ${key}，但本關兵書（new＋review）沒有涵蓋它`).toBe(true);
          }
        }
      }
    });
  });

  it('跨關：review 的條目必須在更早單元的 new 教過；同一條目不會在兩關重複 new', () => {
    const sameTerm = (a: Level, b: Level) => a.course === b.course && a.semester === b.semester;
    for (const level of levels) {
      const earlier = levels.filter((o) => sameTerm(o, level) && o.unit < level.unit);
      const taught = new Set(earlier.flatMap((o) => o.toolbox.new));
      // 階段二暫時：U5–U7、U12 由另一分支提供（見檔案開頭的 PHASE2_TEMP_TAUGHT_BY_OTHER_BRANCH）
      for (const [unit, ids] of Object.entries(PHASE2_TEMP_TAUGHT_BY_OTHER_BRANCH)) {
        if (Number(unit) < level.unit) for (const id of ids) taught.add(id);
      }
      for (const id of level.toolbox.review) expect(taught.has(id), `${level.id} 複習 ${id}，但更早的單元沒有教過`).toBe(true);
    }
    for (const level of levels) {
      for (const other of levels) {
        if (other === level || !sameTerm(other, level)) continue;
        for (const id of level.toolbox.new) expect(other.toolbox.new.includes(id), `${id} 同時在 ${level.id} 與 ${other.id} 的 new`).toBe(false);
      }
    }
  });
});
