/**
 * 標準解洩漏偵測（純函式）：打包後的產物裡不能出現任何一關的 `solution`（標準解）或 `teacherNotes`（老師講義）。
 * 建置外掛（build/strip-levels.ts）在產出時檢查一次，dist-leak 測試再檢查一次。
 *
 * 比對方式：
 *  1. 程式行：標準解裡「去掉前後空白後長度 ≥ 15 的非空行」。但標準解和起始程式、保底骨架、診斷範例本來就有很多
 *     相同的行（例如 `function onTurn() {`），這些行會合法地出現在公開的關卡資料裡，所以只比對
 *     「這一關公開欄位裡沒有出現過的行」——只要出現就一定是從標準解漏出來的；
 *  2. 整份標準解：連續的整段文字（有些關卡的標準解每一行都和公開欄位重複，只能靠整段比對）；
 *  3. 老師講義：每一則 ≥ 15 字的條目。
 * 產物是壓縮過的 JS，字串可能被跳脫（\" \n \\），所以同時以「原樣」「JSON 跳脫後」比對，
 * 並對產物做一次「還原跳脫」、一次「去掉所有空白與反斜線」再比。
 */

export const MIN_LEAK_LINE_LENGTH = 15;

/** 比對需要的關卡欄位（完整的 Level 即可） */
export interface LeakSource {
  id: string;
  solution: string;
  teacherNotes: string[];
}

export type LeakKind = 'line' | 'solution' | 'note';
export interface Leak {
  levelId: string;
  kind: LeakKind;
  text: string;
}

/** 標準解裡值得拿來比對的行（去重） */
export function leakCandidateLines(text: string, minLength = MIN_LEAK_LINE_LENGTH): string[] {
  const out = new Set<string>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.length >= minLength) out.add(line);
  }
  return [...out];
}

/** 一個物件裡（不含 solution、teacherNotes）所有字串拆成行後的集合：這些行出現在產物裡是正常的 */
export function publicLineSet(level: object): Set<string> {
  const lines = new Set<string>();
  const walk = (x: unknown, top: boolean): void => {
    if (typeof x === 'string') {
      for (const l of x.split(/\r?\n/)) lines.add(l.trim());
    } else if (Array.isArray(x)) {
      for (const v of x) walk(v, false);
    } else if (typeof x === 'object' && x !== null) {
      for (const [k, v] of Object.entries(x)) {
        if (top && (k === 'solution' || k === 'teacherNotes')) continue;
        walk(v, false);
      }
    }
  };
  walk(level, true);
  return lines;
}

function unescapeJsString(text: string): string {
  return text
    .replace(/\\n/g, '\n')
    .replace(/\\"/g, '"')
    .replace(/\\'/g, "'")
    .replace(/\\`/g, '`')
    .replace(/\\\\/g, '\\');
}

const squash = (s: string): string => s.replace(/[\s\\]+/g, '');

/** 在 haystack 裡找出所有洩漏（空陣列 = 乾淨） */
export function findLeaks(haystack: string, levels: readonly LeakSource[]): Leak[] {
  const unescaped = unescapeJsString(haystack);
  const squashed = squash(haystack);
  const has = (needle: string): boolean => {
    const escaped = JSON.stringify(needle).slice(1, -1);
    return haystack.includes(needle) || haystack.includes(escaped) || unescaped.includes(needle);
  };
  const leaks: Leak[] = [];
  for (const lv of levels) {
    const pub = publicLineSet(lv);
    for (const line of leakCandidateLines(lv.solution)) {
      if (!pub.has(line) && has(line)) leaks.push({ levelId: lv.id, kind: 'line', text: line });
    }
    const whole = lv.solution.trim();
    if (whole.length >= MIN_LEAK_LINE_LENGTH && (has(whole) || squashed.includes(squash(whole)))) {
      leaks.push({ levelId: lv.id, kind: 'solution', text: whole.split('\n')[0] ?? whole });
    }
    for (const note of lv.teacherNotes) {
      if (note.length >= MIN_LEAK_LINE_LENGTH && has(note)) leaks.push({ levelId: lv.id, kind: 'note', text: note });
    }
  }
  return leaks;
}
