/**
 * 重播資料模型（純函式、無 DOM）：把 Trace 展開成「每一格時間軸上的畫面」。
 *
 * 時間軸有 steps.length + 1 格：第 0 格是開戰前的初始盤面（還沒有步驟），
 * 第 k 格（k ≥ 1）是「剛執行完 steps[k-1]」的畫面。
 */

import { ENGINE_ERROR_PREFIX, type Trace, type TraceStep, type UnitState, type VarValue } from '@pt/contracts';
import { formatVarText } from './var-view';

export interface DamageEvent {
  unitId: string;
  amount: number;
  crit: boolean;
}

export interface ReplayFrame {
  index: number;
  /** 第 0 格為 null */
  step: TraceStep | null;
  units: UnitState[];
  /** 最近一次 exec 的變數快照（跨過 action／enemy 步驟時沿用） */
  vars: Record<string, VarValue>;
  /** 與上一個 exec 相比，值有變動或新出現的變數名稱 */
  changedVars: string[];
  /** 要在程式碼高亮的行（1-based）；敵方步驟（內建 AI 或 opponentCode）一律為 null */
  line: number | null;
  /** 這一步的行動者（action／enemy） */
  actingUnitId: string | null;
  /** 這一步造成的傷害（盤面浮字用） */
  damage: DamageEvent[];
  turn: number;
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

export class ReplayModel {
  readonly frames: ReplayFrame[];

  constructor(readonly trace: Trace) {
    const frames: ReplayFrame[] = [];
    let units = trace.initial.units;
    let vars: Record<string, VarValue> = {};
    frames.push({ index: 0, step: null, units, vars, changedVars: [], line: null, actingUnitId: null, damage: [], turn: trace.initial.turn });

    trace.steps.forEach((step, i) => {
      let changed: string[] = [];
      let damage: DamageEvent[] = [];
      let acting: string | null = null;
      if (step.kind === 'exec') {
        changed = Object.keys(step.vars).filter((k) => !(k in vars) || !same(vars[k], step.vars[k]));
        vars = step.vars;
      } else if (step.kind === 'action' || step.kind === 'enemy') {
        acting = step.unitId;
        const before = new Map(units.map((u) => [u.id, u.hp]));
        for (const u of step.units) {
          const prev = before.get(u.id);
          if (prev !== undefined && u.hp < prev) {
            damage.push({ unitId: u.id, amount: prev - u.hp, crit: step.crit === true });
          }
        }
        units = step.units;
      }
      // 敵方步驟的行號指的是「敵方原始碼」（opponentCode），不能拿來標學生的程式
      // 生命週期事件（event）沒有行號
      const line = step.kind === 'enemy' || step.kind === 'event' ? null : step.line;
      frames.push({ index: i + 1, step, units, vars, changedVars: changed, line, actingUnitId: acting, damage, turn: step.turn });
    });
    this.frames = frames;
  }

  /** 最後一個 exec 步驟所在的格；沒有 exec 回 -1（truncated 的紀錄之後就不再有變數快照） */
  get lastExecFrame(): number {
    for (let i = this.frames.length - 1; i >= 1; i -= 1) if ((this.frames[i] as ReplayFrame).step?.kind === 'exec') return i;
    return -1;
  }

  get length(): number {
    return this.frames.length;
  }

  frame(i: number): ReplayFrame {
    return this.frames[Math.min(Math.max(i, 0), this.frames.length - 1)] as ReplayFrame;
  }

  /** 從 from 開始（不含）往前／後找第一個符合條件的格；找不到回 null */
  find(from: number, dir: 1 | -1, pred: (f: ReplayFrame) => boolean): number | null {
    for (let i = from + dir; i >= 0 && i < this.frames.length; i += dir) {
      if (pred(this.frames[i] as ReplayFrame)) return i;
    }
    return null;
  }

  /** 上一個／下一個「行動」（action 或 enemy 步驟） */
  nextAction(from: number, dir: 1 | -1): number | null {
    return this.find(from, dir, (f) => f.step?.kind === 'action' || f.step?.kind === 'enemy');
  }

  /** 找到「離 from 最近」且顯示該行的格（先往後找，再往前找）；沒有回 null */
  nearestFrameOnLine(from: number, line: number): number | null {
    const hit = (f: ReplayFrame) => f.line === line && f.step !== null && (f.step.kind === 'exec' || f.step.kind === 'action');
    if (hit(this.frame(from))) return from;
    const fwd = this.find(from, 1, hit);
    const back = this.find(from, -1, hit);
    if (fwd === null) return back;
    if (back === null) return fwd;
    return fwd - from <= from - back ? fwd : back;
  }

  /** 到第 index 格為止的紀錄（log、error 與生命週期 event 步驟，依時間順序） */
  logsUpTo(index: number): Array<Extract<TraceStep, { kind: 'log' | 'error' | 'event' }>> {
    const out: Array<Extract<TraceStep, { kind: 'log' | 'error' | 'event' }>> = [];
    for (let i = 1; i <= index && i < this.frames.length; i += 1) {
      const s = (this.frames[i] as ReplayFrame).step;
      if (s && (s.kind === 'log' || s.kind === 'error' || s.kind === 'event')) out.push(s);
    }
    return out;
  }
}

export function unitName(trace: Pick<Trace, 'initial'>, id: string): string {
  return trace.initial.units.find((u) => u.id === id)?.name ?? id;
}

/** 時間軸上這一步的中文說明 */
export function describeStep(trace: Trace, step: TraceStep | null): string {
  if (!step) return '開戰前';
  switch (step.kind) {
    case 'exec':
      return `執行第 ${step.line} 行`;
    case 'action':
      return step.result.ok ? step.result.message : `行動失敗：${step.result.message}`;
    case 'enemy':
      return step.result.ok ? step.result.message : `${unitName(trace, step.unitId)}行動失敗：${step.result.message}`;
    case 'event':
      return `事件：${step.detail}`;
    case 'log':
      return `紀錄：${step.text}`;
    case 'error':
      if (step.raw.startsWith(ENGINE_ERROR_PREFIX.enemy)) return '對手的程式出錯了';
      if (step.raw.startsWith(ENGINE_ERROR_PREFIX.timeout)) return '程式執行太久被停下來了';
      return '程式出錯';
  }
}

/** 純文字版的變數值（特殊值照原名；有樣式的版本在 var-view.ts） */
export function formatVarValue(v: VarValue | undefined): string {
  return formatVarText(v);
}
