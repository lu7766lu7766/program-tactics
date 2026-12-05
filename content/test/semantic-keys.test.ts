import { describe, expect, it } from 'vitest';
import { extractSemanticKeys } from './semantic-keys';

const keys = (code: string, functionName?: string): string[] => [...extractSemanticKeys(code, functionName ? { functionName } : {})].sort();
const has = (code: string, ...expected: string[]) => {
  const k = new Set(extractSemanticKeys(code));
  for (const e of expected) expect(k.has(e), `${e} 應該被抽到：${[...k].join(' ')}`).toBe(true);
};

describe('extractSemanticKeys：語意鍵抽取（兵書覆蓋測試的基礎）', () => {
  it('條件：if、else、else-if（else if 不算 else）', () => {
    has('if (a) { x(); } else if (b) { y(); }', 'syntax:if', 'syntax:else-if');
    expect(keys('if (a) { x(); } else if (b) { y(); }')).not.toContain('syntax:else');
    has('if (a) { x(); } else { y(); }', 'syntax:if', 'syntax:else');
    has('if (a) { x(); } else if (b) { y(); } else { z(); }', 'syntax:else-if', 'syntax:else');
  });

  it('迴圈：for、for-of、while、break、continue', () => {
    has('for (let i = 0; i < 3; i++) {}', 'syntax:for', 'syntax:let', 'op:<', 'op:++');
    has('for (const e of list) { if (e) continue; break; }', 'syntax:for-of', 'syntax:const', 'syntax:continue', 'syntax:break');
    has('while (n > 0) { n -= 1; }', 'syntax:while', 'op:>', 'op:-=');
  });

  it('運算子：+= -= ++ && || !== ! 一元負號', () => {
    has('a += 1; b -= 2; c++;', 'op:+=', 'op:-=', 'op:++');
    has('x = a && b || c;', 'op:&&', 'op:||');
    has('x = a !== b; y = !a; z = -a; w = a === b;', 'op:!==', 'op:!', 'op:-', 'op:===');
    has('x = a * 2 / 3 % 4 + 5 - 6 >= 1;', 'op:*', 'op:/', 'op:%', 'op:+', 'op:-', 'op:>=');
  });

  it('變數與賦值：let／const／var、宣告時的 = 也算 op:=', () => {
    has('let a = 1; const b = 2; var c = 3;', 'syntax:let', 'syntax:const', 'syntax:var', 'op:=');
    expect(keys('let a;')).not.toContain('op:=');
    has('a = 1;', 'op:=');
  });

  it('值：number、string、boolean、null、undefined', () => {
    has('f(1, "a", true, null, undefined);', 'value:number', 'value:string', 'value:boolean', 'value:null', 'value:undefined');
  });

  it('函式與回傳：function、return、箭頭函式', () => {
    has('function f() { return 1; }', 'syntax:function', 'syntax:return');
    has('const g = (a) => a;', 'syntax:arrow');
  });

  it('陣列與物件：索引、字面值、屬性讀寫、物件字面值的鍵也算屬性', () => {
    has('x = list[0];', 'syntax:array-index');
    has('x = [1, 2];', 'syntax:array-literal');
    has('x = { hp: 3, atk: 1 };', 'syntax:object-literal', 'prop:hp', 'prop:atk');
    has('x = unit.hp + list.length;', 'prop:hp', 'prop:length');
    has('unit.hp = 5;', 'syntax:property-assign', 'prop:hp', 'op:=');
    has('list.push(3);', 'method:push');
    expect(keys('list.push(3);')).not.toContain('prop:push'); // 被呼叫的方法不算屬性
  });

  it('Math：fn:Math.xxx（ceil、min、max）', () => {
    has('x = Math.ceil(a / b);', 'fn:Math.ceil', 'op:/');
    has('x = Math.min(a, b) + Math.max(a, b);', 'fn:Math.min', 'fn:Math.max');
    expect(keys('x = Math.min(a, b);')).not.toContain('method:min');
  });

  it('呼叫全域函式記成 fn:；排除同檔宣告的函式、變數、參數、onTurn、任務函式', () => {
    has('log(distance(a, b)); getSelf(); moveTo(1, 2); attack(e);', 'fn:log', 'fn:distance', 'fn:getSelf', 'fn:moveTo', 'fn:attack');
    const helper = keys('function inRangeOf(a) { return a; }\nfunction task(x) { return inRangeOf(x); }\nfunction onTurn() { task(1); inRangeOf(2); }');
    expect(helper.filter((k) => k.startsWith('fn:'))).toEqual([]); // 同檔輔助函式、任務函式、onTurn 都不算
    expect(keys('function f(cb) { return cb(1); }').filter((k) => k.startsWith('fn:'))).toEqual([]); // 參數
    expect(keys('const g = h; g(1);').filter((k) => k.startsWith('fn:'))).toEqual([]); // 變數
    expect(keys('function onTurn() { foo(); }', 'foo')).not.toContain('fn:foo'); // 指定的任務函式名稱
    expect(keys('function onTurn() { foo(); }')).toContain('fn:foo');
  });

  it('起始碼沒有任務函式宣告（宣告型關卡）也能抽，只剩 onTurn 的鍵', () => {
    const k = keys('function onTurn() {\n  const me = getSelf();\n  log(healAmount(me, 5));\n}', 'healAmount');
    expect(k).toContain('fn:getSelf');
    expect(k).toContain('fn:log');
    expect(k).not.toContain('fn:healAmount');
  });

  it('try/catch：TryStatement 抽成 syntax:try，catch 參數不算全域變數', () => {
    has('try { run(); } catch (err) { log(err); }', 'syntax:try', 'fn:log', 'fn:run');
    expect(keys('try { f(); } catch (err) { err(); }')).not.toContain('fn:err');
  });

  it('JSON.xxx、Object.xxx 比照 Math.xxx 記成 fn:，不記成 method:', () => {
    has('x = JSON.parse(text);', 'fn:JSON.parse');
    has('x = Object.keys(obj);', 'fn:Object.keys');
    expect(keys('x = JSON.parse(text);')).not.toContain('method:parse');
    expect(keys('x = Object.keys(obj);')).not.toContain('method:keys');
    expect(keys('x = JSON.parse(text);')).not.toContain('prop:parse');
    // 一般物件的同名方法仍是 method:
    has('x = list.filter(f); y = cfg.parse(s);', 'method:filter', 'method:parse');
    has('x = getBoard();', 'fn:getBoard');
  });

  it('陣列高階方法：filter／map／reduce／find／sort 記成 method:，箭頭函式記成 syntax:arrow', () => {
    has('a.filter((e) => e.alive).map((e) => e.hp).reduce((s, n) => s + n, 0);', 'method:filter', 'method:map', 'method:reduce', 'syntax:arrow');
    has('a.find((e) => e.alive); a.sort((p, q) => p.hp - q.hp);', 'method:find', 'method:sort');
  });

  it('生命週期回呼：宣告 onBattleStart／onDamaged／onEnemyDefeated 抽成 syntax:，且不記成 fn:', () => {
    const code = 'function onBattleStart() {}\nfunction onDamaged(info) { log(info.damage); }\nfunction onEnemyDefeated(e) {}\nfunction onTurn() { onDamaged({}); }';
    has(code, 'syntax:onBattleStart', 'syntax:onDamaged', 'syntax:onEnemyDefeated', 'syntax:function');
    expect(keys(code).filter((k) => k.startsWith('fn:'))).toEqual(['fn:log']);
    // 只是呼叫、沒有宣告 → 不算 syntax:onDamaged（也因為 local 排除而不記成 fn:）
    expect(keys('function onTurn() { onDamaged({}); }')).not.toContain('syntax:onDamaged');
    // 其他名稱的函式宣告不會誤抽
    expect(keys('function onSomething() {}').filter((k) => k.startsWith('syntax:on'))).toEqual([]);
  });

  it('註解不產生鍵；樣板字串與三元運算式有鍵', () => {
    expect(keys('// 只有註解\n')).toEqual([]);
    has('x = `a${b}`; y = a ? 1 : 2;', 'syntax:template', 'syntax:ternary');
  });

  it('語法錯誤會丟出（讓覆蓋測試明確失敗，而不是默默通過）', () => {
    expect(() => extractSemanticKeys('function (')).toThrow();
  });
});
