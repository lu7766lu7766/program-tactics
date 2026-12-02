/**
 * 內建敵方 AI（idle／chaser／kiter／guard）。
 * 這些 AI 與學生程式走同一套行動規則（moveTo 先 x 後 y、同樣的射程），只是直接呼叫引擎而不經過 JS。
 *
 * 目標選擇：最近的存活 player 隊伍單位（曼哈頓距離），距離相同取 id 字典序較小者。
 * 失敗的行動不會被記錄、也不會重試：行動失敗就結束該單位的回合。
 */
import type { BoardSpec, Point, UnitState } from '@pt/contracts';

export interface AiHost {
  readonly board: BoardSpec;
  readonly units: readonly UnitState[];
  /** 該單位剩餘 AP */
  ap(): number;
  /** 戰鬥是否已分出勝負 */
  isOver(): boolean;
  isBlocked(x: number, y: number, self: UnitState): boolean;
  /** 執行並記錄 moveTo；回傳是否成功（成功才會花 AP） */
  move(actor: UnitState, x: number, y: number): boolean;
  attack(actor: UnitState, target: UnitState): boolean;
}

export type BuiltinAi = 'idle' | 'chaser' | 'kiter' | 'guard';

export function manhattan(a: Point, b: Point): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

function nearestTarget(host: AiHost, unit: UnitState): UnitState | undefined {
  let best: UnitState | undefined;
  let bestD = Infinity;
  for (const u of host.units) {
    if (!u.alive || u.team === unit.team) continue;
    const d = manhattan(unit, u);
    if (d < bestD || (d === bestD && best !== undefined && u.id < best.id)) {
      best = u;
      bestD = d;
    }
  }
  return best;
}

/** 沿 moveTo 的固定路徑（先 x 後 y）走最多 maxSteps 格，回傳每一步的座標（遇阻擋即停） */
export function walkPath(host: AiHost, unit: UnitState, tx: number, ty: number, maxSteps: number): Point[] {
  const out: Point[] = [];
  let cx = unit.x;
  let cy = unit.y;
  while (out.length < maxSteps && (cx !== tx || cy !== ty)) {
    let nx = cx;
    let ny = cy;
    if (cx !== tx) nx += Math.sign(tx - cx);
    else ny += Math.sign(ty - cy);
    if (host.isBlocked(nx, ny, unit)) break;
    cx = nx;
    cy = ny;
    out.push({ x: cx, y: cy });
  }
  return out;
}

/** 弓手靠近：走到第一個進入射程的格子就停，避免衝進近身距離 */
function approach(host: AiHost, unit: UnitState, target: UnitState): boolean {
  const path = walkPath(host, unit, target.x, target.y, unit.move);
  if (path.length === 0) return false;
  const stop = path.find((p) => manhattan(p, target) <= unit.range) ?? (path[path.length - 1] as Point);
  return host.move(unit, stop.x, stop.y);
}

/** 弓手後退：在 move 步內找一個「仍在射程內、距離目標最遠」的可達格（要比現在更遠才算） */
function retreat(host: AiHost, unit: UnitState, target: UnitState): boolean {
  const cur = manhattan(unit, target);
  let best: Point | undefined;
  let bestD = cur;
  for (let dx = -unit.move; dx <= unit.move; dx++) {
    for (let dy = -(unit.move - Math.abs(dx)); dy <= unit.move - Math.abs(dx); dy++) {
      if (dx === 0 && dy === 0) continue;
      const x = unit.x + dx;
      const y = unit.y + dy;
      if (x < 0 || y < 0 || x >= host.board.width || y >= host.board.height) continue;
      const path = walkPath(host, unit, x, y, unit.move);
      if (path.length !== Math.abs(dx) + Math.abs(dy)) continue; // 路徑被擋
      const d = manhattan({ x, y }, target);
      if (d > unit.range || d <= bestD) continue;
      best = { x, y };
      bestD = d;
    }
  }
  return best ? host.move(unit, best.x, best.y) : false;
}

export function runBuiltinAi(kind: BuiltinAi, unit: UnitState, host: AiHost): void {
  if (kind === 'idle') return;
  while (host.ap() > 0 && !host.isOver() && unit.alive) {
    const target = nearestTarget(host, unit);
    if (!target) return;
    const d = manhattan(unit, target);
    let acted = false;
    if (kind === 'chaser') {
      acted = d <= unit.range ? host.attack(unit, target) : host.move(unit, target.x, target.y);
    } else if (kind === 'guard') {
      acted = d <= unit.range ? host.attack(unit, target) : false;
    } else {
      // kiter：太遠就靠近、太近且還有 2 AP 以上就後退、其餘直接攻擊
      if (d > unit.range) acted = approach(host, unit, target);
      else if (d < unit.range && host.ap() >= 2 && retreat(host, unit, target)) acted = true;
      else acted = host.attack(unit, target);
    }
    if (!acted) return;
  }
}
