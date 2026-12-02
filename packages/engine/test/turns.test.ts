import { describe, expect, it } from 'vitest';
import { actions, battle, knight, slime, stepsOf, unit } from './helpers';

const calls = (code: string, ap: number, extra: Parameters<typeof battle>[1] = {}, turns = 1) =>
  stepsOf(battle(code, { maxTurns: turns, ...extra }, { actionPointsPerTurn: ap }), 'log').length;

describe('onTurn 續呼規則', () => {
  const far = { units: [knight({ x: 0, y: 0, move: 1 }), slime({ x: 7, y: 4 })] };

  it('一次呼叫花了 AP 且還有剩 → 再呼叫，直到 AP 用完（AP 3 = 3 次呼叫）', () => {
    expect(calls(`function onTurn() { log('c'); moveTo(getSelf().x + 1, 0); }`, 3, { ...far, units: [knight({ x: 0, y: 0, move: 1 }), slime()] })).toBe(3);
  });

  it('一次呼叫沒花 AP → 回合結束（只呼叫 1 次）', () => {
    expect(calls(`function onTurn() { log('c'); }`, 3)).toBe(1);
    expect(calls(`function onTurn() { log('c'); attack('slime-01'); }`, 3)).toBe(1); // 打不到 → 失敗不花 AP
  });

  it('每回合最多呼叫 4 次，即使 AP 還有剩', () => {
    expect(calls(`function onTurn() { log('c'); moveTo(getSelf().x + 1, 2); }`, 10, { units: [knight({ x: 0, y: 2, move: 1 }), slime({ x: 7, y: 4 })] })).toBe(4);
  });

  it('AP 為 0 時仍呼叫一次 onTurn（讓學生看到 NO_AP）', () => {
    const t = battle(`function onTurn() { log('c'); moveTo(1, 2); }`, { maxTurns: 1 }, { actionPointsPerTurn: 0 });
    expect(stepsOf(t, 'log')).toHaveLength(1);
    expect(actions(t)[0]?.result).toMatchObject({ ok: false, reason: 'NO_AP' });
  });

  it('一次呼叫內花掉全部 AP → 不再續呼', () => {
    expect(calls(`function onTurn() { log('c'); moveTo(1, 2); moveTo(2, 2); }`, 2)).toBe(1);
  });

  it('下一回合 AP 補滿', () => {
    const t = battle(`function onTurn() { log(getTurn() + ':' + getAP()); moveTo(getSelf().x + 1, 2); }`, { maxTurns: 2, units: [knight({ move: 1 }), slime()] }, { actionPointsPerTurn: 1 });
    expect(stepsOf(t, 'log').map((l) => l.text)).toEqual(['1:1', '2:1']);
  });
});

describe('勝負判定時機', () => {
  const finisher = { units: [knight({ x: 0, y: 2, atk: 99 }), slime({ x: 1, y: 2 })] };

  it('打完最後一個敵人後不再呼叫 onTurn（不會因 getEnemies()[0] 是 undefined 而報錯）', () => {
    const t = battle(
      `function onTurn() { log('c'); const e = getEnemies()[0]; log(e.x); attack(e); }`,
      finisher,
      { actionPointsPerTurn: 3 },
    );
    expect(t.result.outcome).toBe('win');
    expect(stepsOf(t, 'log').map((l) => l.text)).toEqual(['c', '1']); // 只呼叫一次
    expect(t.steps.some((s) => s.kind === 'error')).toBe(false);
  });

  it('同一次呼叫裡，勝利之後的程式不再執行（不會報錯、不會再行動）', () => {
    const t = battle(
      `function onTurn() { attack('slime-01'); log('after'); moveTo(getEnemies()[0].x, 0); }`,
      finisher,
    );
    expect(t.result.outcome).toBe('win');
    expect(stepsOf(t, 'log')).toHaveLength(0);
    expect(actions(t)).toHaveLength(1);
    expect(t.steps.some((s) => s.kind === 'error')).toBe(false);
  });

  it('學生用 try/catch 吞掉中止訊號也沒用：之後的行動不會被記錄', () => {
    const t = battle(
      `function onTurn() { attack('slime-01'); try { log('x'); } catch (e) {} moveTo(2, 2); }`,
      finisher,
    );
    expect(t.result.outcome).toBe('win');
    expect(actions(t)).toHaveLength(1);
  });

  it('學生單位陣亡 → 立即 lose，之後的敵人不再行動', () => {
    const t = battle(`function onTurn() { log('c'); }`, {
      units: [knight({ hp: 3, x: 0, y: 2 }), slime({ id: 'a-01', x: 1, y: 2, atk: 5 }), slime({ id: 'b-01', x: 0, y: 1, atk: 5 })],
      enemyAI: { builtin: 'chaser' },
    });
    expect(t.result.outcome).toBe('lose');
    expect(t.result.reason).toBe('騎士在第 1 回合被史萊姆擊倒');
    expect(stepsOf(t, 'enemy')).toHaveLength(1);
  });

  it('survive：撐過 N 回合在回合結束時獲勝', () => {
    const t = battle(`function onTurn() {}`, { win: { type: 'survive', turns: 3 }, maxTurns: 10 });
    expect(t.result).toMatchObject({ outcome: 'win', turns: 3 });
  });

  it('survive 但先陣亡 → lose', () => {
    const t = battle(`function onTurn() {}`, {
      win: { type: 'survive', turns: 5 }, enemyAI: { builtin: 'chaser' },
      units: [knight({ hp: 2, x: 0, y: 2 }), slime({ x: 1, y: 2, atk: 5 })], maxTurns: 10,
    });
    expect(t.result.outcome).toBe('lose');
  });

  it('eliminate 打不完 → 到 maxTurns 平手（draw）', () => {
    const t = battle(`function onTurn() {}`, { maxTurns: 3 });
    expect(t.result).toMatchObject({ outcome: 'draw', turns: 3 });
  });

  it('survive 且 maxTurns 先到 → 視為 win', () => {
    const t = battle(`function onTurn() {}`, { win: { type: 'survive', turns: 99 }, maxTurns: 2 });
    expect(t.result).toMatchObject({ outcome: 'win', turns: 2 });
  });

  it('學生先動：同一回合學生擊殺的敵人不會再行動', () => {
    const t = battle(`function onTurn() { attack('slime-01'); }`, {
      units: [knight({ x: 0, y: 2, atk: 99 }), slime({ x: 1, y: 2 }), slime({ id: 'slime-02', x: 0, y: 1 })],
      enemyAI: { builtin: 'chaser' },
    }, { actionPointsPerTurn: 1 });
    const enemyUnits = stepsOf(t, 'enemy').filter((s) => s.turn === 1).map((s) => s.unitId);
    expect(enemyUnits).toEqual(['slime-02']);
  });
});

