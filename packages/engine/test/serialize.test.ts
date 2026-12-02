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

  it('JSON 放不下的值用 { $special } 標記物件（契約 v1.3），和真正的字串區分得開', () => {
    expect(toVarValue(undefined)).toEqual({ $special: 'undefined' });
    expect(toVarValue(NaN)).toEqual({ $special: 'NaN' });
    expect(toVarValue(Infinity)).toEqual({ $special: 'Infinity' });
    expect(toVarValue(-Infinity)).toEqual({ $special: '-Infinity' });
    expect(toVarValue(() => 1)).toEqual({ $special: 'function' });
    expect(toVarValue('undefined')).toBe('undefined'); // 真的字串不受影響
    expect(toVarValue(-0)).toBe(0);
  });

  it('bigint、symbol 沒有對應標記，轉成字串', () => {
    expect(toVarValue(10n)).toBe('10n');
    expect(toVarValue(Symbol('x'))).toBe('Symbol(x)');
  });

  it('巢狀的特殊值也用標記，且可 JSON 往返而不失真', () => {
    const v = toVarValue({ a: [undefined, NaN, () => 1], b: -Infinity });
    expect(v).toEqual({ a: [{ $special: 'undefined' }, { $special: 'NaN' }, { $special: 'function' }], b: { $special: '-Infinity' } });
    expect(JSON.parse(JSON.stringify(v))).toEqual(v);
  });

  it('陣列最多 20 項，超過附上 { $special: "truncated" }', () => {
    expect(toVarValue(Array.from({ length: 20 }, (_, i) => i))).toHaveLength(20);
    const v = toVarValue(Array.from({ length: 25 }, (_, i) => i)) as unknown[];
    expect(v).toHaveLength(21);
    expect(v[19]).toBe(19);
    expect(v[20]).toEqual({ $special: 'truncated' });
  });

  it('物件／陣列最多 3 層，更深的以 truncated 標記取代', () => {
    const T = { $special: 'truncated' };
    expect(toVarValue({ a: { b: { c: 1 } } })).toEqual({ a: { b: { c: 1 } } });
    expect(toVarValue({ a: { b: { c: { d: 1 } } } })).toEqual({ a: { b: { c: T } } });
    expect(toVarValue([[[[1]]]])).toEqual([[[T]]]);
  });

  it('循環參考不會無限遞迴', () => {
    const a: Record<string, unknown> = {};
    a.self = a;
    expect(toVarValue(a)).toEqual({ self: { self: { self: { $special: 'truncated' } } } });
  });

  it('物件最多 20 個鍵（超過多一個 "…" 鍵，值為 truncated）；過長字串截斷；結果可 JSON 序列化', () => {
    const o = Object.fromEntries(Array.from({ length: 25 }, (_, i) => [`k${i}`, i]));
    const v = toVarValue(o) as Record<string, unknown>;
    expect(Object.keys(v)).toHaveLength(21);
    expect(v['…']).toEqual({ $special: 'truncated' });
    expect((toVarValue('x'.repeat(500)) as string).length).toBe(201);
    expect(() => JSON.stringify(toVarValue({ a: [undefined, NaN, () => 1] }))).not.toThrow();
  });

  it('學生物件的 "$special" 鍵改名為 "$special_"（不會被誤認成標記物件）', () => {
    const v = toVarValue({ $special: 'undefined', other: 1 }) as Record<string, unknown>;
    expect(v).toEqual({ $special_: 'undefined', other: 1 });
    expect('$special' in v).toBe(false);
    // 改名規則是單射：原本就有 "$special_" 的物件不會互相覆蓋
    expect(toVarValue({ $special: 1, $special_: 2 })).toEqual({ $special_: 1, $special__: 2 });
    // 巢狀也一樣
    expect(toVarValue([{ $special: 1 }])).toEqual([{ $special_: 1 }]);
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
  it('巢狀特殊值顯示原名，不顯示標記物件', () => {
    expect(formatValue([undefined, NaN, Infinity, () => 1])).toBe('[undefined,NaN,Infinity,函式]');
    expect(formatValue({ a: undefined })).toBe('{"a":undefined}');
    expect(formatValue(NaN)).toBe('NaN');
    expect(formatValue({ $special: 'NaN' })).toBe('{"$special_":"NaN"}'); // 學生物件不會被誤顯示成特殊值
  });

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
