import { describe, expect, it } from 'vitest';
import { collectDeclaredNames, findFullWidthChars, suggestName, translateError } from './translate';

describe('全形字元偵測 findFullWidthChars', () => {
  it('找出程式碼裡的全形括號與逗號，並給行列與半形對照', () => {
    const hits = findFullWidthChars('let a = 1;\nmoveTo（1，2）;');
    expect(hits.map((h) => [h.line, h.char, h.replacement])).toEqual([
      [2, '（', '('],
      [2, '，', ','],
      [2, '）', ')'],
    ]);
    expect(hits[0]?.column).toBe(7);
  });

  it('字串與註解裡的中文標點是合法的，不誤報', () => {
    const code = 'log("黃巾兵，你好！");\n// 註解：（全形）也可以\n/* 區塊，註解 */\nconst s = `模板，字串`;';
    expect(findFullWidthChars(code)).toEqual([]);
  });

  it('全形引號與全形數字也要抓', () => {
    const hits = findFullWidthChars('log(“嗨”);\nlet x = １;');
    expect(hits.map((h) => h.char)).toEqual(['“', '”', '１']);
    expect(hits[2]?.replacement).toBe('1');
  });

  it('字串中的跳脫引號不會讓狀態錯亂', () => {
    expect(findFullWidthChars('const s = "a\\"，b"; if（x）{}').map((h) => h.char)).toEqual(['（', '）']);
  });
});

describe('translateError：全形標點', () => {
  it('有程式碼時指出具體字元與行號', () => {
    const code = 'function f() {\n  return distance（a, b);\n}';
    const r = translateError("Invalid or unexpected token", 2, { code });
    expect(r.kind).toBe('full-width');
    expect(r.line).toBe(2);
    expect(r.text).toContain('第 2 行');
    expect(r.text).toContain('（');
    expect(r.text).toContain('半形');
  });

  it('引擎沒給行號時，以掃描到的全形位置為準', () => {
    const r = translateError('Invalid or unexpected token', null, { code: 'let a = 1;\nlet b = “x”;' });
    expect(r.kind).toBe('full-width');
    expect(r.line).toBe(2);
  });

  it('沒有程式碼時仍提醒全形是首要嫌疑', () => {
    const r = translateError('Invalid or unexpected token', 3);
    expect(r.kind).toBe('full-width');
    expect(r.text).toContain('全形');
  });

  it('Firefox 風格 illegal character U+FF08', () => {
    const r = translateError('illegal character U+FF08', 4);
    expect(r.kind).toBe('full-width');
    expect(r.text).toContain('(');
  });
});

describe('translateError：X is not defined', () => {
  it('拼錯大小寫時建議正確名稱', () => {
    const r = translateError('ReferenceError: getenemies is not defined', 5, { mode: 'battle' });
    expect(r.kind).toBe('not-defined');
    expect(r.text).toContain('getEnemies');
    expect(r.text).toContain('第 5 行');
  });

  it('math.ceil 寫成小寫 → 提示「是不是想寫 Math？」', () => {
    const r = translateError('ReferenceError: math is not defined', 4, { mode: 'task', code: 'function f(a) {\n  return math.ceil(a);\n}' });
    expect(r.kind).toBe('not-defined');
    expect(r.text).toContain('Math');
  });

  it('建議學生自己宣告的名稱', () => {
    const r = translateError('enmey is not defined', 6, { code: 'const enemy = getEnemies()[0];\nattack(enmey);' });
    expect(r.text).toContain('enemy');
  });

  it('差太遠就不亂建議', () => {
    const r = translateError('banana is not defined', 1);
    expect(r.kind).toBe('not-defined');
    expect(r.suggestion).toContain('拼錯');
  });

  it('task 模式呼叫 getSelf → 說明測資模式只能用 distance、log', () => {
    const r = translateError('ReferenceError: getSelf is not defined', 7, { mode: 'task' });
    expect(r.kind).toBe('task-mode-api');
    expect(r.text).toContain('getSelf');
    expect(r.text).toContain('distance');
    expect(r.text).toContain('onTurn');
  });

  it('task 模式的 getEnemies／moveTo 同樣處理，但 battle 模式不會', () => {
    expect(translateError('getEnemies is not defined', 1, { mode: 'task' }).kind).toBe('task-mode-api');
    expect(translateError('moveTo is not defined', 1, { mode: 'task' }).kind).toBe('task-mode-api');
    expect(translateError('getSelf is not defined', 1, { mode: 'battle' }).kind).toBe('not-defined');
  });
});

describe('translateError：語法錯誤', () => {
  it("Unexpected token '}'", () => {
    const r = translateError("SyntaxError: Unexpected token '}'", 9);
    expect(r.kind).toBe('unexpected-token');
    expect(r.text).toContain('}');
    expect(r.text).toContain('第 9 行');
  });

  it('Unexpected identifier', () => {
    const r = translateError('Unexpected identifier', 3);
    expect(r.kind).toBe('unexpected-token');
  });

  it('缺右括號：missing ) after argument list', () => {
    const r = translateError('SyntaxError: missing ) after argument list', 8);
    expect(r.kind).toBe('missing-paren');
    expect(r.text).toContain('括號');
    expect(r.text).toContain('第 8 行');
  });

  it('Unexpected end of input → 括號或大括號沒成對', () => {
    const r = translateError('Unexpected end of input', 12);
    expect(r.kind).toBe('unexpected-end');
    expect(r.text).toContain('}');
  });

  it('骨架空格 /*__*/ 沒填', () => {
    const code = 'function f() {\n  if (distance(a, b) <= /*__*/) {\n  }\n}';
    const r = translateError("Unexpected token ')'", 2, { code });
    expect(r.kind).toBe('blank-placeholder');
    expect(r.text).toContain('/*__*/');
  });
});

