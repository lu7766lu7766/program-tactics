import { describe, expect, it } from 'vitest';
import { STUDENT_LIFECYCLE_HOOKS } from '@pt/contracts';
import { compileProgram } from '../src/compile';
import { BATTLE_API_NAMES, ProgramRuntime } from '../src/sandbox';
import { actions, battle, battle2, errors, events, knight, logs, slime, stepsOf, unit } from './helpers';

/** 一般戰場：學生騎兵 (0,2) 攻擊力 4；黃巾兵 slime-01 (1,2) 與 slime-02 (7,4)（血量 10，不會被一擊擊倒） */
const near = (p: { hp?: number; atk?: number } = {}) => ({
  units: [knight({ x: 0, y: 2 }), slime({ id: 'slime-01', x: 1, y: 2, ...p }), slime({ id: 'slime-02', x: 7, y: 4 })],
});
const ENEMY_THROWS = `
function onDamaged() { throw new Error('damaged'); }
function onEnemyDefeated(e) { throw new Error('defeated ' + e.id); }
function onBattleStart() { throw new Error('start'); }
function onTurn() {}
`;

describe('compileProgram：extraEntries（R6）', () => {
  const rt = () => new ProgramRuntime(1000);
  const code = 'function onTurn() { return 1; }\nfunction onDamaged() { return 2; }';
  const env = Object.fromEntries(BATTLE_API_NAMES.map((n) => [n, undefined]));

  it('未提供 extraEntries：instantiate 直接回傳入口函式（與原版一致）', () => {
    const r = compileProgram(code, { captureVars: false, entryName: 'onTurn', apiNames: BATTLE_API_NAMES });
    if (!r.ok) throw new Error('compile');
    const entry = r.program.instantiate(rt().hooks, env);
    expect(typeof entry).toBe('function');
    expect((entry as () => number)()).toBe(1);
  });

  it('提供 extraEntries：回傳 { entry, hooks }，未定義的回呼為 undefined', () => {
    const r = compileProgram(code, { captureVars: false, entryName: 'onTurn', apiNames: BATTLE_API_NAMES, extraEntries: STUDENT_LIFECYCLE_HOOKS });
    if (!r.ok) throw new Error('compile');
    const b = r.program.instantiate(rt().hooks, env) as { entry: () => number; hooks: Record<string, (() => number) | undefined> };
    expect(b.entry()).toBe(1);
    expect(b.hooks.onDamaged?.()).toBe(2);
    expect(b.hooks.onBattleStart).toBeUndefined();
    expect(b.hooks.onEnemyDefeated).toBeUndefined();
  });

  it('沒有入口函式時 entry 為 undefined', () => {
    const r = compileProgram('function onDamaged() {}', { captureVars: false, entryName: 'onTurn', apiNames: BATTLE_API_NAMES, extraEntries: ['onDamaged'] });
    if (!r.ok) throw new Error('compile');
    expect((r.program.instantiate(rt().hooks, env) as { entry: unknown }).entry).toBeUndefined();
  });
});

