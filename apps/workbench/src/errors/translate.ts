/**
 * 中文錯誤轉譯器：輸入引擎回傳的英文原始錯誤（raw）與行號，輸出給零基礎學生看的中文建議。
 * 純函式、無 DOM 相依，可單獨測試。
 *
 * 引擎只回傳原文，中文轉譯一律在這裡（見 docs/CONVENTIONS.md）。
 */

import { ENGINE_ERROR_PREFIX, TASK_MODE_GLOBALS } from '@pt/contracts';

export type ErrorKind =
  | 'full-width'
  | 'blank-placeholder'
  | 'not-defined'
  | 'task-mode-api'
  | 'unexpected-token'
  | 'missing-paren'
  | 'unexpected-end'
  | 'read-undefined'
  | 'step-limit'
  | 'timeout'
  | 'enemy-error'
  | 'unsupported-syntax'
  | 'misc-syntax'
  | 'json-parse'
  | 'stack-overflow'
  | 'not-a-function'
  | 'const-assign'
  | 'redeclared'
  | 'tdz'
  | 'unknown';

export interface TranslateContext {
  /** task＝測資模式（只有 distance、log 可用）；battle＝對戰模式。預設 battle。 */
  mode?: 'task' | 'battle';
  /** 學生程式原文。有的話可以指出全形字元的位置、拼字相近的名稱。 */
  code?: string;
  /** 欄位（1-based 或 0-based 皆可，僅用來決定是否有位置資訊，不影響文字） */
  column?: number | null;
}

export interface TranslatedError {
  kind: ErrorKind;
  /** 一句話說明發生什麼事 */
  summary: string;
  /** 具體怎麼修的建議 */
  suggestion: string;
  /** 含行號的完整顯示文字：「第 3 行：……」 */
  text: string;
  line: number | null;
}

/** 戰場 API 名稱（task 模式不存在、battle 模式拼錯時用來比對） */
export const BATTLE_API_NAMES = [
  'getSelf',
  'getEnemies',
  'getAllies',
  'distance',
  'inRange',
  'getTurn',
  'getAP',
  'moveTo',
  'attack',
  'log',
  'onTurn',
] as const;

/** 學生程式裡可用的內建全域物件（拼錯大小寫時要能提示，例如 math.ceil → 是不是想寫 Math） */
const BUILTIN_GLOBAL_NAMES = ['Math'] as const;

/** 只有戰場才有的 API（task 模式呼叫會得到 ReferenceError） */
const BATTLE_ONLY_NAMES: readonly string[] = BATTLE_API_NAMES.filter(
  (n) => !(TASK_MODE_GLOBALS as readonly string[]).includes(n) && n !== 'onTurn',
);

// ───────────────────────── 全形字元 ─────────────────────────

/** 全形（或中文）標點 → 對應的半形 */
const FULL_WIDTH_MAP: Record<string, string> = {
  '，': ',',
  '。': '.',
  '；': ';',
  '：': ':',
  '！': '!',
  '？': '?',
  '（': '(',
  '）': ')',
  '［': '[',
  '］': ']',
  '｛': '{',
  '｝': '}',
  '＜': '<',
  '＞': '>',
  '＝': '=',
  '＋': '+',
  '－': '-',
  '＊': '*',
  '／': '/',
  '％': '%',
  '＆': '&',
  '｜': '|',
  '＂': '"',
  '＇': "'",
  '“': '"',
  '”': '"',
  '‘': "'",
  '’': "'",
  '「': '"',
  '」': '"',
  '『': '"',
  '』': '"',
  '、': ',',
};

export interface FullWidthHit {
  line: number; // 1-based
  column: number; // 1-based
  char: string;
  replacement: string;
}

function isFullWidthDigitOrLetter(ch: string): boolean {
  const c = ch.codePointAt(0) ?? 0;
  return (c >= 0xff10 && c <= 0xff19) || (c >= 0xff21 && c <= 0xff3a) || (c >= 0xff41 && c <= 0xff5a);
}

function halfWidthOf(ch: string): string | undefined {
  const mapped = FULL_WIDTH_MAP[ch];
  if (mapped) return mapped;
  if (isFullWidthDigitOrLetter(ch)) return String.fromCodePoint((ch.codePointAt(0) ?? 0) - 0xfee0);
  return undefined;
}

