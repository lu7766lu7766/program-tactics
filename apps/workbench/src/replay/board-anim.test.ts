/** 戰場動畫時間軸：移動路徑（先 x 後 y）、攻擊前衝、受傷、倒下；動畫結束等於靜態畫面。 */
import type { Trace, TraceStep, UnitState } from '@pt/contracts';
import { describe, expect, it } from 'vitest';
import { buildDemoTrace } from '../pages/demo-trace';
import {
  DEAD_ALPHA,
  DEAD_SINK,
  DEATH_DELAY,
  DEATH_MS,
  FLOAT_MS,
  HIT_AT,
  LUNGE_DIST,
  LUNGE_MS,
  STEP_MS,
  buildTransition,
  defaultFacing,
  movePath,
  staticScene,
  type UnitVisual,
} from './board-anim';
import { ReplayModel } from './replay-model';

const unit = (id: string, team: 'player' | 'enemy', x: number, y: number, hp = 10, extra: Partial<UnitState> = {}): UnitState => ({
  id,
  name: id,
  team,
  hp,
  maxHp: 10,
  atk: 3,
  range: 1,
  move: 3,
  x,
  y,
  alive: hp > 0,
  ...extra,
});

function modelWith(before: UnitState[], steps: Array<Omit<Extract<TraceStep, { kind: 'action' }>, 'seq' | 'turn' | 'line' | 'kind'> & { kind?: 'action' | 'enemy' }>): ReplayModel {
  const trace: Trace = {
    schemaVersion: 1,
    levelId: 't',
    difficulty: 'normal',
    seed: 1,
    actionPointsPerTurn: 2,
    code: '',
    initial: { turn: 1, board: { width: 7, height: 5, obstacles: [] }, units: before },
    steps: steps.map((s, i) => ({ ...s, kind: s.kind ?? 'action', seq: i, turn: 1, line: 1 }) as TraceStep),
    truncated: false,
    result: { outcome: 'win', turns: 1, reason: '' },
  };
  return new ReplayModel(trace);
}
const ok = { ok: true, message: '', apSpent: 1 as const };
const get = (m: Map<string, UnitVisual>, id: string): UnitVisual => m.get(id) as UnitVisual;

describe('movePath：引擎的 moveTo 路徑先沿 x、再沿 y', () => {
  it('(0,0)→(2,1)：經過 (1,0)、(2,0)，最後才往下', () => {
    expect(movePath({ x: 0, y: 0 }, { x: 2, y: 1 })).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 0 },
      { x: 2, y: 1 },
    ]);
  });
  it('往左上走：先往左、再往上', () => {
    expect(movePath({ x: 4, y: 3 }, { x: 2, y: 1 }).map((p) => `${p.x},${p.y}`)).toEqual(['4,3', '3,3', '2,3', '2,2', '2,1']);
  });
  it('原地不動只有起點；只走 y 方向也可以', () => {
    expect(movePath({ x: 1, y: 1 }, { x: 1, y: 1 })).toHaveLength(1);
    expect(movePath({ x: 1, y: 1 }, { x: 1, y: 3 }).map((p) => p.y)).toEqual([1, 2, 3]);
  });
});

describe('面向', () => {
  it('朝最近的活著的敵人；同一欄或沒有敵人就用陣營預設（我方右、敵方左）', () => {
    const me = unit('knight-01', 'player', 3, 2);
    expect(defaultFacing(me, [me, unit('slime-01', 'enemy', 1, 2)])).toBe(-1);
    expect(defaultFacing(me, [me, unit('slime-01', 'enemy', 6, 2)])).toBe(1);
    expect(defaultFacing(me, [me, unit('slime-01', 'enemy', 3, 4)])).toBe(1);
    expect(defaultFacing(me, [me])).toBe(1);
    const foe = unit('slime-01', 'enemy', 3, 4);
    expect(defaultFacing(foe, [foe])).toBe(-1);
    // 最近的是左邊那隻
    expect(defaultFacing(me, [me, unit('a', 'enemy', 0, 2), unit('b', 'enemy', 6, 4)])).toBe(-1);
    // 倒下的敵人不算
    expect(defaultFacing(me, [me, unit('a', 'enemy', 0, 2, 0)])).toBe(1);
  });
});

