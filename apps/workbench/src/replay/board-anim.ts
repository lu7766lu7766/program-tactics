/**
 * 戰場動畫的時間軸（純函式、無 DOM，所有時間單位 ms、所有位置單位「格」）。
 *
 * 一個 action／enemy 步驟對應一段 Transition：
 *  - moveTo：依引擎的路徑規則（先沿 x、再沿 y）一格一格走，每格 STEP_MS，同時上下彈跳。
 *  - attack：攻擊者朝目標前衝 1/4 格再回來（LUNGE_MS），中途切到 attack 圖；
 *    出手瞬間（HIT_AT）目標閃白、飄傷害浮字、血條平滑減少；被打倒的目標淡出並下沉。
 * `sample(t)` 回傳 t 時刻每個單位的外觀；t ≥ duration 時等於靜態畫面（staticScene），所以動畫結束不會跳一下。
 */

import type { Point, UnitState } from '@pt/contracts';
import type { DamageEvent, ReplayFrame } from './replay-model';

export const STEP_MS = 180;
export const LUNGE_MS = 300;
export const LUNGE_DIST = 0.25;
export const HOP_HEIGHT = 0.09;
/** 出手瞬間：攻擊者衝到最前面、目標受擊 */
export const HIT_AT = 150;
export const FLASH_MS = 240;
export const HP_MS = 320;
export const FLOAT_MS = 550;
export const DEATH_DELAY = 260;
export const DEATH_MS = 420;
/** 倒下後保留的淡化殘影 */
export const DEAD_ALPHA = 0.4;
export const DEAD_SINK = 0.1;

export interface UnitVisual {
  /** 格座標（可以是小數：走到一半） */
  x: number;
  y: number;
  hp: number;
  /** 還要不要畫血條、用活著的樣子畫（倒下動畫期間仍為 true） */
  alive: boolean;
  alpha: number;
  /** 往下沉多少格 */
  sink: number;
  /** 攻擊前衝的位移（格） */
  offX: number;
  offY: number;
  /** 走路彈跳（往上多少格） */
  hop: number;
  /** 受擊閃白強度 0..1 */
  flash: number;
  pose: 'idle' | 'attack';
  /** 1 = 面向右、-1 = 面向左 */
  facing: 1 | -1;
}

export interface Floater {
  unitId: string;
  amount: number;
  crit: boolean;
  /** 0..1；1 = 停在定位（靜態畫面就是這個樣子） */
  progress: number;
}

export interface Scene {
  visuals: Map<string, UnitVisual>;
  floaters: Floater[];
}

export interface Transition {
  /** 整段動畫長度（ms） */
  duration: number;
  sample(t: number): Scene;
}

export const easeOut = (p: number): number => 1 - (1 - p) * (1 - p);
const clamp01 = (p: number): number => (p < 0 ? 0 : p > 1 ? 1 : p);
const lerp = (a: number, b: number, p: number): number => a + (b - a) * p;

/** 引擎 moveTo 的路徑：先沿 x、再沿 y，一格一格走（含起點與終點） */
export function movePath(from: Point, to: Point): Point[] {
  const out: Point[] = [{ x: from.x, y: from.y }];
  let { x, y } = from;
  const sx = Math.sign(to.x - x);
  while (x !== to.x) {
    x += sx;
    out.push({ x, y });
  }
  const sy = Math.sign(to.y - y);
  while (y !== to.y) {
    y += sy;
    out.push({ x, y });
  }
  return out;
}

/** 面向：朝最近的活著的敵人；同一欄（或沒有敵人）就用陣營預設（我方向右、敵方向左） */
export function defaultFacing(u: UnitState, units: readonly UnitState[]): 1 | -1 {
  let best: UnitState | null = null;
  let bestD = Infinity;
  if (u.alive) {
    for (const o of units) {
      if (!o.alive || o.team === u.team) continue;
      const d = Math.abs(o.x - u.x) + Math.abs(o.y - u.y);
      if (d < bestD) {
        bestD = d;
        best = o;
      }
    }
  }
  if (best && best.x !== u.x) return best.x > u.x ? 1 : -1;
  return u.team === 'player' ? 1 : -1;
}

export function staticVisual(u: UnitState, units: readonly UnitState[]): UnitVisual {
  return {
    x: u.x,
    y: u.y,
    hp: u.hp,
    alive: u.alive,
    alpha: u.alive ? 1 : DEAD_ALPHA,
    sink: u.alive ? 0 : DEAD_SINK,
    offX: 0,
    offY: 0,
    hop: 0,
    flash: 0,
    pose: 'idle',
    facing: defaultFacing(u, units),
  };
}

export function staticVisuals(units: readonly UnitState[]): Map<string, UnitVisual> {
  const m = new Map<string, UnitVisual>();
  for (const u of units) m.set(u.id, staticVisual(u, units));
  return m;
}

export function staticFloaters(damage: readonly DamageEvent[]): Floater[] {
  return damage.map((d) => ({ unitId: d.unitId, amount: d.amount, crit: d.crit, progress: 1 }));
}

export function staticScene(units: readonly UnitState[], damage: readonly DamageEvent[]): Scene {
  return { visuals: staticVisuals(units), floaters: staticFloaters(damage) };
}

