import type { Hooks } from './compile';
import { BATTLE_OVER, StepLimitError } from './errors';
import { mulberry32 } from './rng';

/** 安全讀取 TDZ 變數失敗時的標記：快照會略過它 */
export const SKIP = Symbol('skip');

export interface RuntimeCallbacks {
  /** 每個 exec 發出時呼叫（snapshot 為惰性函式，不需要時不必呼叫） */
  onExec?: (line: number, snapshot?: () => Record<string, unknown>) => void;
  /** 戰鬥已分出勝負 → 下一個 hook 會丟出 BATTLE_OVER 以中止學生程式 */
  isOver?: () => boolean;
}

/** 一個程式實例的執行期狀態：步數計數、最後執行行號、行動呼叫行號。 */
export class ProgramRuntime {
  steps = 0;
  lastLine = 0;
  callLine = 0;
  readonly hooks: Hooks;

  constructor(
    private readonly maxSteps: number,
    private readonly cb: RuntimeCallbacks = {},
  ) {
    this.hooks = {
      x: (line, snapshot) => {
        if (this.cb.isOver && this.cb.isOver()) throw BATTLE_OVER;
        if (++this.steps > this.maxSteps) throw new StepLimitError(this.maxSteps);
        this.lastLine = line;
        if (this.cb.onExec) this.cb.onExec(line, snapshot);
      },
      c: (line, name, fn, ...args) => {
        if (typeof fn !== 'function') throw new TypeError(`${name} is not a function`);
        this.callLine = line;
        try {
          return (fn as (...a: unknown[]) => unknown)(...args);
        } finally {
          this.callLine = 0;
        }
      },
      t: (thunk) => {
        try {
          return thunk();
        } catch {
          return SKIP;
        }
      },
    };
  }

  resetSteps(): void {
    this.steps = 0;
  }
  /** 行動／log 的行號：優先用呼叫處行號，否則用最後一個 exec 的行號 */
  currentLine(): number {
    return this.callLine || this.lastLine;
  }
}

/** 查詢函式用的距離：參數不是座標物件 → Infinity（不丟例外） */
export function distanceBetween(a: unknown, b: unknown): number {
  const pa = a as { x?: unknown; y?: unknown } | null | undefined;
  const pb = b as { x?: unknown; y?: unknown } | null | undefined;
  if (
    !pa || !pb ||
    typeof pa.x !== 'number' || typeof pa.y !== 'number' ||
    typeof pb.x !== 'number' || typeof pb.y !== 'number'
  ) {
    return Infinity;
  }
  const d = Math.abs(pa.x - pb.x) + Math.abs(pa.y - pb.y);
  return Number.isNaN(d) ? Infinity : d;
}

/** Math 的複本，random 換成可重現的版本（學生程式用 Math.random 也不會破壞重現性） */
export function makeSeededMath(seed: number): Math {
  const m = Object.create(null) as Record<string, unknown>;
  for (const k of Object.getOwnPropertyNames(Math)) m[k] = (Math as unknown as Record<string, unknown>)[k];
  m.random = mulberry32((seed ^ 0x9e3779b9) >>> 0);
  return m as unknown as Math;
}

/** 轉換快照物件：略過 TDZ 標記與函式 */
export function snapshotEntries(obj: Record<string, unknown>): Array<[string, unknown]> {
  const out: Array<[string, unknown]> = [];
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    if (v === SKIP || typeof v === 'function') continue;
    out.push([k, v]);
  }
  return out;
}

export const BATTLE_API_NAMES = [
  'getSelf', 'getEnemies', 'getAllies', 'distance', 'inRange', 'getTurn', 'getAP',
  'moveTo', 'attack', 'log', 'Math', 'getBoard',
];
export const TASK_API_NAMES = ['distance', 'log', 'Math'];