describe('敵方行動順序與內建 AI', () => {
  it('敵方依 id 字典序行動', () => {
    const t = battle(`function onTurn() {}`, {
      units: [knight({ hp: 99 }), slime({ id: 'slime-10', x: 1, y: 2 }), slime({ id: 'slime-02', x: 0, y: 1 }), slime({ id: 'archer-01', x: 0, y: 3 })],
      enemyAI: { builtin: 'chaser' }, maxTurns: 1, enemyAp: 1,
    });
    expect(stepsOf(t, 'enemy').map((s) => s.unitId)).toEqual(['archer-01', 'slime-02', 'slime-10']);
  });

  it('idle 不動', () => {
    const t = battle(`function onTurn() {}`, { enemyAI: { builtin: 'idle' }, maxTurns: 3 });
    expect(stepsOf(t, 'enemy')).toHaveLength(0);
  });

  it('chaser 每 AP 靠近一步，進射程就攻擊；enemy 步驟 line 為 null', () => {
    const t = battle(`function onTurn() {}`, {
      units: [knight({ x: 0, y: 2 }), slime({ x: 3, y: 2, move: 1 })], enemyAI: { builtin: 'chaser' }, enemyAp: 2, maxTurns: 2,
    });
    const e = stepsOf(t, 'enemy');
    expect(e.map((s) => s.action.type)).toEqual(['moveTo', 'moveTo', 'attack', 'attack']);
    expect(e.every((s) => s.line === null)).toBe(true);
    expect(e[0]?.units.find((u) => u.id === 'slime-01')).toMatchObject({ x: 2, y: 2 });
  });

  it('guard 待在原地，進射程才攻擊', () => {
    const t = battle(`function onTurn() { moveTo(getSelf().x + 1, 2); }`, {
      units: [knight({ x: 0, y: 2, move: 1, atk: 1, hp: 99 }), slime({ x: 3, y: 2, hp: 99 })], enemyAI: { builtin: 'guard' }, maxTurns: 4,
    }, { actionPointsPerTurn: 1 });
    const e = stepsOf(t, 'enemy');
    // 第 1、2 回合學生還走在路上（x=1、x=2）：史萊姆 (3,2) 射程 1，x=2 時才進射程 → 第 2 回合起攻擊
    expect(e.every((s) => s.action.type === 'attack')).toBe(true);
    expect(e[0]?.turn).toBe(2);
    expect(t.steps.filter((s) => s.kind === 'enemy' && s.action.type === 'moveTo')).toHaveLength(0);
  });

  it('kiter：太遠先靠近到射程、不衝進近身；太近且 AP 夠就後退再射擊', () => {
    const archer = (p = {}) => unit({ id: 'archer-01', name: '弓箭手', team: 'enemy', x: 6, y: 2, range: 3, move: 1, atk: 1, hp: 99, ...p });
    // 靠近
    const t1 = battle(`function onTurn() {}`, { units: [knight({ x: 0, y: 2, hp: 99 }), archer()], enemyAI: { builtin: 'kiter' }, enemyAp: 2, maxTurns: 1 });
    expect(stepsOf(t1, 'enemy').map((s) => s.action.type)).toEqual(['moveTo', 'moveTo']);
    expect(stepsOf(t1, 'enemy')[1]?.units.find((u) => u.id === 'archer-01')).toMatchObject({ x: 4, y: 2 });
    // 第 2 步結束後距離 4，仍 > 3，所以兩步都是靠近。再多一回合 → 進射程開始攻擊
    const t2 = battle(`function onTurn() {}`, { units: [knight({ x: 2, y: 2, hp: 99 }), archer({ x: 4, y: 2 })], enemyAI: { builtin: 'kiter' }, enemyAp: 2, maxTurns: 1 });
    expect(stepsOf(t2, 'enemy').map((s) => s.action.type)).toEqual(['moveTo', 'attack']);
    const a2 = stepsOf(t2, 'enemy')[0]?.units.find((u) => u.id === 'archer-01');
    expect(Math.abs((a2?.x ?? 0) - 2) + Math.abs((a2?.y ?? 0) - 2)).toBe(3); // 後退到剛好射程距離
    // 只有 1 AP → 不後退，直接攻擊
    const t3 = battle(`function onTurn() {}`, { units: [knight({ x: 4, y: 2, hp: 99 }), archer({ x: 5, y: 2 })], enemyAI: { builtin: 'kiter' }, enemyAp: 1, maxTurns: 1 });
    expect(stepsOf(t3, 'enemy').map((s) => s.action.type)).toEqual(['attack']);
  });

  it('opponentCode 取代關卡的 enemyAI，使用反轉視角（getEnemies 是 player 隊伍）', () => {
    const t = battle(`function onTurn() {}`, {
      units: [knight({ x: 0, y: 2, hp: 99 }), slime({ x: 1, y: 2 })], enemyAI: { builtin: 'idle' }, maxTurns: 1,
    }, { opponentCode: `function onTurn() { const me = getSelf(); const t = getEnemies()[0]; log('ignored'); attack(t); log(me.id + '>' + t.id); }` });
    const e = stepsOf(t, 'enemy');
    expect(e).toHaveLength(1);
    expect(e[0]).toMatchObject({ unitId: 'slime-01', action: { type: 'attack', args: ['knight-01'] }, line: 1 });
    expect(stepsOf(t, 'log')).toHaveLength(0); // 敵方的 log 不進 trace
    expect(t.steps.filter((s) => s.kind === 'exec')).toHaveLength(0); // 敵方程式不發 exec（行號屬於另一份原始碼）
  });

  it('level 的 enemyAI.code：每個敵方單位各自執行、各自的 AP、依 id 順序', () => {
    const t = battle(`function onTurn() {}`, {
      units: [knight({ x: 0, y: 2, hp: 99 }), slime({ id: 'slime-02', x: 1, y: 2 }), slime({ id: 'slime-01', x: 0, y: 1 })],
      enemyAI: { code: `let n = 0;\nfunction onTurn() {\n  n++;\n  attack(getEnemies()[0]);\n}` }, enemyAp: 2, maxTurns: 1,
    });
    const e = stepsOf(t, 'enemy');
    expect(e.map((s) => s.unitId)).toEqual(['slime-01', 'slime-01', 'slime-02', 'slime-02']);
    expect(e[0]?.line).toBe(4);
  });

  it('opponentActionPointsPerTurn 覆寫敵方 AP', () => {
    const t = battle(`function onTurn() {}`, { units: [knight({ x: 0, y: 2, hp: 99 }), slime({ x: 1, y: 2 })], enemyAI: { builtin: 'chaser' }, maxTurns: 1, enemyAp: 1 }, { opponentActionPointsPerTurn: 3 });
    expect(stepsOf(t, 'enemy')).toHaveLength(3);
  });

  it('敵方程式出錯：記錄 error 步驟，該敵人不再行動，戰鬥繼續', () => {
    const t = battle(`function onTurn() {}`, {
      units: [knight({ x: 0, y: 2, hp: 99 }), slime({ x: 1, y: 2 })], maxTurns: 3,
    }, { opponentCode: `function onTurn() { nope(); }` });
    const errs = stepsOf(t, 'error');
    expect(errs).toHaveLength(1);
    expect(errs[0]?.raw).toMatch(/^\[enemy slime-01\] ReferenceError: nope is not defined/);
    expect(t.result.outcome).toBe('draw');
  });

  it('敵方程式語法錯誤：記錄一次 error，敵人全部閒置', () => {
    const t = battle(`function onTurn() {}`, { maxTurns: 2 }, { opponentCode: `function onTurn( {` });
    expect(stepsOf(t, 'error')).toHaveLength(1);
    expect(stepsOf(t, 'enemy')).toHaveLength(0);
  });

  it('非學生的 player 隊伍單位不行動（視為友軍，getAllies 可見）', () => {
    const ally = unit({ id: 'ally-01', team: 'player', x: 0, y: 0 });
    const t = battle(`function onTurn() { log(getAllies().map(a => a.id).join()); }`, { units: [knight(), ally, slime()], maxTurns: 1 });
    expect(stepsOf(t, 'log')[0]?.text).toBe('ally-01');
  });
});
