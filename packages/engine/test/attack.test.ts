import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../src';
import { actions, battle, knight, slime, stepsOf, unit } from './helpers';

const ally = unit({ id: 'ally-01', name: '同伴', team: 'player', x: 1, y: 1, hp: 10 });
const near = { units: [knight({ x: 5, y: 2 }), slime({ x: 6, y: 2 }), slime({ id: 'slime-02', name: '黃巾兵二號', x: 7, y: 4, hp: 30 }), ally] };

describe('attack 規則', () => {
  it('打友軍 → INVALID_TARGET；打自己、打不存在的 id → INVALID_TARGET；都不花 AP', () => {
    const t = battle(`function onTurn() { attack('ally-01'); attack('knight-01'); attack('ghost-99'); attack(); attack(getAllies()[0]); }`, { ...near, maxTurns: 1 }, { actionPointsPerTurn: 1 });
    const a = actions(t);
    expect(a).toHaveLength(5);
    for (const s of a) expect(s.result).toMatchObject({ ok: false, reason: 'INVALID_TARGET', apSpent: 0 });
    expect(a[0]?.result.message).toContain('友軍');
  });

  it('打已陣亡目標 → TARGET_DEAD、不花 AP', () => {
    const t = battle(
      `function onTurn() { const e = getEnemies()[0]; attack(e); const r = attack(e); log(r.reason); }`,
      { units: [knight({ x: 5, y: 2, atk: 99 }), slime({ x: 6, y: 2 }), slime({ id: 'slime-02', x: 7, y: 4 })] },
      { actionPointsPerTurn: 3, limits: {} },
    );
    const a = actions(t);
    expect(a[0]?.result.ok).toBe(true);
    expect(a[1]?.result).toMatchObject({ ok: false, reason: 'TARGET_DEAD', apSpent: 0 });
    expect(a[1]?.result.message).toContain('陣亡');
  });

  it('射程外 → OUT_OF_RANGE，訊息帶距離與射程、不花 AP', () => {
    const t = battle(`function onTurn() { attack('slime-01'); }`, { units: [knight({ x: 0, y: 2 }), slime({ x: 3, y: 2 })], maxTurns: 1 });
    const a = actions(t)[0];
    expect(a?.result).toMatchObject({ ok: false, reason: 'OUT_OF_RANGE', apSpent: 0 });
    expect(a?.result.message).toBe('黃巾兵不在攻擊範圍內（距離 3，射程 1）');
  });

  it('失敗不扣 AP（getAP 在失敗後不變）', () => {
    const t = battle(
      `function onTurn() { attack('slime-01'); log(getAP()); moveTo(0, 2); log(getAP()); moveTo(99, 99); log(getAP()); }`,
      { units: [knight({ x: 0, y: 2 }), slime({ x: 5, y: 2 })], maxTurns: 1 },
      { actionPointsPerTurn: 2 },
    );
    expect(stepsOf(t, 'log').map((l) => l.text)).toEqual(['2', '2', '2']);
  });

  it('成功的行動各扣 1 AP，AP 用完回 NO_AP（本來會成功的攻擊）', () => {
    const t = battle(`function onTurn() { attack('slime-01'); attack('slime-01'); }`, { units: [knight({ x: 0, y: 2, atk: 1 }), slime({ x: 1, y: 2, hp: 99 })], maxTurns: 1 }, { actionPointsPerTurn: 1 });
    const a = actions(t);
    expect(a[0]?.result).toMatchObject({ ok: true, apSpent: 1 });
    expect(a[1]?.result).toMatchObject({ ok: false, reason: 'NO_AP', apSpent: 0 });
  });

  it('攻擊成功：傷害 = atk，敵人 HP 扣除，步驟帶 damage 與 crit:false', () => {
    const t = battle(`function onTurn() { attack(getEnemies()[0]); }`, { units: [knight({ x: 0, y: 2, atk: 4 }), slime({ x: 1, y: 2, hp: 10 })], maxTurns: 1 }, { actionPointsPerTurn: 1 });
    const a = actions(t)[0];
    expect(a).toMatchObject({ damage: 4, crit: false });
    expect(a?.units.find((u) => u.id === 'slime-01')).toMatchObject({ hp: 6, alive: true });
  });

  it('擊倒：hp 歸 0、alive:false、訊息提到被擊倒', () => {
    const t = battle(`function onTurn() { attack('slime-01'); }`, { units: [knight({ x: 0, y: 2, atk: 20 }), slime({ x: 1, y: 2, hp: 5 }), slime({ id: 'slime-02', x: 7, y: 4 })], maxTurns: 1 });
    const a = actions(t)[0];
    expect(a?.units.find((u) => u.id === 'slime-01')).toMatchObject({ hp: 0, alive: false });
    expect(a?.result.message).toContain('被擊倒');
  });

  it('attack 可傳 id 字串或 UnitView；步驟的 args 統一記成 id', () => {
    const t = battle(`function onTurn() { attack('slime-01'); attack(getEnemies()[0]); }`, { units: [knight({ x: 0, y: 2, atk: 1 }), slime({ x: 1, y: 2, hp: 99 })], maxTurns: 1 }, { actionPointsPerTurn: 2 });
    expect(actions(t).map((a) => a.action.args)).toEqual([['slime-01'], ['slime-01']]);
  });

  it('學生改 getSelf()／getEnemies() 的回傳值不會影響戰場（深拷貝）', () => {
    const t = battle(
      `function onTurn() { const e = getEnemies()[0]; e.hp = 0; e.alive = false; e.x = 99; getSelf().atk = 999; attack('slime-01'); }`,
      { units: [knight({ x: 0, y: 2, atk: 2 }), slime({ x: 1, y: 2, hp: 10 })], maxTurns: 1 },
    );
    expect(actions(t)[0]).toMatchObject({ damage: 2, result: { ok: true } });
  });
});