describe('移動動畫：一格一格滑過去，每格 180ms，上下彈跳', () => {
  const hero = unit('knight-01', 'player', 0, 0);
  const foe = unit('slime-01', 'enemy', 6, 4);
  const model = modelWith([hero, foe], [{ unitId: 'knight-01', action: { type: 'moveTo', args: [2, 1] }, result: ok, units: [{ ...hero, x: 2, y: 1 }, foe] }]);
  const tr = buildTransition(model.frame(0).units, model.frame(1));

  it('總長 = 格數 × 180ms', () => {
    expect(tr?.duration).toBe(3 * STEP_MS);
  });
  it('中間格依「先 x 後 y」：t=0 在 (0,0)、第 1 格結束在 (1,0)、第 2 格結束在 (2,0)、最後才是 (2,1)', () => {
    const at = (t: number) => get(tr!.sample(t).visuals, 'knight-01');
    expect([at(0).x, at(0).y]).toEqual([0, 0]);
    expect([at(STEP_MS * 0.5).x, at(STEP_MS * 0.5).y]).toEqual([0.5, 0]);
    expect([at(STEP_MS).x, at(STEP_MS).y]).toEqual([1, 0]);
    expect([at(STEP_MS * 1.5).x, at(STEP_MS * 1.5).y]).toEqual([1.5, 0]);
    expect([at(STEP_MS * 2).x, at(STEP_MS * 2).y]).toEqual([2, 0]);
    const last = at(STEP_MS * 2.5);
    expect([last.x, last.y]).toEqual([2, 0.5]);
    expect(at(STEP_MS * 3)).toMatchObject({ x: 2, y: 1 });
  });
  it('走路時上下彈跳：格中間最高、格交界貼地', () => {
    const at = (t: number) => get(tr!.sample(t).visuals, 'knight-01');
    expect(at(0).hop).toBeCloseTo(0);
    expect(at(STEP_MS * 0.5).hop).toBeGreaterThan(0.05);
    expect(at(STEP_MS).hop).toBeCloseTo(0, 5);
    expect(at(STEP_MS * 1.5).hop).toBeGreaterThan(0.05);
  });
  it('朝移動方向：往右走面向右，換成往下走（dx=0）就維持原本的面向', () => {
    const at = (t: number) => get(tr!.sample(t).visuals, 'knight-01');
    expect(at(STEP_MS * 0.5).facing).toBe(1);
    expect(at(STEP_MS * 2.5).facing).toBe(get(staticScene(model.frame(1).units, []).visuals, 'knight-01').facing);
  });
  it('其他單位不動；動畫結束的畫面等於靜態畫面', () => {
    expect(get(tr!.sample(100).visuals, 'slime-01')).toEqual(get(staticScene(model.frame(1).units, []).visuals, 'slime-01'));
    expect(tr!.sample(tr!.duration)).toEqual(staticScene(model.frame(1).units, []));
    expect(tr!.sample(tr!.duration + 5000)).toEqual(staticScene(model.frame(1).units, []));
  });
  it('往左走時面向左', () => {
    const m = modelWith([unit('k', 'player', 3, 0), foe], [{ unitId: 'k', action: { type: 'moveTo', args: [1, 0] }, result: ok, units: [unit('k', 'player', 1, 0), foe] }]);
    const t = buildTransition(m.frame(0).units, m.frame(1));
    expect(get(t!.sample(10).visuals, 'k').facing).toBe(-1);
  });
});

