import type { SpecialValue, VarValue } from '@pt/contracts';

/** trace.ts 規定：物件／陣列最多 3 層、陣列最多 20 項，超過以 { $special: 'truncated' } 表示。 */
export const MAX_DEPTH = 3;
export const MAX_ITEMS = 20;
export const MAX_STRING = 200;
const ELLIPSIS = '…';

const special = (kind: SpecialValue['$special']): SpecialValue => ({ $special: kind });

/** 學生物件的鍵名若是 "$special"（或 "$special" 後接底線），補一個底線，避免和標記物件混淆；規則是單射，不會有鍵互相覆蓋。 */
const RESERVED_KEY = /^\$special_*$/;
const safeKey = (k: string): string => (RESERVED_KEY.test(k) ? `${k}_` : k);

/**
 * 轉成可序列化（JSON）的 VarValue（契約 v1.3）。
 * JSON 放不下的值用標記物件 { $special } 表示，前端才分得出「真的字串 "undefined"」和「undefined」：
 * undefined／NaN／Infinity／-Infinity／函式／超過深度或項數的部分（truncated）。
 * bigint 與 symbol 沒有對應的標記，轉成字串（"10n"、"Symbol(x)"）。
 */
export function toVarValue(v: unknown, depth = 0): VarValue {
  if (v === null) return null;
  switch (typeof v) {
    case 'undefined':
      return special('undefined');
    case 'boolean':
      return v;
    case 'number':
      if (Number.isNaN(v)) return special('NaN');
      if (v === Infinity) return special('Infinity');
      if (v === -Infinity) return special('-Infinity');
      return v === 0 ? 0 : v; // -0 → 0
    case 'string':
      return v.length > MAX_STRING ? v.slice(0, MAX_STRING) + ELLIPSIS : v;
    case 'bigint':
      return `${v}n`;
    case 'symbol':
      return String(v);
    case 'function':
      return special('function');
  }
  // object
  if (depth >= MAX_DEPTH) return special('truncated');
  try {
    if (Array.isArray(v)) {
      const out: VarValue[] = [];
      const n = Math.min(v.length, MAX_ITEMS);
      for (let i = 0; i < n; i++) out.push(toVarValue(v[i], depth + 1));
      if (v.length > MAX_ITEMS) out.push(special('truncated'));
      return out;
    }
    const obj = v as Record<string, unknown>;
    const keys = Object.keys(obj);
    const out: { [k: string]: VarValue } = {};
    const n = Math.min(keys.length, MAX_ITEMS);
    for (let i = 0; i < n; i++) {
      const k = keys[i] as string;
      Object.defineProperty(out, safeKey(k), { value: toVarValue(obj[k], depth + 1), enumerable: true, writable: true, configurable: true });
    }
    // 超過 20 個鍵：多一個鍵 "…"，值為 truncated 標記
    if (keys.length > MAX_ITEMS) out[ELLIPSIS] = special('truncated');
    return out;
  } catch {
    return special('truncated');
  }
}

const SPECIAL_LABEL: Record<SpecialValue['$special'], string> = {
  undefined: 'undefined',
  NaN: 'NaN',
  Infinity: 'Infinity',
  '-Infinity': '-Infinity',
  function: '函式',
  truncated: '…',
};

function formatVar(v: VarValue): string {
  if (v === null) return 'null';
  if (typeof v === 'string') return JSON.stringify(v);
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return `[${v.map(formatVar).join(',')}]`;
  const keys = Object.keys(v);
  if (keys.length === 1 && keys[0] === '$special') return SPECIAL_LABEL[(v as SpecialValue).$special];
  return `{${keys.map((k) => `${JSON.stringify(k)}:${formatVar((v as { [k: string]: VarValue })[k] as VarValue)}`).join(',')}}`;
}

/** 給中文訊息用的顯示格式：字串加引號，其餘照 JSON；特殊值顯示原名（函式顯示「函式」）。 */
export function formatValue(v: unknown): string {
  if (typeof v === 'bigint') return String(v);
  try {
    return formatVar(toVarValue(v));
  } catch {
    return String(v);
  }
}

/** 深度相等：給 runTests 比對回傳值與期望值（期望值來自 JSON）。 */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a === 'number' && typeof b === 'number') return Number.isNaN(a) && Number.isNaN(b);
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  const aIsArr = Array.isArray(a);
  if (aIsArr !== Array.isArray(b)) return false;
  if (aIsArr) {
    const x = a as unknown[];
    const y = b as unknown[];
    if (x.length !== y.length) return false;
    for (let i = 0; i < x.length; i++) if (!deepEqual(x[i], y[i])) return false;
    return true;
  }
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  const kx = Object.keys(x);
  const ky = Object.keys(y);
  if (kx.length !== ky.length) return false;
  for (const k of kx) {
    if (!Object.prototype.hasOwnProperty.call(y, k)) return false;
    if (!deepEqual(x[k], y[k])) return false;
  }
  return true;
}
