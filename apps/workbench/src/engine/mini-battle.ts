/**
 * 假引擎用的迷你戰場（只供開發期替代 WP1；規則抄自 student-api.ts / level.ts）。
 * 不執行學生的 onTurn，只依「canAttack 結果 → 攻擊或移動」的固定流程產生行動。
 */

import type {
  ActionInfo,
  ActionResult,
  BattleSpec,
  BattleState,
  Level,
  Outcome,
  UnitState,
} from '@pt/contracts';
import { mulberry32 } from './prng';

export function manhattan(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

export function initialUnits(spec: BattleSpec): UnitState[] {
  return spec.units.map((u) => ({ ...u, maxHp: u.hp, alive: true }));
}

export function initialState(spec: BattleSpec): BattleState {
  return {
    turn: 1,
    board: { width: spec.board.width, height: spec.board.height, obstacles: spec.board.obstacles.map((o) => ({ ...o })) },
    units: initialUnits(spec),
  };
}

export interface ActionRecord {
  result: ActionResult;
  damage?: number;
  crit?: boolean;
}

export class MiniBattle {
  units: UnitState[];
  readonly rng: () => number;

  constructor(
    readonly spec: BattleSpec,
    seed: number,
    readonly level: Pick<Level, 'id'>,
  ) {
    this.units = initialUnits(spec);
    this.rng = mulberry32(seed);
  }

  student(): UnitState {
    return this.units.find((u) => u.controlledByStudent) as UnitState;
  }

  alive(team: 'player' | 'enemy'): UnitState[] {
    return this.units.filter((u) => u.alive && u.team === team).sort((a, b) => (a.id < b.id ? -1 : 1));
  }

  snapshot(): UnitState[] {
    return this.units.map((u) => ({ ...u }));
  }

  private blocked(x: number, y: number, self: UnitState): boolean {
    const { width, height, obstacles } = this.spec.board;
    if (x < 0 || y < 0 || x >= width || y >= height) return true;
    if (obstacles.some((o) => o.x === x && o.y === y)) return true;
    return this.units.some((u) => u !== self && u.alive && u.x === x && u.y === y);
  }

  /** 學生 moveTo：先沿 x、再沿 y，最多 unit.move 格（student-api.ts） */
  moveTo(unit: UnitState, x: unknown, y: unknown): ActionRecord {
    if (!Number.isInteger(x) || !Number.isInteger(y)) {
      return { result: { ok: false, reason: 'INVALID_ARGUMENT', message: 'moveTo 的座標必須是整數', apSpent: 0 } };
    }
    const tx = x as number;
    const ty = y as number;
    const { width, height } = this.spec.board;
    if (tx < 0 || ty < 0 || tx >= width || ty >= height) {
      return { result: { ok: false, reason: 'OUT_OF_BOARD', message: `(${tx}, ${ty}) 在棋盤外面`, apSpent: 0 } };
    }
    if (unit.x === tx && unit.y === ty) {
      return { result: { ok: false, reason: 'NO_MOVE', message: `${unit.name}已經在 (${tx}, ${ty})`, apSpent: 0 } };
    }
    let moved = 0;
    let blocked = false;
    while (moved < unit.move && (unit.x !== tx || unit.y !== ty)) {
      const nx = unit.x !== tx ? unit.x + Math.sign(tx - unit.x) : unit.x;
      const ny = unit.x !== tx ? unit.y : unit.y + Math.sign(ty - unit.y);
      if (this.blocked(nx, ny, unit)) {
        blocked = true;
        break;
      }
      unit.x = nx;
      unit.y = ny;
      moved += 1;
    }
    if (moved === 0) {
      return { result: { ok: false, reason: 'BLOCKED', message: `${unit.name}前方被擋住了，一步都走不了`, apSpent: 0 } };
    }
    const result: ActionResult = { ok: true, message: `${unit.name}移動到 (${unit.x}, ${unit.y})`, apSpent: 1 };
    if (blocked) {
      result.reason = 'BLOCKED';
      result.message += '（路上被擋住，停在這裡）';
    }
    return { result };
  }

  attack(unit: UnitState, target: UnitState | undefined): ActionRecord {
    if (!target || target === unit || target.team === unit.team) {
      return { result: { ok: false, reason: 'INVALID_TARGET', message: '找不到可以攻擊的目標', apSpent: 0 } };
    }
    if (!target.alive) {
      return { result: { ok: false, reason: 'TARGET_DEAD', message: `${target.name}已經倒下了`, apSpent: 0 } };
    }
    const d = manhattan(unit, target);
    if (d > unit.range) {
      return {
        result: {
          ok: false,
          reason: 'OUT_OF_RANGE',
          message: `${target.name}不在攻擊範圍內（距離 ${d}，射程 ${unit.range}）`,
          apSpent: 0,
        },
      };
    }
    let damage = unit.atk;
    let crit = false;
    const rule = this.spec.rules?.crit;
    if (rule) {
      crit = this.rng() < rule.chance;
      if (crit) damage = Math.floor(unit.atk * rule.multiplier);
    }
    target.hp = Math.max(0, target.hp - damage);
    if (target.hp === 0) target.alive = false;
    const rec: ActionRecord = {
      result: {
        ok: true,
        message: `${unit.name}攻擊${target.name}，造成 ${damage} 點傷害${crit ? '（暴擊！）' : ''}`,
        apSpent: 1,
      },
      damage,
    };
    if (rule) rec.crit = crit;
    return rec;
  }

  /** 勝負判定（每次成功行動後立刻判；整回合結束時再用 endOfTurn=true 判 survive / maxTurns） */
  judge(turn: number, endOfTurn: boolean): { outcome: Outcome; reason: string } | null {
    const me = this.student();
    if (!me.alive) {
      const killer = this.alive('enemy')[0];
      return { outcome: 'lose', reason: `${me.name}在第 ${turn} 回合被${killer ? killer.name : '敵人'}擊倒` };
    }
    const win = this.spec.winCondition;
    if (win.type === 'eliminate' && this.alive('enemy').length === 0) {
      return { outcome: 'win', reason: `${me.name}在第 ${turn} 回合擊倒了所有敵人` };
    }
    if (win.type === 'reach' && me.x === win.x && me.y === win.y) {
      return { outcome: 'win', reason: `${me.name}在第 ${turn} 回合到達目標 (${win.x}, ${win.y})` };
    }
    if (endOfTurn) {
      if (win.type === 'survive' && turn >= win.turns) {
        return { outcome: 'win', reason: `${me.name}撐過了 ${win.turns} 回合` };
      }
      if (turn >= this.spec.maxTurns) {
        return win.type === 'survive'
          ? { outcome: 'win', reason: `${me.name}撐到了最後` }
          : { outcome: 'draw', reason: `到了第 ${this.spec.maxTurns} 回合還沒分出勝負` };
      }
    }
    return null;
  }

  /** 內建敵方 AI（chaser / kiter / guard / idle）；回傳這個敵人這回合做的事 */
  enemyTurn(enemy: UnitState, ap: number): Array<{ action: ActionInfo; rec: ActionRecord }> {
    const out: Array<{ action: ActionInfo; rec: ActionRecord }> = [];
    const ai = 'builtin' in this.spec.enemyAI ? this.spec.enemyAI.builtin : 'idle';
    for (let i = 0; i < ap && enemy.alive; i += 1) {
      const targets = this.alive('player');
      if (targets.length === 0) break;
      const target = [...targets].sort((a, b) => manhattan(enemy, a) - manhattan(enemy, b) || (a.id < b.id ? -1 : 1))[0] as UnitState;
      if (ai === 'idle') break;
      if (manhattan(enemy, target) <= enemy.range) {
        out.push({ action: { type: 'attack', args: [target.id] }, rec: this.attack(enemy, target) });
        continue;
      }
      if (ai === 'guard') break;
      // chaser / kiter：朝目標走（先走差距大的軸，被擋就換軸）
      const dest = this.stepToward(enemy, target);
      if (!dest) break;
      enemy.x = dest.x;
      enemy.y = dest.y;
      out.push({
        action: { type: 'moveTo', args: [dest.x, dest.y] },
        rec: { result: { ok: true, message: `${enemy.name}移動到 (${dest.x}, ${dest.y})`, apSpent: 1 } },
      });
    }
    return out;
  }

  private stepToward(unit: UnitState, target: UnitState): { x: number; y: number } | null {
    let x = unit.x;
    let y = unit.y;
    for (let i = 0; i < unit.move; i += 1) {
      const dx = target.x - x;
      const dy = target.y - y;
      const order: Array<'x' | 'y'> = Math.abs(dx) >= Math.abs(dy) ? ['x', 'y'] : ['y', 'x'];
      let moved = false;
      for (const axis of order) {
        if ((axis === 'x' ? dx : dy) === 0) continue;
        const nx = axis === 'x' ? x + Math.sign(dx) : x;
        const ny = axis === 'y' ? y + Math.sign(dy) : y;
        if (!this.blocked(nx, ny, unit)) {
          x = nx;
          y = ny;
          moved = true;
          break;
        }
      }
      if (!moved) break;
    }
    return x === unit.x && y === unit.y ? null : { x, y };
  }
}