describe('攻擊動畫：前衝約 1/4 格再回來、出手瞬間目標受傷', () => {
  const hero = unit('knight-01', 'player', 2, 1);
  const foe = unit('slime-01', 'enemy', 4, 1, 10);
  const hit = (hp: number, crit = false) =>
    modelWith([hero, foe], [{ unitId: 'knight-01', action: { type: 'attack', args: ['slime-01'] }, result: ok, damage: 10 - hp, crit, units: [hero, { ...foe, hp, alive: hp > 0 }] }]);

  it('攻擊者朝目標前衝，最遠 1/4 格，300ms 後回到原位；前衝期間切到 attack 圖', () => {
    const m = hit(6);
    const tr = buildTransition(m.frame(0).units, m.frame(1))!;
    const a = (t: number) => get(tr.sample(t).visuals, 'knight-01');
    expect(a(0).offX).toBeCloseTo(0);
    expect(a(LUNGE_MS / 2).offX).toBeCloseTo(LUNGE_DIST, 5);
    expect(a(LUNGE_MS / 2).offY).toBeCloseTo(0);
    expect(a(LUNGE_MS / 2).pose).toBe('attack');
    expect(a(10).pose).toBe('idle');
    expect(a(LUNGE_MS - 1).offX).toBeLessThan(0.01);
    expect(a(LUNGE_MS + 50).offX).toBe(0);
    expect(a(LUNGE_MS / 2).facing).toBe(1);
  });
  it('朝上下方向的目標也會朝目標前衝', () => {
    const below = unit('slime-01', 'enemy', 2, 3, 10);
    const m = modelWith([hero, below], [{ unitId: 'knight-01', action: { type: 'attack', args: ['slime-01'] }, result: ok, damage: 4, units: [hero, { ...below, hp: 6 }] }]);
    const tr = buildTransition(m.frame(0).units, m.frame(1))!;
    const v = get(tr.sample(LUNGE_MS / 2).visuals, 'knight-01');
    expect(v.offX).toBeCloseTo(0);
    expect(v.offY).toBeCloseTo(LUNGE_DIST, 5);
  });
  it('出手前目標血量不變；出手後閃白、血條平滑減少、飄出傷害數字', () => {
    const m = hit(6);
    const tr = buildTransition(m.frame(0).units, m.frame(1))!;
    const t = (ms: number) => tr.sample(ms);
    expect(get(t(HIT_AT - 1).visuals, 'slime-01')).toMatchObject({ hp: 10, flash: 0 });
    expect(t(HIT_AT - 1).floaters).toEqual([]);
    const mid = get(t(HIT_AT + 100).visuals, 'slime-01');
    expect(mid.flash).toBeGreaterThan(0.3);
    expect(mid.hp).toBeLessThan(10);
    expect(mid.hp).toBeGreaterThan(6); // 平滑：還沒扣完
    expect(get(t(HIT_AT + 5000).visuals, 'slime-01').hp).toBe(6);
    const f = t(HIT_AT + 100).floaters;
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ unitId: 'slime-01', amount: 4, crit: false });
    expect(f[0]!.progress).toBeGreaterThan(0);
    expect(f[0]!.progress).toBeLessThan(1);
    expect(t(HIT_AT + FLOAT_MS).floaters[0]!.progress).toBe(1);
    expect(tr.duration).toBe(HIT_AT + FLOAT_MS);
  });
  it('血條只會單調遞減', () => {
    const tr = buildTransition(hit(2).frame(0).units, hit(2).frame(1))!;
    let prev = 10;
    for (let ms = 0; ms <= tr.duration; ms += 10) {
      const hp = get(tr.sample(ms).visuals, 'slime-01').hp;
      expect(hp).toBeLessThanOrEqual(prev + 1e-9);
      prev = hp;
    }
    expect(prev).toBe(2);
  });
  it('暴擊：浮字標記 crit，閃白比較久', () => {
    const normal = buildTransition(hit(6).frame(0).units, hit(6).frame(1))!;
    const crit = buildTransition(hit(6, true).frame(0).units, hit(6, true).frame(1))!;
    expect(crit.sample(HIT_AT + 50).floaters[0]!.crit).toBe(true);
    expect(get(crit.sample(HIT_AT + 200).visuals, 'slime-01').flash).toBeGreaterThan(get(normal.sample(HIT_AT + 200).visuals, 'slime-01').flash);
  });
  it('倒下：先扣血、再淡出並往下沉，最後留下淡化殘影（和靜態畫面一致）', () => {
    const m = hit(0);
    const tr = buildTransition(m.frame(0).units, m.frame(1))!;
    expect(tr.duration).toBe(HIT_AT + DEATH_DELAY + DEATH_MS);
    const beforeDeath = get(tr.sample(HIT_AT + 10).visuals, 'slime-01');
    expect(beforeDeath).toMatchObject({ alive: true, alpha: 1, sink: 0 });
    const mid = get(tr.sample(HIT_AT + DEATH_DELAY + DEATH_MS / 2).visuals, 'slime-01');
    expect(mid.alpha).toBeLessThan(1);
    expect(mid.alpha).toBeGreaterThan(DEAD_ALPHA);
    expect(mid.sink).toBeGreaterThan(0);
    expect(mid.sink).toBeLessThan(DEAD_SINK);
    const end = get(tr.sample(tr.duration).visuals, 'slime-01');
    expect(end).toMatchObject({ alive: false, alpha: DEAD_ALPHA, sink: DEAD_SINK, hp: 0 });
    expect(tr.sample(tr.duration)).toEqual(staticScene(m.frame(1).units, m.frame(1).damage));
  });
  it('攻擊的目標參數也可以是帶 id 的物件', () => {
    const m = modelWith([hero, foe], [{ unitId: 'knight-01', action: { type: 'attack', args: [{ id: 'slime-01' }] }, result: ok, damage: 3, units: [hero, { ...foe, hp: 7 }] }]);
    const tr = buildTransition(m.frame(0).units, m.frame(1))!;
    expect(get(tr.sample(LUNGE_MS / 2).visuals, 'knight-01').offX).toBeCloseTo(LUNGE_DIST, 5);
  });
  it('敵方的攻擊（enemy 步驟）同樣有動畫，且敵人面向我方（左）', () => {
    const m = modelWith([hero, foe], [{ kind: 'enemy', unitId: 'slime-01', action: { type: 'attack', args: ['knight-01'] }, result: ok, damage: 3, units: [{ ...hero, hp: 7 }, foe] }]);
    const tr = buildTransition(m.frame(0).units, m.frame(1))!;
    const v = get(tr.sample(LUNGE_MS / 2).visuals, 'slime-01');
    expect(v.facing).toBe(-1);
    expect(v.offX).toBeCloseTo(-LUNGE_DIST, 5);
  });
});