describe('translateError：執行期錯誤', () => {
  it('Cannot read properties of undefined (reading x)', () => {
    const r = translateError("TypeError: Cannot read properties of undefined (reading 'x')", 10);
    expect(r.kind).toBe('read-undefined');
    expect(r.text).toContain('.x');
    expect(r.text).toContain('undefined');
    expect(r.text).toContain('getEnemies()[0]');
  });

  it('null 版本與舊式訊息', () => {
    expect(translateError("Cannot read properties of null (reading 'hp')", 1).kind).toBe('read-undefined');
    expect(translateError("Cannot read property 'hp' of undefined", 1).kind).toBe('read-undefined');
  });

  it('步數超限／無窮迴圈（多種原文）', () => {
    for (const raw of [
      'Execution step limit exceeded',
      'Maximum steps exceeded (200000)',
      'Script execution timed out.',
      'timeout',
      'possible infinite loop detected',
    ]) {
      const r = translateError(raw, 4);
      expect(r.kind, raw).toBe('step-limit');
      expect(r.text).toContain('無窮迴圈');
    }
  });

  it('遞迴爆掉', () => {
    expect(translateError('RangeError: Maximum call stack size exceeded', 2).kind).toBe('stack-overflow');
  });

  it('X is not a function：把物件當函式', () => {
    const r = translateError('TypeError: enemy.attack is not a function', 11);
    expect(r.kind).toBe('not-a-function');
    expect(r.text).toContain('enemy.attack');
    expect(r.text).toContain('attack(敵人)');
  });

  it('X is not a function：大小寫拼錯建議正確名稱', () => {
    const r = translateError('TypeError: getenemies is not a function', 3);
    expect(r.text).toContain('getEnemies()');
  });

  it('(intermediate value) 前綴被清掉', () => {
    const r = translateError('(intermediate value).foo is not a function', 3);
    expect(r.summary).not.toContain('intermediate');
  });

  it('const 重新指定、重複宣告、未宣告就用', () => {
    expect(translateError('Assignment to constant variable.', 5).text).toContain('let');
    expect(translateError("Identifier 'me' has already been declared", 5).kind).toBe('redeclared');
    expect(translateError("Cannot access 'me' before initialization", 5).kind).toBe('tdz');
  });
});

describe('translateError：JSON.parse 格式錯誤', () => {
  const RAWS = [
    `SyntaxError: Unexpected token 'b', "{bad" is not valid JSON`,
    `SyntaxError: Expected property name or '}' in JSON at position 1 (line 1 column 2)`,
    'SyntaxError: Unexpected end of JSON input',
    'SyntaxError: JSON.parse: unexpected character at line 1 column 2 of the JSON data',
    'SyntaxError: JSON Parse error: Unexpected identifier "bad"',
  ];

  it.each(RAWS)('%s → 中文 JSON 提示，不當成一般程式語法錯誤', (raw) => {
    const t = translateError(raw, 4);
    expect(t.kind).toBe('json-parse');
    expect(t.text).toBe('第 4 行：JSON 字串格式不正確，請檢查引號與逗號（JSON 的名稱與字串都要用半形雙引號 "…"，最後一項後面不能多逗號），或用 try/catch 防呆。');
  });

  it('優先於全形字元規則：程式別處有全形字元也不搶走 JSON 錯誤', () => {
    const code = 'const s = "（中文）";\nJSON.parse("{bad");';
    const t = translateError(RAWS[0] as string, 2, { code });
    expect(t.kind).toBe('json-parse');
  });

  it('不是 SyntaxError 的 JSON 字樣不誤判（JSON 未定義、JSON.parse 不是函式）', () => {
    expect(translateError('ReferenceError: JSON is not defined', 1).kind).toBe('not-defined');
    expect(translateError('TypeError: JSON.parse is not a function', 1).kind).toBe('not-a-function');
  });

  it('一般的 Unexpected token 語法錯誤仍走原本規則', () => {
    expect(translateError("SyntaxError: Unexpected token ')'", 2).kind).toBe('unexpected-token');
  });
});

describe('translateError：其他', () => {
  it('行號為 null 時不顯示「第 N 行」', () => {
    const r = translateError('Unexpected end of input', null);
    expect(r.text.startsWith('第')).toBe(false);
    expect(r.line).toBeNull();
  });

  it('未知錯誤：保留原文給老師看', () => {
    const r = translateError('SomeWeirdError: boom', 1);
    expect(r.kind).toBe('unknown');
    expect(r.text).toContain('boom');
  });

  it('輸出一律是繁體中文敘述（不只有英文原文）', () => {
    const r = translateError('Unexpected token }', 1);
    expect(/[一-鿿]/.test(r.text)).toBe(true);
  });
});

describe('輔助函式', () => {
  it('suggestName 忽略大小寫；太遠回 undefined', () => {
    expect(suggestName('moveto', ['moveTo', 'attack'])).toBe('moveTo');
    expect(suggestName('zzzzzz', ['moveTo', 'attack'])).toBeUndefined();
    expect(suggestName('attack', ['attack'])).toBeUndefined();
  });

  it('collectDeclaredNames 取出變數、函式與參數', () => {
    const names = collectDeclaredNames('function canAttack(me, enemy) {\n  const d = 1;\n  let k = 2;\n}');
    expect(names).toEqual(expect.arrayContaining(['canAttack', 'me', 'enemy', 'd', 'k']));
  });
});