describe('R1／R2：v1 與 v2 嚴格隔離', () => {
  const hooky = `
function onBattleStart() { log('start'); }
function onDamaged(info) { log('damaged'); }
function onEnemyDefeated(e) { log('defeated'); }
function onTurn() { attack('slime-01'); attack('slime-01'); attack('slime-01'); }
`;
  const cfg = { units: [knight({ x: 0, y: 2, atk: 4 }), slime({ x: 1, y: 2, hp: 8 })] };

  it('v1 關卡就算宣告了三個回呼也絕不觸發，Trace.schemaVersion === 1，沒有 event 步驟', () => {
    const t = battle(hooky, cfg, { actionPointsPerTurn: 3 });
    expect(t.schemaVersion).toBe(1);
    expect(t.result.outcome).toBe('win');
    expect(events(t)).toEqual([]);
    expect(logs(t)).toEqual([]);
  });

  it('v2 關卡：Trace.schemaVersion === 2，回呼會觸發', () => {
    const t = battle2(hooky, cfg, { actionPointsPerTurn: 3 });
    expect(t.schemaVersion).toBe(2);
    // 學生打的是敵人：敵方沒有程式；第 2 擊致死且結束戰鬥 → 不觸發 onEnemyDefeated；學生只收到 onBattleStart
    expect(events(t).map((e) => e.event)).toEqual(['onBattleStart']);
    expect(logs(t)).toEqual(['start']);
  });

  it('v1 的敵方程式維持「首次輪到才實例化」：敵方頂層程式碼的錯誤只在輪到它時才出現；v2 則於開戰前出現', () => {
    const level = { enemyAI: { code: `throw new Error('top');\nfunction onTurn() {}` }, units: [knight({ atk: 99, x: 0, y: 2 }), slime({ x: 1, y: 2 })] };
    const code = `function onTurn() { attack('slime-01'); }`;
    expect(errors(battle(code, level))).toEqual([]); // v1：學生第 1 回合就贏了，敵方從未被實例化
    const v2 = battle2(code, level);
    expect(errors(v2)).toEqual(['[enemy slime-01] Error: top']); // v2：開戰前一次建立所有敵方 slot
    expect(v2.result.outcome).toBe('win');
  });

  it('沒有宣告任何回呼的 v2 關卡：除了 schemaVersion 外，Trace 與 v1 相同', () => {
    const code = `function onTurn() { const e = getEnemies()[0]; moveTo(e.x - 1, e.y); attack(e); }`;
    const cfg2 = { units: [knight({ x: 0, y: 2 }), slime({ x: 4, y: 2 })], enemyAI: { builtin: 'chaser' as const } };
    const a = battle(code, cfg2);
    const b = battle2(code, cfg2);
    expect({ ...b, schemaVersion: 1 }).toEqual(a);
  });
});