/**
 * 掃描程式裡「不在字串與註解內」的全形標點／全形英數。
 * 字串與註解裡放中文是合法的，不能誤報。
 */
export function findFullWidthChars(code: string): FullWidthHit[] {
  const hits: FullWidthHit[] = [];
  let line = 1;
  let col = 0;
  let i = 0;
  type Mode = 'code' | 'line-comment' | 'block-comment' | 'single' | 'double' | 'template';
  let mode: Mode = 'code';
  while (i < code.length) {
    const ch = code[i] as string;
    const next = code[i + 1];
    col += 1;
    if (ch === '\n') {
      line += 1;
      col = 0;
      if (mode === 'line-comment' || mode === 'single' || mode === 'double') mode = 'code';
      i += 1;
      continue;
    }
    switch (mode) {
      case 'code': {
        if (ch === '/' && next === '/') {
          mode = 'line-comment';
          i += 2;
          col += 1;
          continue;
        }
        if (ch === '/' && next === '*') {
          mode = 'block-comment';
          i += 2;
          col += 1;
          continue;
        }
        if (ch === "'") mode = 'single';
        else if (ch === '"') mode = 'double';
        else if (ch === '`') mode = 'template';
        else {
          const rep = halfWidthOf(ch);
          if (rep !== undefined) hits.push({ line, column: col, char: ch, replacement: rep });
        }
        break;
      }
      case 'block-comment':
        if (ch === '*' && next === '/') {
          mode = 'code';
          i += 2;
          col += 1;
          continue;
        }
        break;
      case 'single':
        if (ch === '\\') {
          i += 2;
          col += 1;
          continue;
        }
        if (ch === "'") mode = 'code';
        break;
      case 'double':
        if (ch === '\\') {
          i += 2;
          col += 1;
          continue;
        }
        if (ch === '"') mode = 'code';
        break;
      case 'template':
        if (ch === '\\') {
          i += 2;
          col += 1;
          continue;
        }
        if (ch === '`') mode = 'code';
        break;
      case 'line-comment':
        break;
    }
    i += 1;
  }
  return hits;
}

function describeChar(ch: string, rep: string): string {
  return `「${ch}」（半形請寫成 ${rep}）`;
}

// ───────────────────────── 名稱相似度 ─────────────────────────

function editDistance(a: string, b: string): number {
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    let prev = dp[0] as number;
    dp[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const tmp = dp[j] as number;
      dp[j] = Math.min(
        (dp[j] as number) + 1,
        (dp[j - 1] as number) + 1,
        prev + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      prev = tmp;
    }
  }
  return dp[b.length] as number;
}

/** 找出最像的已知名稱（忽略大小寫）；差太多就回 undefined */
export function suggestName(name: string, candidates: readonly string[]): string | undefined {
  const lower = name.toLowerCase();
  let best: string | undefined;
  let bestD = Infinity;
  for (const c of candidates) {
    const d = editDistance(lower, c.toLowerCase());
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  const limit = name.length <= 4 ? 1 : 2;
  return best !== undefined && bestD <= limit && best !== name ? best : undefined;
}

/** 從程式裡抽出學生自己宣告的名稱（變數、函式、參數），拼字建議也要包含它們 */
export function collectDeclaredNames(code: string): string[] {
  const names = new Set<string>();
  for (const m of code.matchAll(/\b(?:let|const|var|function)\s+([A-Za-z_$][\w$]*)/g)) names.add(m[1] as string);
  for (const m of code.matchAll(/function\s*[\w$]*\s*\(([^)]*)\)/g)) {
    for (const p of (m[1] as string).split(',')) {
      const n = p.trim();
      if (/^[A-Za-z_$][\w$]*$/.test(n)) names.add(n);
    }
  }
  return [...names];
}


// ───────────────────────── 以位置找出出錯的符號 ─────────────────────────

/**
 * 真引擎的語法錯誤來自 acorn，原文只有 `Unexpected token`（沒有說是哪個符號）；
 * 要靠行與欄（1-based）回到原始碼找出來。回傳 null 表示找不到位置。
 */
