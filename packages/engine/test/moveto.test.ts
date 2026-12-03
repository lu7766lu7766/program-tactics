import { describe, expect, it } from 'vitest';
import { actions, battle, knight, slime, unit } from './helpers';

/** 讓騎兵在第 1 回合執行 body（一次 onTurn），回傳所有 action 步驟 */
function move(body: string, opts: Parameters<typeof battle>[1] = {}, ap = 3) {
  const t = battle(`function onTurn() { ${body} }`, { maxTurns: 1, ...opts }, { actionPointsPerTurn: ap });
  return { t, acts: actions(t), final: t.steps.length ? [...t.steps].reverse().find((s) => s.kind === 'action') : undefined };
}

describe('moveTo 邊界情況', () => {
  it('正常移動：走到目的地，花 1 AP、沒有 reason', () => {
    const { acts } = move('moveTo(2, 2);');
    expect(acts[0]?.result).toMatchObject({ ok: true, apSpent: 1 });
    expect(acts[0]?.result.reason).toBeUndefined();
    expect(acts[0]?.units.find((u) => u.id === 'knight-01')).toMatchObject({ x: 2, y: 2 });
  });

  it('步數用完還沒到：ok:true、沒有 reason，停在 move 格處', () => {
    const { acts } = move('moveTo(7, 2);', {}, 1);
    expect(acts[0]?.result).toMatchObject({ ok: true, apSpent: 1 });
    expect(acts[0]?.result.reason).toBeUndefined();
    expect(acts[0]?.units.find((u) => u.id === 'knight-01')).toMatchObject({ x: 3, y: 2 }); // move = 3
  });

  it('部分移動被擋：走了 ≥1 格 → ok:true、reason BLOCKED、花 1 AP', () => {
    const { acts } = move('moveTo(5, 2);', { obstacles: [{ x: 2, y: 2 }] }, 1);
    expect(acts[0]?.result).toMatchObject({ ok: true, reason: 'BLOCKED', apSpent: 1 });
    expect(acts[0]?.units.find((u) => u.id === 'knight-01')).toMatchObject({ x: 1, y: 2 });
  });

  it('完全被擋：一格都沒走 → ok:false、reason BLOCKED、不花 AP、位置不變', () => {
    const { acts } = move('moveTo(5, 2); moveTo(5, 2);', { obstacles: [{ x: 1, y: 2 }] }, 2);
    for (const a of acts) {
      expect(a.result).toMatchObject({ ok: false, reason: 'BLOCKED', apSpent: 0 });
      expect(a.units.find((u) => u.id === 'knight-01')).toMatchObject({ x: 0, y: 2 });
    }
    expect(acts).toHaveLength(2); // 失敗不花 AP，所以第二次還有 AP 可以呼叫
  });

  it('被其他存活單位擋住也算 BLOCKED（走到敵人旁邊停下）', () => {
    const { acts } = move('moveTo(7, 2);', { units: [knight(), slime({ x: 2, y: 2 })] }, 1);
    expect(acts[0]?.result).toMatchObject({ ok: true, reason: 'BLOCKED' });
    expect(acts[0]?.units.find((u) => u.id === 'knight-01')).toMatchObject({ x: 1, y: 2 });
  });

  it('陣亡單位不擋路', () => {
    const t = battle(
      `function onTurn() { attack('slime-01'); moveTo(3, 2); }`,
      { units: [knight({ x: 1, y: 2, atk: 99 }), slime({ x: 2, y: 2 }), slime({ id: 'slime-02', x: 7, y: 4 })] },
      { actionPointsPerTurn: 2 },
    );
    const a = actions(t);
    expect(a[1]?.result).toMatchObject({ ok: true, apSpent: 1 });
    expect(a[1]?.units.find((u) => u.id === 'knight-01')).toMatchObject({ x: 3, y: 2 });
  });

  it('出界 → OUT_OF_BOARD、不花 AP（四個方向）', () => {
    const { acts } = move('moveTo(8, 2); moveTo(0, 5); moveTo(-1, 2); moveTo(0, -1);', {}, 1);
    expect(acts).toHaveLength(4);
    for (const a of acts) expect(a.result).toMatchObject({ ok: false, reason: 'OUT_OF_BOARD', apSpent: 0 });
  });

  it('已在目的地 → NO_MOVE、不花 AP', () => {
    const { acts } = move('moveTo(0, 2);', {}, 1);
    expect(acts[0]?.result).toMatchObject({ ok: false, reason: 'NO_MOVE', apSpent: 0 });
  });

  it('非整數／非數字參數 → INVALID_ARGUMENT、不花 AP', () => {
    const { acts } = move(`moveTo(1.5, 2); moveTo('1', 2); moveTo(NaN, 2); moveTo(undefined, 2); moveTo(1);`, {}, 1);
    expect(acts).toHaveLength(5);
    for (const a of acts) expect(a.result).toMatchObject({ ok: false, reason: 'INVALID_ARGUMENT', apSpent: 0 });
    expect(acts[0]?.action.args).toEqual([1.5, 2]);
    expect(acts[1]?.action.args).toEqual(['1', 2]);
    expect(acts[2]?.action.args).toEqual([{ $special: 'NaN' }, 2]);
  });

  it('路徑先走 x 軸再走 y 軸，不換軸：x 軸路徑被擋就是被擋（即使先走 y 軸能通）', () => {
    // 騎兵 (0,0) → 目的地 (2,2)，x 軸第一格 (1,0) 是障礙物
    const { acts } = move('moveTo(2, 2);', { units: [knight({ x: 0, y: 0 }), slime()], obstacles: [{ x: 1, y: 0 }] }, 1);
    expect(acts[0]?.result).toMatchObject({ ok: false, reason: 'BLOCKED', apSpent: 0 });
  });

  it('x 軸走完才走 y 軸', () => {
    const { acts } = move('moveTo(2, 2);', { units: [knight({ x: 0, y: 0, move: 3 }), slime()] }, 1);
    // 3 步：(1,0) → (2,0) → (2,1)
    expect(acts[0]?.units.find((u) => u.id === 'knight-01')).toMatchObject({ x: 2, y: 1 });
  });

  it('沒有 AP 時，本來會成功的移動回 NO_AP（位置不變）', () => {
    const { acts } = move('moveTo(1, 2); moveTo(2, 2);', {}, 1);
    expect(acts[1]?.result).toMatchObject({ ok: false, reason: 'NO_AP', apSpent: 0 });
    expect(acts[1]?.units.find((u) => u.id === 'knight-01')).toMatchObject({ x: 1, y: 2 });
  });

  it('moveTo 回傳值就是 ActionResult，含中文 message', () => {
    const t = battle(`function onTurn() { const r = moveTo(1, 2); log(r.ok, r.apSpent, r.message); }`, { maxTurns: 1 });
    const log = t.steps.find((s) => s.kind === 'log');
    expect(log && 'text' in log ? log.text : '').toBe('true 1 騎兵移動到 (1, 2)');
  });

  it('移動力 0 的單位：NO_MOVE', () => {
    const { acts } = move('moveTo(3, 2);', { units: [knight({ move: 0 }), slime()] }, 1);
    expect(acts[0]?.result).toMatchObject({ ok: false, reason: 'NO_MOVE', apSpent: 0 });
  });
});

describe('reach 勝利條件', () => {
  it('走到目標格立刻獲勝，不再續呼 onTurn', () => {
    const t = battle(
      `function onTurn() { log('called'); moveTo(3, 2); }`,
      { win: { type: 'reach', x: 3, y: 2 }, units: [knight(), unit({ id: 'x-01', team: 'enemy', x: 7, y: 4 })] },
    );
    expect(t.result.outcome).toBe('win');
    expect(t.steps.filter((s) => s.kind === 'log')).toHaveLength(1);
    expect(t.result.reason).toContain('(3, 2)');
  });
});