describe('拍板 A：受擊致死與存活受擊互斥', () => {
  const code = `
function onEnemyDefeated(e) { log('defeated ' + e.id + ' alive=' + e.alive + ' hp=' + e.hp); }
function onTurn() { attack('slime-01'); }
`;

  it('敵人被擊倒：不觸發被擊倒者的 onDamaged，改觸發攻擊方（學生）的 onEnemyDefeated', () => {
    const t = battle2(code, { ...near({ hp: 4, atk: 2 }), enemyAI: { code: ENEMY_THROWS } }, { actionPointsPerTurn: 1 });
    expect(errors(t)).toEqual(['[enemy slime-01] Error: start', '[enemy slime-02] Error: start']); // 只有 onBattleStart 的錯誤；沒有 'damaged'
    expect(logs(t)).toEqual(['defeated slime-01 alive=false hp=0']);
    expect(events(t).map((e) => e.event)).toEqual(['onEnemyDefeated']);
    expect(events(t)[0]?.detail).toBe('擊倒黃巾兵（onEnemyDefeated）');
  });

  it('敵人存活受擊：觸發目標的 onDamaged，不觸發任何 onEnemyDefeated', () => {
    const enemyCode = `
function onDamaged(info) { throw new Error('damaged ' + info.attacker.id + ' ' + info.damage + ' ' + info.crit + ' ' + info.hpAfter); }
function onEnemyDefeated() { throw new Error('defeated'); }
function onTurn() {}`;
    const t = battle2(code, { ...near({ hp: 10 }), enemyAI: { code: enemyCode }, maxTurns: 1 }, { actionPointsPerTurn: 1 });
    expect(errors(t)).toEqual(['[enemy slime-01] Error: damaged knight-01 4 false 6']);
    expect(events(t)).toEqual([]);
    expect(logs(t)).toEqual([]);
  });

  it('學生受擊（存活）：內建 AI 攻擊也會觸發學生的 onDamaged，info 為深拷貝；event 步驟緊跟在 enemy 步驟後、exec 之前', () => {
    const studentCode = `
function onDamaged(info) {
  log(info.attacker.id + ' ' + info.damage + ' ' + info.crit + ' ' + info.hpAfter);
  info.attacker.hp = 999;
}
function onTurn() {}`;
    const t = battle2(studentCode, { units: [knight({ x: 0, y: 2 }), slime({ x: 1, y: 2, atk: 3 })], enemyAI: { builtin: 'chaser' }, maxTurns: 2 });
    expect(logs(t)).toEqual(['slime-01 3 false 17', 'slime-01 3 false 14']);
    const idx = t.steps.findIndex((s) => s.kind === 'event');
    expect(t.steps[idx - 1]?.kind).toBe('enemy');
    expect(t.steps[idx]).toMatchObject({ kind: 'event', event: 'onDamaged', unitId: 'knight-01', detail: '受到黃巾兵攻擊，扣 3 點傷害（剩餘 17 HP）' });
    expect(t.steps[idx + 1]?.kind).toBe('exec');
    // 學生改 info.attacker 不影響戰場上的敵人
    const lastUnits = [...t.steps].reverse().find((s) => s.kind === 'enemy');
    expect(lastUnits && lastUnits.kind === 'enemy' ? lastUnits.units.find((u) => u.id === 'slime-01')?.hp : 0).toBe(10);
    // event 步驟的 seq 是連續索引
    t.steps.forEach((s, i) => expect(s.seq).toBe(i));
  });

  it('程式敵人攻擊學生同樣觸發學生的 onDamaged', () => {
    const enemyCode = `function onTurn() { attack(getEnemies()[0]); }`;
    const t = battle2(`function onDamaged(i) { log('hit ' + i.hpAfter); }\nfunction onTurn() {}`, {
      units: [knight({ x: 0, y: 2 }), slime({ x: 1, y: 2 })],
      enemyAI: { code: enemyCode },
      maxTurns: 1,
    });
    expect(logs(t)).toEqual(['hit 18']);
  });

  it('暴擊也帶進 DamagedEvent.crit 與 damage', () => {
    const t = battle2(`function onDamaged(i) { log(i.crit + ' ' + i.damage); }\nfunction onTurn() {}`, {
      units: [knight({ x: 0, y: 2, hp: 50 }), slime({ x: 1, y: 2, atk: 3 })],
      enemyAI: { builtin: 'chaser' },
      crit: { chance: 1, multiplier: 2 },
      maxTurns: 1,
    });
    expect(logs(t)).toEqual(['true 6']);
  });

  it('敵方擊倒學生方的非學生友軍：對敵方陣營所有存活單位依 id 字典序觸發 onEnemyDefeated', () => {
    const enemyCode = `
function onEnemyDefeated(e) { throw new Error('defeated ' + e.id); }
function onDamaged() { throw new Error('damaged'); }
function onTurn() { const a = getEnemies().find((u) => u.id === 'ally-01'); if (a) attack(a); }`;
    const t = battle2(`function onTurn() {}`, {
      units: [
        knight({ x: 0, y: 4 }),
        unit({ id: 'ally-01', name: '友軍', team: 'player', hp: 1, x: 5, y: 2 }),
        slime({ id: 'slime-02', x: 7, y: 4 }),
        slime({ id: 'slime-01', x: 6, y: 2 }),
      ],
      enemyAI: { code: enemyCode },
      maxTurns: 1,
    });
    expect(errors(t)).toEqual(['[enemy slime-01] Error: defeated ally-01', '[enemy slime-02] Error: defeated ally-01']);
  });
});