export function tokenAtPosition(code: string, line: number | null, column: number | null): { token: string; atEnd: boolean } | null {
  if (line === null || column === null || line < 1 || column < 1) return null;
  const lines = code.split('\n');
  if (line > lines.length) return { token: '', atEnd: true };
  let offset = 0;
  for (let i = 0; i < line - 1; i += 1) offset += (lines[i] as string).length + 1;
  offset += column - 1;
  const rest = code.slice(offset);
  if (rest.trim() === '') return { token: '', atEnd: true };
  const m = /^\s*(=>|===?|!==?|<=|>=|&&|\|\||[\w$]+|\S)/.exec(rest);
  return { token: m ? (m[1] as string) : (rest[0] as string), atEnd: false };
}

function countChar(text: string, ch: string): number {
  let n = 0;
  for (const c of text) if (c === ch) n += 1;
  return n;
}

const KEYWORDS = new Set(['if', 'else', 'for', 'while', 'return', 'function', 'const', 'let', 'var', 'true', 'false', 'null', 'break', 'continue']);

// ───────────────────────── 主函式 ─────────────────────────

function lineText(line: number | null, body: string): string {
  return line !== null ? `第 ${line} 行：${body}` : body;
}

function make(
  kind: ErrorKind,
  summary: string,
  suggestion: string,
  line: number | null,
): TranslatedError {
  return { kind, summary, suggestion, text: lineText(line, `${summary}${suggestion}`), line };
}

const STEP_LIMIT_RE =
  /step limit|steps? (?:limit|exceeded)|too many steps|max(?:imum)? steps|exceeded .*steps|infinite loop|timed? ?out|time limit|execution limit|步數/i;

function stepLimit(line: number | null): TranslatedError {
  return make(
    'step-limit',
    '程式跑了太多步，可能有停不下來的迴圈。',
    '這通常是無窮迴圈：檢查 while／for 的條件，迴圈裡有沒有改變條件用到的變數？有沒有忘記更新計數（例如 i++）？' +
      '修好後再執行一次。',
    line,
  );
}

/** JSON.parse 丟出的 SyntaxError（V8／SpiderMonkey／JavaScriptCore 的原文都含 JSON）；ReferenceError／TypeError 不算。 */
function isJsonParseError(msg: string): boolean {
  if (!/\bJSON\b/.test(msg)) return false;
  return /^SyntaxError:/.test(msg) || /is not valid JSON|in JSON at position|end of JSON input|JSON\.parse:|JSON Parse error/i.test(msg);
}