describe('不需要動畫的步驟回 null（直接切換）', () => {
  const m = new ReplayModel(buildDemoTrace());
  it('第 0 格、exec 步驟都沒有動畫', () => {
    expect(buildTransition(m.frame(0).units, m.frame(0))).toBeNull();
    const execIdx = m.frames.findIndex((f) => f.step?.kind === 'exec');
    expect(buildTransition(m.frame(execIdx - 1).units, m.frame(execIdx))).toBeNull();
  });
  it('失敗的行動（result.ok = false）與沒有移動的 moveTo 沒有動畫', () => {
    const hero = unit('knight-01', 'player', 0, 0);
    const failed = modelWith([hero], [{ unitId: 'knight-01', action: { type: 'moveTo', args: [3, 3] }, result: { ok: false, message: '被擋住', apSpent: 0 }, units: [hero] }]);
    expect(buildTransition(failed.frame(0).units, failed.frame(1))).toBeNull();
    const stay = modelWith([hero], [{ unitId: 'knight-01', action: { type: 'moveTo', args: [0, 0] }, result: ok, units: [hero] }]);
    expect(buildTransition(stay.frame(0).units, stay.frame(1))).toBeNull();
  });
  it('登入頁示範的每個 action／enemy 步驟都有動畫，且結束時等於靜態畫面', () => {
    const acts = m.frames.filter((f) => f.step && (f.step.kind === 'action' || f.step.kind === 'enemy'));
    expect(acts).toHaveLength(7);
    for (const f of acts) {
      const tr = buildTransition(m.frame(f.index - 1).units, f);
      expect(tr).not.toBeNull();
      expect(tr!.sample(tr!.duration)).toEqual(staticScene(f.units, f.damage));
    }
  });
});