describe('拍板 B：最後一擊結束戰鬥不再觸發回呼', () => {
  it('擊倒最後一個敵人 → 先判定勝利，不觸發 onEnemyDefeated（也沒有 event 與回呼內的 exec／log）', () => {
    const code = `
function onEnemyDefeated(e) { log('defeated ' + e.id); }
function onTurn() { attack('slime-01'); }`;
    const t = battle2(code, { units: [knight({ x: 0, y: 2, atk: 99 }), slime({ x: 1, y: 2 })] });
    expect(t.result.outcome).toBe('win');
    expect(events(t)).toEqual([]);
    expect(logs(t)).toEqual([]);
  });

  it('多敵人時：前幾個被擊倒觸發，最後一個不觸發（3 敵僅觸發 2 次）', () => {
    const code = `
function onEnemyDefeated(e) { log('defeated ' + e.id); }
function onTurn() { for (const e of getEnemies()) attack(e); }`;
    const t = battle2(
      code,
      {
        units: [knight({ x: 3, y: 2, atk: 99, range: 4 }), slime({ id: 'slime-01', x: 4, y: 2 }), slime({ id: 'slime-02', x: 5, y: 2 }), slime({ id: 'slime-03', x: 6, y: 2 })],
      },
      { actionPointsPerTurn: 3 },
    );
    expect(t.result.outcome).toBe('win');
    expect(logs(t)).toEqual(['defeated slime-01', 'defeated slime-02']);
    expect(events(t)).toHaveLength(2);
  });

  it('學生被擊倒（戰鬥結束）→ 不觸發學生的 onDamaged', () => {
    const t = battle2(`function onDamaged() { log('damaged'); }\nfunction onTurn() {}`, {
      units: [knight({ x: 0, y: 2, hp: 2 }), slime({ x: 1, y: 2, atk: 5 })],
      enemyAI: { builtin: 'chaser' },
    });
    expect(t.result.outcome).toBe('lose');
    expect(logs(t)).toEqual([]);
    expect(events(t)).toEqual([]);
  });
});

describe('拍板 C／R4：回呼內不能行動', () => {
  it('回呼內 getAP() 為 0；onTurn 在觸發回呼後的剩餘 AP 完整保留', () => {
    const code = `
function onEnemyDefeated(e) { log('hook ap=' + getAP()); }
function onTurn() {
  log('before ap=' + getAP());
  attack('slime-01');
  log('after ap=' + getAP());
}`;
    const t = battle2(code, { ...near({ hp: 4, atk: 2 }), maxTurns: 1 }, { actionPointsPerTurn: 3 });
    expect(logs(t).slice(0, 3)).toEqual(['before ap=3', 'hook ap=0', 'after ap=2']);
  });

  it('回呼內 moveTo／attack 回傳 NO_AP 且不花 AP、不動戰場；學生留下失敗的 action 步驟', () => {
    const code = `
function onEnemyDefeated(e) {
  const m = moveTo(0, 0);
  const a = attack('slime-02');
  log([m.ok, m.reason, m.apSpent, m.message].join('|'));
  log([a.ok, a.reason, a.apSpent].join('|'));
}
let done = false;
function onTurn() { if (done) return; done = true; attack('slime-01'); log('ap=' + getAP() + ' x=' + getSelf().x + ' hp2=' + getEnemies()[0].hp); }`;
    const t = battle2(code, { ...near({ hp: 4, atk: 2 }), maxTurns: 1 }, { actionPointsPerTurn: 3 });
    expect(logs(t).slice(0, 3)).toEqual([
      'false|NO_AP|0|生命週期回呼裡不能行動，請在 onTurn() 行動',
      'false|NO_AP|0',
      'ap=2 x=0 hp2=10',
    ]);
    const acts = actions(t);
    expect(acts.map((a) => [a.action.type, a.result.ok, a.result.reason ?? ''])).toEqual([
      ['attack', true, ''],
      ['moveTo', false, 'NO_AP'],
      ['attack', false, 'NO_AP'],
    ]);
    expect(acts[1]?.result.apSpent).toBe(0);
    expect(acts[1]?.action.args).toEqual([0, 0]);
    expect(acts[2]?.action.args).toEqual(['slime-02']);
    expect(acts[1]?.units).toEqual(acts[0]?.units); // 戰場沒有被動到
  });

  it('敵方回呼內嘗試行動：被拒、不留任何步驟（enemy／event／error）、不影響戰場', () => {
    const enemyCode = `
function onDamaged() { moveTo(7, 0); attack('knight-01'); }
function onBattleStart() { attack('knight-01'); }
function onTurn() {}`;
    const t = battle2(`let done = false;\nfunction onTurn() { if (done) return; done = true; attack('slime-01'); }`, { units: [knight({ x: 0, y: 2 }), slime({ x: 1, y: 2 })], enemyAI: { code: enemyCode }, maxTurns: 1 });
    expect(stepsOf(t, 'enemy')).toEqual([]);
    expect(events(t)).toEqual([]);
    expect(errors(t)).toEqual([]);
    const a = actions(t);
    expect(a).toHaveLength(1);
    expect(a[0]?.units.find((u) => u.id === 'knight-01')?.hp).toBe(20);
  });

  it('回呼結束後 inHook 解除：onTurn 後續的 moveTo／attack 恢復正常', () => {
    const code = `
function onEnemyDefeated() { moveTo(0, 0); }
let done = false;
function onTurn() {
  if (done) return;
  done = true;
  attack('slime-01');
  const r = moveTo(0, 0);
  log('move ' + r.ok + ' ' + getAP());
}`;
    const t = battle2(code, { ...near({ hp: 4, atk: 2 }), maxTurns: 1 }, { actionPointsPerTurn: 3 });
    expect(logs(t)[0]).toBe('move true 1'); // 擊倒花 1、回呼內被拒不花、回呼後移動成功花 1
    expect(actions(t).map((a) => [a.action.type, a.result.ok])).toEqual([['attack', true], ['moveTo', false], ['moveTo', true]]);
  });
});

