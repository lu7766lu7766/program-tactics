import type { VarValue } from '@pt/contracts';

/** trace.ts 規定：物件／陣列最多 3 層、陣列最多 20 項，超過以 "…" 截斷。 */
export const MAX_DEPTH = 3;
export const MAX_ITEMS = 20;
export const MAX_STRING = 200;
const ELLIPSIS = '…';

/**
 * 轉成可序列化（JSON）的 VarValue。
 * JSON 放不下的特殊值一律轉成字串：undefined → "undefined"、NaN → "NaN"、
 * Infinity → "Infinity"、函式 → "[Function]"、bigint → "123n"。
 */
export function toVarValue(v: unknown, depth = 0): VarValue {
  if (v === null) return null;
  switch (typeof v) {
    case 'undefined':
      return 'undefined';
    case 'boolean':
      return v;
    case 'number':
      if (Number.isNaN(v)) return 'NaN';
      if (v === Infinity) return 'Infinity';
      if (v === -Infinity) return '-Infinity';
      return v === 0 ? 0 : v; // -0 → 0
    case 'string':
      return v.length > MAX_STRING ? v.slice(0, MAX_STRING) + ELLIPSIS : v;
    case 'bigint':
      return `${v}n`;
    case 'symbol':
      return String(v);
    case 'function':
      return '[Function]';
  }
  // object
  if (depth >= MAX_DEPTH) return ELLIPSIS;
  try {
    if (Array.isArray(v)) {
      const out: VarValue[] = [];
      const n = Math.min(v.length, MAX_ITEMS);
      for (let i = 0; i < n; i++) out.push(toVarValue(v[i], depth + 1));
      if (v.length > MAX_ITEMS) out.push(ELLIPSIS);
      return out;
    }
    const obj = v as Record<string, unknown>;
    const keys = Object.keys(obj);
    const out: { [k: string]: VarValue } = {};
    const n = Math.min(keys.length, MAX_ITEMS);
    for (let i = 0; i < n; i++) {
      const k = keys[i] as string;
      Object.defineProperty(out, k, { value: toVarValue(obj[k], depth + 1), enumerable: true, writable: true, configurable: true });
    }
    if (keys.length > MAX_ITEMS) out[ELLIPSIS] = ELLIPSIS;
    return out;
  } catch {
    return ELLIPSIS;
  }
}

/** 給中文訊息用的顯示格式：字串加引號，其餘照 JSON；特殊值顯示原名。 */
export function formatValue(v: unknown): string {
  if (v === undefined) return 'undefined';
  if (typeof v === 'string') return JSON.stringify(v);
  if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'bigint') return String(v);
  if (typeof v === 'function') return '函式';
  if (v === null) return 'null';
  try {
    return JSON.stringify(toVarValue(v));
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
