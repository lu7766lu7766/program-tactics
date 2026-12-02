/**
 * 網址參數讀取。
 * HtmlService 的頁面跑在 googleusercontent 的 iframe 裡，`location.search` 看不到 Web App 網址上的
 * `?view=teacher`；要用 `google.script.url.getLocation` 才讀得到。本機 dev 則直接讀 `location.search`。
 */

import type { GoogleLike } from './storage/gas-storage';

export type ViewName = 'student' | 'teacher';

interface LocationLike {
  parameter?: Record<string, unknown>;
  parameters?: Record<string, unknown>;
}

function paramsFromLocation(loc: unknown): URLSearchParams {
  const p = new URLSearchParams();
  const src = (loc as LocationLike | null)?.parameter ?? {};
  for (const [k, v] of Object.entries(src)) {
    const value = Array.isArray(v) ? v[0] : v;
    if (typeof value === 'string') p.set(k, value);
  }
  return p;
}

/**
 * 讀取目前網址的查詢參數。GAS 環境優先用 `google.script.url.getLocation`（最多等 timeoutMs 毫秒），
 * 失敗或逾時就退回 `search`（通常是空的）。
 */
export function readQuery(
  search: string,
  env: unknown = globalThis,
  timeoutMs = 1500,
): Promise<URLSearchParams> {
  const fallback = (): URLSearchParams => {
    try {
      return new URLSearchParams(search);
    } catch {
      return new URLSearchParams();
    }
  };
  const getLocation = (env as { google?: GoogleLike }).google?.script?.url?.getLocation;
  if (typeof getLocation !== 'function') return Promise.resolve(fallback());
  return new Promise<URLSearchParams>((resolve) => {
    let done = false;
    const finish = (p: URLSearchParams): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(p);
    };
    const timer = setTimeout(() => finish(fallback()), timeoutMs);
    try {
      getLocation((loc) => {
        const p = paramsFromLocation(loc);
        // 本機網址參數（dev 用）也保留，Web App 網址上的參數優先
        fallback().forEach((v, k) => {
          if (!p.has(k)) p.set(k, v);
        });
        finish(p);
      });
    } catch {
      finish(fallback());
    }
  });
}

/** `?view=teacher` → 'teacher'，其他一律 'student' */
export function viewFromQuery(q: URLSearchParams): ViewName {
  return q.get('view') === 'teacher' ? 'teacher' : 'student';
}