describe('R5：步數計數與錯誤隔離', () => {
  // 每次迴圈約 2 個步數；70 次 ≈ 150 步。maxSteps = 200：單獨一段不會超過，兩段相加會超過。
  const LOOP = `for (let i = 0; i < 70; i++) { n++; }`;
  const limits = { maxSteps: 200 };
  const cfg = { ...near({ hp: 4, atk: 2 }), maxTurns: 1 };
  const prog = (hook: string, body: string) => `let n = 0;\nlet done = false;\n${hook}\nfunction onTurn() { if (done) return; done = true; ${body} }`;

  it('回呼有自己的步數預算：外層步數不會把回呼的預算吃掉（回呼不會因外層已執行很多行而誤爆 StepLimit）', () => {
    const t = battle2(prog(`function onEnemyDefeated() { let n = 0; ${LOOP} log('hook done'); }`, `${LOOP} attack('slime-01'); log('outer done');`), cfg, { limits });
    expect(errors(t)).toEqual([]);
    expect(logs(t)).toEqual(['hook done', 'outer done']);
  });

  it('外層步數在回呼前後正確保存還原：回呼前後的步數合計超過上限仍會被攔下（StepLimitError）', () => {
    const t = battle2(prog(`function onEnemyDefeated() { log('hook'); }`, `${LOOP} attack('slime-01'); ${LOOP} log('never');`), cfg, { limits });
    expect(t.result.outcome).toBe('error');
    expect(errors(t)[0]).toMatch(/^StepLimitError:/);
    expect(logs(t)).toEqual(['hook']);
  });

  it('回呼本身的無窮迴圈會被步數上限攔下，學生回呼出錯 → outcome = error', () => {
    const t = battle2(prog(`function onEnemyDefeated() { while (true) {} }`, `attack('slime-01');`), cfg, { limits });
    expect(t.result.outcome).toBe('error');
    expect(errors(t)[0]).toMatch(/^StepLimitError:/);
  });

  it('學生回呼丟出例外 → outcome = error，error 步驟帶回呼內的行號，回合數為當下回合', () => {
    const t = battle2(`function onEnemyDefeated() {\n  boom();\n}\nfunction onTurn() { attack('slime-01'); }`, cfg);
    expect(t.result.outcome).toBe('error');
    expect(t.result.turns).toBe(1);
    const e = stepsOf(t, 'error')[0];
    expect(e?.raw).toMatch(/boom is not defined/);
    expect(e?.line).toBe(2);
  });

  it('回歸（Opus S1）：onTurn 一句 attack(e).x.y 擊倒敵人觸發多行 onEnemyDefeated 後，外層同一句的 TypeError 行號仍是外層那一行', () => {
    const code = [
      'function onEnemyDefeated(e) {', // 1
      '  const a = 1;', // 2
      '  const b = a + 1;', // 3
      "  log('defeated ' + e.id + ' ' + b);", // 4
      '}', // 5
      'function onTurn() {', // 6
      "  const e = getEnemies().find(function (x) { return x.id === 'slime-01'; });", // 7
      '  attack(e).x.y;', // 8
      '}', // 9
    ].join('\n');
    const t = battle2(code, near({ hp: 4, atk: 2 }), { actionPointsPerTurn: 1 });
    expect(logs(t)).toEqual(['defeated slime-01 2']); // 多行回呼確實跑完了
    expect(t.result.outcome).toBe('error');
    const errs = stepsOf(t, 'error');
    expect(errs).toHaveLength(1);
    expect(errs[0]?.raw).toBe("TypeError: Cannot read properties of undefined (reading 'y')");
    expect(errs[0]?.line).toBe(8); // 外層 onTurn 的行，而不是回呼內的第 2～4 行
  });

  it('敵方回呼出錯：不影響學生與戰鬥，該敵方 broken（之後不再行動）並留下 [enemy …] 錯誤', () => {
    const enemyCode = `
function onDamaged() { throw new Error('oops'); }
function onTurn() { moveTo(0, 0); }`;
    const t = battle2(
      `let done = false;\nfunction onTurn() { if (done) return; done = true; attack('slime-01'); log('survived'); }`,
      { units: [knight({ x: 0, y: 2 }), slime({ x: 1, y: 2 })], enemyAI: { code: enemyCode }, maxTurns: 2 },
    );
    expect(errors(t)).toEqual(['[enemy slime-01] Error: oops']);
    expect(logs(t)).toEqual(['survived']);
    expect(stepsOf(t, 'enemy')).toEqual([]); // 出錯後該敵方不再行動
    expect(t.result.outcome).toBe('draw'); // 戰鬥照常進行到上限，不是 error
  });

  it('學生的 getAP()／狀態不被敵方回呼污染：敵方回呼丟錯不會冒泡到學生的 attack()', () => {
    const enemyCode = `function onDamaged() { throw new Error('x'); }\nfunction onTurn() {}`;
    const t = battle2(
      `let done = false;\nfunction onTurn() { if (done) return; done = true; const r = attack('slime-01'); log(r.ok + ' ' + getAP()); }`,
      { units: [knight({ x: 0, y: 2 }), slime({ x: 1, y: 2 })], enemyAI: { code: enemyCode }, maxTurns: 1 },
    );
    expect(logs(t)).toEqual(['true 2']);
    expect(t.result.outcome).not.toBe('error');
  });
});

