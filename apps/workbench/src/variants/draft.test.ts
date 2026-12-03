import type { PublicLevel } from '@pt/contracts';
import { describe, expect, it } from 'vitest';
import { MemoryKv } from '../util/kv';
import { knownStarters, legacyStateKeyOf, loadDraft, stateKeyOf } from './draft';

const level = {
  id: 'js-s1-u01',
  params: { atk: 4 },
  starterCode: '// 回傳 {{atk}}\nfunction f() {\n  return 0;\n}\n',
  hints: { concept: '', pseudo: '', fillIn: '' },
  skeleton: { code: '', blankLine: 1, actionPoints: 1 },
  task: { functionName: 'f', tests: [], variants: [{ id: 'v1', params: { atk: 6 }, tests: [] }] },
} as unknown as PublicLevel;
const starterV1 = '// 回傳 6\nfunction f() {\n  return 0;\n}\n';
const starterV0 = '// 回傳 4\nfunction f() {\n  return 0;\n}\n';

const put = (kv: MemoryKv, key: string, v: object) => kv.set(key, JSON.stringify(v));
const load = (kv: MemoryKv, variantId: string, starterCode: string) => loadDraft<{ code: string; lastGood: string; starter?: string }>(kv, { level, variantId, starterCode });

describe('草稿 key 帶入 variantId', () => {
  it('不同版本各存各的 key', () => {
    expect(stateKeyOf('js-s1-u01', 'v0')).toBe('pt.state.v2.js-s1-u01.v0');
    expect(stateKeyOf('js-s1-u01', 'v3')).not.toBe(stateKeyOf('js-s1-u01', 'v0'));
  });

  it('老師切到另一版看不到這一版的草稿（不會互相蓋掉）', () => {
    const kv = new MemoryKv();
    put(kv, stateKeyOf(level.id, 'v0'), { code: 'return 4;', lastGood: 'return 4;', starter: starterV0 });
    expect(load(kv, 'v1', starterV1)).toEqual({});
    expect(load(kv, 'v0', starterV0).code).toBe('return 4;');
  });
});

describe('沒動過的草稿遇到新的起始碼', () => {
  it('程式碼還等於存檔當時的起始碼、起始碼變了 → 換成新起始碼（舊數字不殘留）', () => {
    const kv = new MemoryKv();
    put(kv, stateKeyOf(level.id, 'v1'), { code: starterV0, lastGood: starterV0, starter: starterV0 });
    const d = load(kv, 'v1', starterV1);
    expect(d.code).toBe(starterV1);
    expect(d.lastGood).toBe(starterV1);
  });

  it('學生改過的程式一律保留，即使起始碼變了', () => {
    const kv = new MemoryKv();
    put(kv, stateKeyOf(level.id, 'v1'), { code: 'return 5;', lastGood: 'return 5;', starter: starterV0 });
    expect(load(kv, 'v1', starterV1).code).toBe('return 5;');
  });

  it('起始碼沒變就原樣載入', () => {
    const kv = new MemoryKv();
    put(kv, stateKeyOf(level.id, 'v1'), { code: starterV1, lastGood: starterV1, starter: starterV1 });
    expect(load(kv, 'v1', starterV1).code).toBe(starterV1);
  });
});

describe('舊版草稿（pt.state.v1.<levelId>，沒有變體）的相容', () => {
  it('knownStarters 含原始檔與每個版本替換後的起始碼', () => {
    const s = knownStarters(level);
    expect(s).toEqual(expect.arrayContaining([level.starterCode, starterV0, starterV1]));
  });

  it('舊草稿沒動過（等於某個版本的起始碼）→ 換成這個版本的新起始碼，搬到新 key，舊 key 刪除', () => {
    const kv = new MemoryKv();
    put(kv, legacyStateKeyOf(level.id), { code: starterV0, lastGood: starterV0, pasteEvents: 2, completed: true });
    const d = load(kv, 'v1', starterV1) as Record<string, unknown>;
    expect(d.code).toBe(starterV1);
    expect(d.pasteEvents).toBe(2); // 其他進度（貼上次數、是否通關）照舊
    expect(d.completed).toBe(true);
    expect(kv.get(legacyStateKeyOf(level.id))).toBeNull();
    expect(JSON.parse(kv.get(stateKeyOf(level.id, 'v1')) as string).code).toBe(starterV1);
  });

  it('舊草稿學生改過 → 保留程式碼，搬到新 key；只會被第一個載入的版本認領', () => {
    const kv = new MemoryKv();
    put(kv, legacyStateKeyOf(level.id), { code: 'function f() { return 7; }', lastGood: 'function f() { return 7; }' });
    expect(load(kv, 'v1', starterV1).code).toBe('function f() { return 7; }');
    expect(kv.get(legacyStateKeyOf(level.id))).toBeNull();
    expect(load(kv, 'v0', starterV0)).toEqual({}); // 另一版（例如老師切版）不會也拿到
  });

  it('新 key 已有資料時不讀舊 key', () => {
    const kv = new MemoryKv();
    put(kv, stateKeyOf(level.id, 'v1'), { code: 'new', lastGood: 'new', starter: starterV1 });
    put(kv, legacyStateKeyOf(level.id), { code: 'old', lastGood: 'old' });
    expect(load(kv, 'v1', starterV1).code).toBe('new');
    expect(kv.get(legacyStateKeyOf(level.id))).not.toBeNull();
  });

  it('壞掉的 JSON 當成沒有存檔', () => {
    const kv = new MemoryKv();
    kv.set(stateKeyOf(level.id, 'v1'), '{not json');
    expect(load(kv, 'v1', starterV1)).toEqual({});
  });
});