describe('暴擊（mulberry32(seed)）', () => {
  const crit = (chance: number) => ({ chance, multiplier: 2 });
  const hit = (c: number, seed: number, atk = 3) =>
    battle(`function onTurn() { attack('slime-01'); }`, { units: [knight({ x: 0, y: 2, atk }), slime({ x: 1, y: 2, hp: 99 })], maxTurns: 1, crit: crit(c) }, { seed, actionPointsPerTurn: 1 });

  it('chance 1 一定暴擊、傷害 = floor(atk × multiplier)', () => {
    expect(actions(hit(1, 5, 3))[0]).toMatchObject({ damage: 6, crit: true });
    const t = battle(`function onTurn() { attack('slime-01'); }`, { units: [knight({ x: 0, y: 2, atk: 3 }), slime({ x: 1, y: 2, hp: 99 })], maxTurns: 1, crit: { chance: 1, multiplier: 1.5 } });
    expect(actions(t)[0]?.damage).toBe(4); // floor(4.5)
  });

  it('chance 0 絕不暴擊', () => {
    expect(actions(hit(0, 5))[0]).toMatchObject({ damage: 3, crit: false });
  });

  it('是否暴擊 = mulberry32(seed) 的第 n 個亂數 < chance（雙方的成功攻擊共用同一串亂數）', () => {
    const seed = 12345;
    const rand = mulberry32(seed);
    const expected = Array.from({ length: 6 }, () => rand() < 0.5);
    const t = battle(
      `function onTurn() { attack('slime-01'); }`,
      { units: [knight({ x: 0, y: 2, atk: 1, hp: 999 }), slime({ x: 1, y: 2, hp: 999, atk: 1 })], enemyAI: { builtin: 'chaser' }, maxTurns: 3, crit: crit(0.5) },
      { seed, actionPointsPerTurn: 1 },
    );
    const atk = t.steps.filter((s) => (s.kind === 'action' || s.kind === 'enemy') && s.damage !== undefined);
    expect(atk).toHaveLength(6); // 3 回合 × (學生 1 + 敵方 1)
    expect(atk.map((s) => ('crit' in s ? s.crit : undefined))).toEqual(expected);
  });

  it('沒有 crit 規則就不消耗亂數（不影響結果）', () => {
    const t = battle(`function onTurn() { attack('slime-01'); }`, { units: [knight({ x: 0, y: 2 }), slime({ x: 1, y: 2, hp: 99 })], maxTurns: 1 });
    expect(actions(t)[0]).toMatchObject({ damage: 4, crit: false });
  });
});