describe('onBattleStart 順序與錯誤', () => {
  const threeEnemies = [
    knight({ x: 0, y: 0 }),
    slime({ id: 'slime-03', x: 7, y: 4 }),
    slime({ id: 'slime-01', x: 7, y: 2 }),
    slime({ id: 'slime-02', x: 7, y: 3 }),
  ];

  it('先學生（event → exec → log），再敵方依 id 字典序；都發生在第 1 回合學生行動之前', () => {
    const t = battle2(
      `function onBattleStart() { log('student start'); }\nfunction onTurn() { log('turn'); }`,
      { units: threeEnemies, enemyAI: { code: ENEMY_THROWS }, maxTurns: 1 },
    );
    const kinds = t.steps.map((s) => (s.kind === 'error' ? s.raw : s.kind === 'log' ? `log:${s.text}` : s.kind === 'event' ? `event:${s.event}` : s.kind));
    expect(kinds).toEqual([
      'event:onBattleStart',
      'exec',
      'log:student start',
      '[enemy slime-01] Error: start',
      '[enemy slime-02] Error: start',
      '[enemy slime-03] Error: start',
      'exec',
      'log:turn',
    ]);
    expect(events(t)[0]).toMatchObject({ turn: 1, unitId: 'knight-01', detail: '開戰準備（onBattleStart）' });
  });

  it('學生 onBattleStart 出錯 → outcome = error、turns = 1，敵方回呼與 onTurn 都不執行', () => {
    const t = battle2(`function onBattleStart() { null.x; }\nfunction onTurn() { log('turn'); }`, { units: threeEnemies, enemyAI: { code: ENEMY_THROWS } });
    expect(t.result.outcome).toBe('error');
    expect(t.result.turns).toBe(1);
    expect(logs(t)).toEqual([]);
    expect(errors(t)).toHaveLength(1);
    expect(errors(t)[0]).toMatch(/TypeError/);
  });

  it('敵方 onBattleStart 出錯：記錄 [enemy …]，該敵方 broken，戰鬥繼續', () => {
    const enemyCode = `function onBattleStart() { throw new Error('start'); }\nfunction onTurn() { moveTo(0, 0); }`;
    const t = battle2(`function onTurn() { log('turn ' + getTurn()); }`, { units: [knight({ x: 0, y: 2 }), slime({ x: 5, y: 2 })], enemyAI: { code: enemyCode }, maxTurns: 2 });
    expect(errors(t)).toEqual(['[enemy slime-01] Error: start']);
    expect(logs(t)).toEqual(['turn 1', 'turn 2']);
    expect(stepsOf(t, 'enemy')).toEqual([]);
  });

  it('學生沒有定義 onBattleStart → 沒有 event 步驟；定義了其他函式也不影響', () => {
    const t = battle2(`function helper() {}\nfunction onTurn() { log('t'); }`, { maxTurns: 1 });
    expect(events(t)).toEqual([]);
  });
});

