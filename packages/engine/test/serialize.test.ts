import { describe, expect, it } from 'vitest';
import { deepEqual, formatValue, toVarValue } from '../src/serialize';
import { mulberry32 } from '../src';

describe('toVarValue（trace.ts 的 VarValue 規則）', () => {
  it('基本型別原樣保留', () => {
    expect(toVarValue(1)).toBe(1);
    expect(toVarValue('a')).toBe('a');
    expect(toVarValue(true)).toBe(true);
    expect(toVarValue(null)).toBeNull();
  });

  it('JSON 放不下的值轉成字串', () => {
    expect(toVarValue(undefined)).toBe('undefined');
    expect(toVarValue(NaN)).toBe('NaN');
    expect(toVarValue(Infinity)).toBe('Infinity');
    expect(toVarValue(-Infinity)).toBe('-Infinity');
    expect(toVarValue(() => 1)).toBe('[Function]');
    expect(toVarValue(10n)).toBe('10n');
    expect(toVarValue(-0)).toBe(0);
  });

  it('陣列最多 20 項，超過附上 "…"', () => {
    expect(toVarValue(Array.from({ length: 20 }, (_, i) => i))).toHaveLength(20);
    const v = toVarValue(Array.from({ length: 25 }, (_, i) => i)) as unknown[];
    expect(v).toHaveLength(21);
    expect(v[20]).toBe('…');
  });

  it('物件／陣列最多 3 層，更深的以 "…" 取代', () => {
    expect(toVarValue({ a: { b: { c: 1 } } })).toEqual({ a: { b: { c: 1 } } });
    expect(toVarValue({ a: { b: { c: { d: 1 } } } })).toEqual({ a: { b: { c: '…' } } });
    expect(toVarValue([[[[1]]]])).toEqual([[['…']]]);
  });

  it('循環參考不會無限遞迴', () => {
    const a: Record<string, unknown> = {};
    a.self = a;
    expect(toVarValue(a)).toEqual({ self: { self: { self: '…' } } });
  });

  it('物件最多 20 個鍵；過長字串截斷；結果可 JSON 序列化', () => {
    const o = Object.fromEntries(Array.from({ length: 25 }, (_, i) => [`k${i}`, i]));
    expect(Object.keys(toVarValue(o) as object)).toHaveLength(21);
    expect((toVarValue('x'.repeat(500)) as string).length).toBe(201);
    expect(() => JSON.stringify(toVarValue({ a: [undefined, NaN, () => 1] }))).not.toThrow();
  });

  it('不會受 __proto__ 鍵影響', () => {
    const o = JSON.parse('{"__proto__": {"x": 1}}');
    const v = toVarValue(o) as Record<string, unknown>;
    expect(Object.getPrototypeOf(v)).toBe(Object.prototype);
    expect(Object.keys(v)).toEqual(['__proto__']);
  });
});

describe('deepEqual', () => {
  it('原始值、陣列、物件', () => {
    expect(deepEqual(true, true)).toBe(true);
    expect(deepEqual(1, '1')).toBe(false);
    expect(deepEqual(NaN, NaN)).toBe(true);
    expect(deepEqual([1, [2, { a: 3 }]], [1, [2, { a: 3 }]])).toBe(true);
    expect(deepEqual([1, 2], [1, 2, 3])).toBe(false);
    expect(deepEqual({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(true);
    expect(deepEqual({ a: 1 }, { a: 1, b: undefined })).toBe(false);
    expect(deepEqual([], {})).toBe(false);
    expect(deepEqual(null, {})).toBe(false);
    expect(deepEqual(undefined, null)).toBe(false);
  });
});

describe('formatValue', () => {
  it('中文訊息用的顯示格式', () => {
    expect(formatValue(true)).toBe('true');
    expect(formatValue('a')).toBe('"a"');
    expect(formatValue(undefined)).toBe('undefined');
    expect(formatValue([1, 'b'])).toBe('[1,"b"]');
    expect(formatValue(null)).toBe('null');
  });
});

describe('mulberry32', () => {
  it('同 seed 同序列、值在 [0,1)、不同 seed 不同', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const seqA = Array.from({ length: 5 }, a);
    expect(seqA).toEqual(Array.from({ length: 5 }, b));
    expect(seqA.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(Array.from({ length: 5 }, mulberry32(43))).not.toEqual(seqA);
  });
});
