/** 網址參數讀取。工作台現在是一般網站（Vercel），直接讀 `location.search`。 */

export type ViewName = 'student' | 'teacher' | 'privacy';

/** 讀取查詢參數；格式壞掉時回空的 */
export function readQuery(search: string): URLSearchParams {
  try {
    return new URLSearchParams(search);
  } catch {
    return new URLSearchParams();
  }
}

/** `?view=teacher` → 'teacher'、`?view=privacy` → 'privacy'，其他一律 'student' */
export function viewFromQuery(q: URLSearchParams): ViewName {
  const v = q.get('view');
  return v === 'teacher' || v === 'privacy' ? v : 'student';
}
