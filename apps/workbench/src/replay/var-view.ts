/**
 * 變數值的顯示（契約 v1.3 的 SpecialValue）。
 *
 * 分成兩層：`varTokens()` 是純函式（好測試），把值拆成「文字片段＋是否是特殊值」；
 * `renderVarValue()` 再把片段變成 DOM。特殊值（undefined、NaN、Infinity、函式、…）用灰色斜體，
 * 和字串 "undefined"（有引號、一般字體）一眼就分得出來。
 */

import type { SpecialValue, VarValue } from '@pt/contracts';
import { h } from '../ui/dom';

export interface VarToken {
  text: string;
  /** true → 灰色斜體（特殊值） */
  special?: boolean;
  /** 滑過去的說明（只有特殊值有） */
  hint?: string;
}

const SPECIAL_KINDS: ReadonlySet<string> = new Set(['undefined', 'NaN', 'Infinity', '-Infinity', 'function', 'truncated']);

export function isSpecialValue(v: unknown): v is SpecialValue {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const keys = Object.keys(v);
  return keys.length === 1 && keys[0] === '$special' && SPECIAL_KINDS.has(String((v as { $special: unknown }).$special));
}

const SPECIAL_LABEL: Record<SpecialValue['$special'], string> = {
  undefined: 'undefined',
  NaN: 'NaN',
  Infinity: 'Infinity',
  '-Infinity': '-Infinity',
  function: '函式',
  truncated: '…',
};

const SPECIAL_HINT: Record<SpecialValue['$special'], string> = {
  undefined: 'undefined＝沒有值（常見原因：函式忘了 return）。這不是字串 "undefined"。',
  NaN: 'NaN＝不是一個合法的數字（例如拿文字或 undefined 去做運算）。',
  Infinity: 'Infinity＝無限大（例如除以 0）。',
  '-Infinity': '-Infinity＝負的無限大。',
  function: '這是一個函式（不是數字或文字）。',
  truncated: '資料太多，後面的部分省略了。',
};

/** 特殊值的純文字（給 title、日誌等沒有樣式的地方用） */
export function specialLabel(s: SpecialValue): string {
  return SPECIAL_LABEL[s.$special];
}

/** 物件超過 20 個鍵時，引擎多放的鍵 */
const MORE_KEY = '…';
const MORE_TEXT = '…（還有更多）';

const KEY_RE = /^[A-Za-z_$][\w$]*$/;

function special(kind: SpecialValue['$special'], text = SPECIAL_LABEL[kind]): VarToken {
  return { text, special: true, hint: SPECIAL_HINT[kind] };
}

function push(out: VarToken[], t: VarToken | string): void {
  out.push(typeof t === 'string' ? { text: t } : t);
}

function walk(v: VarValue, out: VarToken[]): void {
  if (v === null) return push(out, 'null');
  if (typeof v === 'string') return push(out, JSON.stringify(v));
  if (typeof v === 'number' || typeof v === 'boolean') return push(out, String(v));
  if (isSpecialValue(v)) return push(out, special(v.$special));
  if (Array.isArray(v)) {
    push(out, '[');
    v.forEach((item, i) => {
      if (i > 0) push(out, ', ');
      walk(item, out);
    });
    return push(out, ']');
  }
  const entries = Object.entries(v);
  if (entries.length === 0) return push(out, '{}');
  push(out, '{');
  entries.forEach(([k, val], i) => {
    if (i > 0) push(out, ', ');
    if (k === MORE_KEY && isSpecialValue(val) && val.$special === 'truncated') {
      push(out, special('truncated', MORE_TEXT));
      return;
    }
    push(out, `${KEY_RE.test(k) ? k : JSON.stringify(k)}: `);
    walk(val, out);
  });
  push(out, '}');
}

export function varTokens(v: VarValue): VarToken[] {
  const out: VarToken[] = [];
  walk(v, out);
  return out;
}

/** 純文字版（沒有樣式；特殊值照原名，函式顯示「函式」） */
export function formatVarText(v: VarValue | undefined): string {
  if (v === undefined) return '';
  return varTokens(v)
    .map((t) => t.text)
    .join('');
}

/** DOM 版：特殊值是 `<span class="val-special">`，其餘是純文字。 */
export function renderVarValue(v: VarValue | undefined): HTMLElement {
  const box = h('span', { class: 'val' });
  if (v === undefined) return box;
  for (const t of varTokens(v)) {
    box.appendChild(
      t.special ? h('span', { class: 'val-special', text: t.text, ...(t.hint ? { title: t.hint } : {}) }) : document.createTextNode(t.text),
    );
  }
  return box;
}