describe('event 步驟不受 truncated 影響', () => {
  it('步數超過 maxTraceSteps 之後，exec／log 被截斷，但 event 與 action 仍會記錄', () => {
    const code = `
function onEnemyDefeated() { log('hook'); }
let done = false;
function onTurn() { if (done) return; done = true; for (let i = 0; i < 20; i++) { log(i); } attack('slime-01'); }`;
    const t = battle2(code, { ...near({ hp: 4, atk: 2 }), maxTurns: 1 }, { limits: { maxTraceSteps: 10 } });
    expect(t.truncated).toBe(true);
    expect(events(t).map((e) => e.event)).toEqual(['onEnemyDefeated']);
    expect(actions(t)).toHaveLength(1);
    expect(t.steps.length).toBeGreaterThan(10); // event／action 超出上限仍寫入
    expect(logs(t)).not.toContain('hook'); // 回呼內的 log 被截斷
  });
});

describe('getBoard()', () => {
  const cfg = { width: 6, height: 4, obstacles: [{ x: 2, y: 1 }, { x: 3, y: 3 }], units: [knight({ x: 0, y: 0 }), slime({ x: 5, y: 3 })], maxTurns: 1 };

  it('回傳 { width, height, obstacles }；v1、v2 關卡都可用', () => {
    const code = `function onTurn() { log(JSON.stringify(getBoard())); }`;
    // JSON 是被遮蔽的全域之外的內建，沙箱仍可用
    const expected = JSON.stringify({ width: 6, height: 4, obstacles: [{ x: 2, y: 1 }, { x: 3, y: 3 }] });
    expect(logs(battle(code, cfg))).toEqual([expected]);
    expect(logs(battle2(code, cfg))).toEqual([expected]);
  });

  it('回傳深拷貝：學生改動回傳值不會污染真實棋盤，也不影響下一次 getBoard() 與 Trace.initial', () => {
    const code = `
let done = false;
function onTurn() {
  if (done) return;
  done = true;
  const b = getBoard();
  b.width = 1;
  b.obstacles[0].x = 99;
  b.obstacles.push({ x: 0, y: 1 });
  const again = getBoard();
  log(again.width + ' ' + again.obstacles.length + ' ' + again.obstacles[0].x);
  log(moveTo(2, 0).ok + ' ' + getSelf().x);
}`;
    const t = battle2(code, cfg);
    expect(logs(t)).toEqual(['6 2 2', 'true 2']);
    expect(t.initial.board.obstacles).toEqual([{ x: 2, y: 1 }, { x: 3, y: 3 }]);
    expect(t.initial.board.width).toBe(6);
  });

  it('敵方程式也能呼叫 getBoard()（讀取不會洩漏或污染學生的棋盤）', () => {
    const enemyCode = `function onTurn() { const b = getBoard(); b.obstacles.length = 0; moveTo(b.width - 1, 2); }`;
    const t = battle2(`function onTurn() { log(getBoard().obstacles.length); }`, { ...cfg, enemyAI: { code: enemyCode } });
    expect(logs(t)).toEqual(['2']);
    expect(errors(t)).toEqual([]);
  });
});