export function translateError(
  raw: string,
  line: number | null,
  ctx: TranslateContext = {},
): TranslatedError {
  const mode = ctx.mode ?? 'battle';
  const code = ctx.code;
  // acorn 的原文尾端有 (行:欄)，位置已經另外給了，去掉免得影響比對
  const msg = (raw ?? '').trim().replace(/\s*\(\d+:\d+\)$/, '');

  // 0. 引擎自己加的固定前綴（契約 ENGINE_ERROR_PREFIX）：優先判斷
  if (msg.startsWith(ENGINE_ERROR_PREFIX.enemy)) {
    // 敵方程式的錯誤不是學生的錯；行號指的是敵方原始碼，不能拿來標學生的程式
    return {
      kind: 'enemy-error',
      summary: '對手的程式出錯了，',
      suggestion: '這不是你的問題。',
      text: '對手的程式出錯了，這不是你的問題。',
      line: null,
    };
  }
  if (msg.startsWith(ENGINE_ERROR_PREFIX.timeout)) {
    return make(
      'timeout',
      '程式執行太久被停下來了。',
      '常見原因：迴圈停不下來，或是一次重複的次數太大。檢查 while／for 的條件有沒有改變，再執行一次。',
      null,
    );
  }
  if (msg.startsWith(ENGINE_ERROR_PREFIX.stepLimit)) return stepLimit(line);

  // 0b. JSON.parse 的格式錯誤：原文是 SyntaxError（V8：`Unexpected token 'b', "{bad" is not valid JSON`、
  //     `Expected property name or '}' in JSON at position 1`、`Unexpected end of JSON input`），
  //     但這不是學生「程式碼」的語法錯誤，必須在一般語法規則（全形字元、Unexpected token…）之前攔下。
  if (isJsonParseError(msg)) {
    return make(
      'json-parse',
      'JSON 字串格式不正確，',
      '請檢查引號與逗號（JSON 的名稱與字串都要用半形雙引號 "…"，最後一項後面不能多逗號），或用 try/catch 防呆。',
      line,
    );
  }

  // 1. 全形標點／引號：優先處理（它們會造成各式各樣令人困惑的語法錯誤）
  const syntaxLike =
    /Invalid or unexpected token|Unexpected (?:token|identifier|string|number|character|end)|illegal character|missing \)|Unterminated|Unexpected template string/i.test(
      msg,
    );
  if (syntaxLike && code) {
    const hits = findFullWidthChars(code);
    const onLine = line !== null ? hits.filter((h) => h.line === line) : [];
    const hit = onLine[0] ?? hits[0];
    if (hit) {
      const where = hit.line !== line ? `（在第 ${hit.line} 行第 ${hit.column} 個字）` : '';
      return make(
        'full-width',
        `程式裡有全形字元 ${describeChar(hit.char, hit.replacement)}${where}。`,
        '電腦看不懂全形的括號、逗號、引號和符號，請切換成英文輸入法（半形）重新輸入。',
        hit.line,
      );
    }
  }
  const unicodeMatch = /illegal character U\+([0-9A-F]{4})/i.exec(msg);
  if (unicodeMatch) {
    const ch = String.fromCodePoint(parseInt(unicodeMatch[1] as string, 16));
    const rep = halfWidthOf(ch);
    return make(
      'full-width',
      `程式裡有看不懂的字元「${ch}」。`,
      rep ? `它是全形符號，請改成半形的 ${rep}（切換成英文輸入法）。` : '請切換成英文輸入法再重新輸入。',
      line,
    );
  }
  if (/Invalid or unexpected token/i.test(msg) && !code) {
    return make(
      'full-width',
      '這一行有電腦看不懂的字元。',
      '最常見的原因是用了全形的括號、逗號或引號（例如 （）， “ ”），請切換成英文輸入法重新輸入。',
      line,
    );
  }

  // 2. 骨架空格 /*__*/ 還沒填
  if (code?.includes('/*__*/') && syntaxLike) {
    const blankLine = code.split('\n').findIndex((l) => l.includes('/*__*/')) + 1;
    return make(
      'blank-placeholder',
      '骨架裡的空格 /*__*/ 還沒有填。',
      '把 /*__*/ 換成正確的值或名稱（可以看第二、第三層提示），再按執行。',
      blankLine || line,
    );
  }

  // 3. ReferenceError：X is not defined
  const notDefined = /^(?:ReferenceError:\s*)?([\w$]+) is not defined/.exec(msg);
  if (notDefined) {
    const name = notDefined[1] as string;
    if (mode === 'task' && BATTLE_ONLY_NAMES.includes(name)) {
      return make(
        'task-mode-api',
        `測資模式裡不能使用 ${name}。`,
        `測資只能用 ${TASK_MODE_GLOBALS.join('、')}。${name}() 這類戰場函式要放在 onTurn() 裡面，` +
          '不要寫在函式外面直接執行；題目函式請改用傳進來的參數（例如 me、enemy）。',
        line,
      );
    }
    const known = [...BATTLE_API_NAMES, ...BUILTIN_GLOBAL_NAMES, ...(code ? collectDeclaredNames(code) : [])];
    const guess = suggestName(name, known);
    return make(
      'not-defined',
      `找不到名稱「${name}」。`,
      guess
        ? `你是不是想寫 ${guess}？注意英文大小寫要完全一樣。`
        : '請確認有沒有拼錯字、大小寫是否一致，或這個變數是不是還沒用 let／const 宣告就拿來用。',
      line,
    );
  }

  // 4. 讀取 undefined／null 的屬性
  const readProp =
    /Cannot (read|set) propert(?:y|ies) (?:of|'([^']+)' of) (undefined|null)(?: \((?:reading|setting) '([^']+)'\))?/i.exec(msg);
  if (readProp) {
    const prop = readProp[4] ?? readProp[2] ?? '某個屬性';
    const what = readProp[3] === 'null' ? 'null（空的）' : 'undefined（沒有值）';
    return make(
      'read-undefined',
      `你想用「.${prop}」，但它前面的東西是 ${what}。`,
      '常見原因：getEnemies()[0] 在敵人全被打倒後就沒有東西了；或是變數名稱拼錯、還沒指定值。' +
        '可以先用 log(變數) 印出來看看，或先判斷它存不存在再使用。',
      line,
    );
  }

  // 5. 步數超限／無窮迴圈
  if (STEP_LIMIT_RE.test(msg)) return stepLimit(line);
  if (/Maximum call stack size exceeded/i.test(msg)) {
    return make(
      'stack-overflow',
      '函式一直呼叫自己，停不下來。',
      '檢查有沒有函式在自己裡面又呼叫自己，而且沒有「停止條件」。',
      line,
    );
  }

  // 6. X is not a function
  const notFn = /^(?:TypeError:\s*)?(.+?) is not a function/.exec(msg);
  if (notFn) {
    const raw0 = (notFn[1] as string).replace(/\(intermediate value\)\.?/g, '').trim() || '某個東西';
    const tail = raw0.split('.').pop() ?? raw0;
    const guess = suggestName(tail.replace(/\(.*$/, ''), BATTLE_API_NAMES);
    const isMethodOnObject = raw0.includes('.');
    return make(
      'not-a-function',
      `「${raw0}」不是函式，不能加括號呼叫。`,
      guess
        ? `你是不是想寫 ${guess}()？注意英文大小寫要完全一樣。`
        : isMethodOnObject
          ? '單位物件只有資料（hp、x、y…），沒有可以呼叫的動作。要攻擊請寫 attack(敵人)，要移動請寫 moveTo(x, y)。'
          : '檢查名稱有沒有拼錯，或是不是把「變數」當成「函式」在用（變數後面不能直接加括號）。',
      line,
    );
  }

  // 6b. 引擎不支援的語法（class、async／await、import／export、eval…）
  const unsupported = /Unsupported syntax:\s*(.+)$/.exec(msg);
  if (unsupported) {
    return make(
      'unsupported-syntax',
      `這門課的程式還不能使用 ${unsupported[1]}。`,
      '請改用函式、變數，以及 if／for／while 來寫。',
      line,
    );
  }

  // 6c. acorn 的其他語法錯誤
  if (/'return' outside of function/i.test(msg)) {
    return make('misc-syntax', 'return 只能寫在函式裡面。', '請把這一行移到 function 的大括號 { } 裡。', line);
  }
  if (/Identifier directly after number/i.test(msg)) {
    return make('misc-syntax', '數字後面直接接了文字，電腦看不懂。', '數字和名稱之間要有運算符號（例如 *），名稱也不能用數字開頭。', line);
  }
  if (/Assigning to rvalue|Parenthesized pattern|Invalid left-hand side/i.test(msg)) {
    return make(
      'misc-syntax',
      '等號 = 的左邊不能放這種東西。',
      '= 是「把右邊的值存進左邊的變數」。如果想比較兩個值，請用三個等號 ===。',
      line,
    );
  }
  const reserved = /The keyword '([^']+)' is reserved/.exec(msg);
  if (reserved) {
    return make('misc-syntax', `「${reserved[1]}」是保留字，不能拿來當名稱。`, '請換一個別的名稱。', line);
  }

  // 6d. acorn 的 `Unexpected token` 沒有指出是哪個符號：用行與欄回到原始碼找
  if (/^(?:SyntaxError:\s*)?Unexpected token$/i.test(msg)) {
    const at = code ? tokenAtPosition(code, line, ctx.column ?? null) : null;
    if (at?.atEnd) {
      return make(
        'unexpected-end',
        '程式在中途就結束了，可能少了右括號 ) 或右大括號 }。',
        '每個 ( 都要有對應的 )，每個 { 都要有對應的 }。可以從縮排看哪一段沒有收尾。',
        line,
      );
    }
    if (at && code && line !== null) {
      const text = code.split('\n')[line - 1] ?? '';
      const tok = at.token;
      if (countChar(text, '(') > countChar(text, ')') && tok !== ')') {
        return make(
          'missing-paren',
          '括號少了右半邊 )。',
          '檢查函式呼叫或 if／while 的條件（例如 moveTo(x, y)、if (條件)）有沒有漏掉 )，以及參數之間有沒有用逗號隔開。',
          line,
        );
      }
      if (/^[A-Za-z_$][\w$]*$/.test(tok) && !KEYWORDS.has(tok)) {
        return make(
          'unexpected-token',
          `這裡多出一個名稱「${tok}」，電腦看不懂。`,
          '常見原因：前一行少了分號或逗號、少了運算符號（例如 + 或 ===），或是 if／else 的括號沒寫好。',
          line,
        );
      }
      return translateError(`SyntaxError: Unexpected token '${tok}'`, line, ctx);
    }
    return make(
      'unexpected-token',
      '這一行有電腦看不懂的符號或寫法。',
      '請檢查括號 ( ) { } 和引號有沒有成對、逗號和運算符號有沒有漏掉，也可以和上一行一起看。',
      line,
    );
  }

  // 7. 其他常見的語法錯誤
  if (/missing \) after argument list/i.test(msg)) {
    return make(
      'missing-paren',
      '括號少了右半邊 )。',
      '檢查函式呼叫（例如 moveTo(x, y) 或 attack(enemy)）有沒有漏掉 )，以及參數之間有沒有用逗號隔開。',
      line,
    );
  }
  if (/Unexpected end of input/i.test(msg)) {
    return make(
      'unexpected-end',
      '程式在中途就結束了，可能少了右括號 ) 或右大括號 }。',
      '每個 ( 都要有對應的 )，每個 { 都要有對應的 }。可以從縮排看哪一段沒有收尾。',
      line,
    );
  }
  const unexpectedTok = /Unexpected token '?([^'\s]+)'?/.exec(msg);
  if (unexpectedTok) {
    const tok = unexpectedTok[1] as string;
    const extra =
      tok === ')' || tok === '}' || tok === ']'
        ? `這個 ${tok} 前面可能少了東西，或是前面多了一個括號。`
        : tok === '=>'
          ? '箭頭函式的寫法是 (參數) => { ... }。'
          : tok === 'else'
            ? 'else 必須緊接在 if 的 { } 後面。'
            : `在這裡出現 ${tok} 不太合理，請檢查它前一行是不是少了 ; 、} 或括號。`;
    return make('unexpected-token', `看不懂這裡的符號「${tok}」。`, extra, line);
  }
  if (/Unexpected identifier/i.test(msg)) {
    return make(
      'unexpected-token',
      '這裡多出一個名稱，電腦看不懂。',
      '常見原因：前一行少了分號或逗號、少了運算符號（例如 + 或 ===），或是 if／else 的括號沒寫好。',
      line,
    );
  }
  if (/Unexpected (?:string|number|template string)/i.test(msg)) {
    return make(
      'unexpected-token',
      '這裡多出一個字串或數字，電腦看不懂。',
      '檢查它前面是不是少了逗號、運算符號，或括號沒有成對。',
      line,
    );
  }
  if (/Unterminated string|Invalid or unexpected token/i.test(msg)) {
    return make(
      'unexpected-token',
      '字串的引號沒有成對，或有電腦看不懂的字元。',
      '字串前後要用同一種引號（"..." 或 \'...\'），而且要是半形。',
      line,
    );
  }
  if (/Assignment to constant variable/i.test(msg)) {
    return make('const-assign', '你想修改一個用 const 宣告的變數。', '要重複修改的變數請改用 let 宣告。', line);
  }
  const redecl = /Identifier '([^']+)' has already been declared/.exec(msg);
  if (redecl) {
    return make(
      'redeclared',
      `名稱「${redecl[1]}」已經宣告過了。`,
      '同一個名稱只能用 let／const 宣告一次；要改值時直接寫 名稱 = 新值，不用再寫 let。',
      line,
    );
  }
  const tdz = /Cannot access '([^']+)' before initialization/.exec(msg);
  if (tdz) {
    return make(
      'tdz',
      `變數「${tdz[1]}」還沒有宣告就被使用了。`,
      '請把 let／const 宣告放在使用它的那一行的前面。',
      line,
    );
  }

  return make(
    'unknown',
    '程式出錯了，這個錯誤我們還沒有中文說明。',
    `請把錯誤訊息「${msg || '（空白）'}」和對應的行號給老師看。`,
    line,
  );
}