/** 攻擊目標：優先用 attack 的第一個參數（單位 id 或帶 id 的物件），否則取這一步受傷的單位 */
function attackTargetId(args: readonly unknown[], damage: readonly DamageEvent[]): string | null {
  const a = args[0];
  if (typeof a === 'string') return a;
  if (a && typeof a === 'object' && typeof (a as { id?: unknown }).id === 'string') return (a as { id: string }).id;
  return damage[0]?.unitId ?? null;
}

/**
 * 從「這一步之前」的單位狀態（before）到 frame 這一格，建出動畫。
 * 不是成功的 action／enemy 步驟（exec、log、失敗的行動、沒移動的 moveTo）回 null——沒東西可演，直接切換。
 */
export function buildTransition(before: readonly UnitState[], frame: ReplayFrame): Transition | null {
  const step = frame.step;
  if (!step || (step.kind !== 'action' && step.kind !== 'enemy') || !step.result.ok) return null;
  const after = frame.units;
  const actor = after.find((u) => u.id === step.unitId);
  const actorBefore = before.find((u) => u.id === step.unitId);
  if (!actor || !actorBefore) return null;
  const base = staticVisuals(after);
  const actorBase = base.get(actor.id) as UnitVisual;

  if (step.action.type === 'moveTo') {
    const path = movePath(actorBefore, actor);
    if (path.length < 2) return null;
    const cells = path.length - 1;
    const duration = cells * STEP_MS;
    return {
      duration,
      sample(t) {
        const tt = Math.min(Math.max(t, 0), duration);
        const visuals = new Map(base);
        if (tt >= duration) return { visuals, floaters: [] };
        const seg = Math.min(Math.floor(tt / STEP_MS), cells - 1);
        const p = (tt - seg * STEP_MS) / STEP_MS;
        const a = path[seg] as Point;
        const b = path[seg + 1] as Point;
        const dx = b.x - a.x;
        visuals.set(actor.id, {
          ...actorBase,
          x: lerp(a.x, b.x, p),
          y: lerp(a.y, b.y, p),
          hop: Math.sin(Math.PI * p) * HOP_HEIGHT,
          facing: dx !== 0 ? (dx > 0 ? 1 : -1) : actorBase.facing,
        });
        return { visuals, floaters: [] };
      },
    };
  }

  // attack
  const targetId = attackTargetId(step.action.args, frame.damage);
  const target = targetId ? after.find((u) => u.id === targetId) : undefined;
  let dirX = 0;
  let dirY = 0;
  if (target && (target.x !== actor.x || target.y !== actor.y)) {
    const len = Math.hypot(target.x - actor.x, target.y - actor.y);
    dirX = (target.x - actor.x) / len;
    dirY = (target.y - actor.y) / len;
  } else {
    dirX = actorBase.facing; // 沒有明確目標：朝面向的方向揮一下
  }
  const attackFacing: 1 | -1 = dirX !== 0 ? (dirX > 0 ? 1 : -1) : actorBase.facing;
  const hits = frame.damage.map((d) => {
    const prev = before.find((u) => u.id === d.unitId);
    const now = after.find((u) => u.id === d.unitId);
    return prev && now ? { event: d, prevHp: prev.hp, nowHp: now.hp, killed: prev.alive && !now.alive } : null;
  });
  const hitList = hits.filter((x): x is NonNullable<typeof x> => x !== null);
  const anyKilled = hitList.some((h) => h.killed);
  const duration = Math.max(LUNGE_MS, hitList.length === 0 ? 0 : HIT_AT + (anyKilled ? DEATH_DELAY + DEATH_MS : FLOAT_MS));

  return {
    duration,
    sample(t) {
      const tt = Math.min(Math.max(t, 0), duration);
      const visuals = new Map(base);
      const floaters: Floater[] = [];
      const lunge = Math.sin(Math.PI * clamp01(tt / LUNGE_MS)) * LUNGE_DIST;
      const striking = tt >= LUNGE_MS * 0.2 && tt < LUNGE_MS * 0.8;
      if (tt < LUNGE_MS) {
        visuals.set(actor.id, { ...actorBase, offX: dirX * lunge, offY: dirY * lunge, pose: striking ? 'attack' : 'idle', facing: attackFacing });
      }
      for (const h of hitList) {
        const b = base.get(h.event.unitId) as UnitVisual;
        if (tt < HIT_AT) {
          visuals.set(h.event.unitId, { ...b, hp: h.prevHp, alive: true, alpha: 1, sink: 0 });
          continue;
        }
        const hp = lerp(h.prevHp, h.nowHp, easeOut(clamp01((tt - HIT_AT) / HP_MS)));
        const flash = Math.max(0, 1 - (tt - HIT_AT) / (h.event.crit ? FLASH_MS * 1.4 : FLASH_MS));
        let alive = true;
        let alpha = 1;
        let sink = 0;
        if (h.killed) {
          const dp = easeOut(clamp01((tt - HIT_AT - DEATH_DELAY) / DEATH_MS));
          alpha = lerp(1, DEAD_ALPHA, dp);
          sink = lerp(0, DEAD_SINK, dp);
          alive = dp < 1;
        } else {
          alive = b.alive;
          alpha = b.alpha;
          sink = b.sink;
        }
        visuals.set(h.event.unitId, { ...b, hp, flash, alive, alpha, sink });
        floaters.push({ unitId: h.event.unitId, amount: h.event.amount, crit: h.event.crit, progress: clamp01((tt - HIT_AT) / FLOAT_MS) });
      }
      if (tt >= duration) return { visuals: base, floaters: staticFloaters(frame.damage) };
      return { visuals, floaters };
    },
  };
}
