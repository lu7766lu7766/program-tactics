import type { VarValue } from '@pt/contracts';
import { describe, expect, it } from 'vitest';
import { formatVarValue } from './replay-model';
import { formatVarText, isSpecialValue, varTokens } from './var-view';

const U: VarValue = { $special: 'undefined' };

describe('SpecialValue 顯示', () => {
  it('{ $special: "undefined" } 是特殊值（灰色斜體）；字串 "undefined" 有引號、不是特殊值', () => {
    const special = varTokens(U);
    expect(special).toHaveLength(1);
    expect(special[0]).toMatchObject({ text: 'undefined', special: true });

    const str = varTokens('undefined');
    expect(str).toEqual([{ text: '"undefined"' }]);
    expect(str[0]?.special).toBeUndefined();
  });

  it('NaN、Infinity、-Infinity 是特殊值；真正的數字不是', () => {
    for (const kind of ['NaN', 'Infinity', '-Infinity'] as const) {
      expect(varTokens({ $special: kind })).toMatchObject([{ text: kind, special: true }]);
    }
    expect(varTokens(0)).toEqual([{ text: '0' }]);
  });

  it('函式顯示「函式」、truncated 顯示「…」，都是特殊值', () => {
    expect(varTokens({ $special: 'function' })).toMatchObject([{ text: '函式', special: true }]);
    expect(varTokens({ $special: 'truncated' })).toMatchObject([{ text: '…', special: true }]);
  });

  it('物件的 "…" 鍵（超過 20 個鍵）顯示成「…（還有更多）」', () => {
    const v: VarValue = { a: 1, '…': { $special: 'truncated' } };
    expect(formatVarText(v)).toBe('{a: 1, …（還有更多）}');
    const more = varTokens(v).find((t) => t.text === '…（還有更多）');
    expect(more?.special).toBe(true);
  });

  it('巢狀：陣列裡的 undefined 與超過 20 項的 truncated 各自標出來', () => {
    const v: VarValue = [1, U, 'x', { $special: 'truncated' }];
    expect(formatVarText(v)).toBe('[1, undefined, "x", …]');
    expect(varTokens(v).filter((t) => t.special).map((t) => t.text)).toEqual(['undefined', '…']);
  });

  it('物件裡的 undefined 屬性也是特殊值', () => {
    const v: VarValue = { hp: 3, target: U };
    expect(formatVarText(v)).toBe('{hp: 3, target: undefined}');
    expect(varTokens(v).filter((t) => t.special)).toHaveLength(1);
  });

  it('引擎改名過的 $special_ 鍵是學生的資料，不是標記', () => {
    expect(isSpecialValue({ $special_: 1 })).toBe(false);
    expect(isSpecialValue({ $special: 'unknown-kind' })).toBe(false);
    expect(isSpecialValue({ $special: 'undefined', extra: 1 })).toBe(false);
    expect(isSpecialValue(U)).toBe(true);
  });

  it('formatVarValue（純文字）跟著一起支援特殊值', () => {
    expect(formatVarValue(U)).toBe('undefined');
    expect(formatVarValue('undefined')).toBe('"undefined"');
    expect(formatVarValue({ $special: 'NaN' })).toBe('NaN');
    expect(formatVarValue(undefined)).toBe('');
  });
});
