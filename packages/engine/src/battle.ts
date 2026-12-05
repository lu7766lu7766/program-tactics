/**
 * 戰鬥模擬：戰場規則、行動、勝負判定、Trace 產生。
 * 規則來源：packages/contracts/src/student-api.ts 頂部註解與 level.ts。
 */
import {
  DEFAULT_LIMITS,
  ENGINE_ERROR_PREFIX,
  STUDENT_ENTRY_POINT,
  STUDENT_LIFECYCLE_HOOKS,
  type ActionFailReason,
  type ActionResult,
  type BattleSpec,
  type LifecycleHookName,
  type Outcome,
  type RunBattleInput,
  type SandboxLimits,
  type Trace,
  type TraceStep,
  type UnitState,
  type VarValue,
} from '@pt/contracts';
import { runBuiltinAi, manhattan, type AiHost, type BuiltinAi } from './ai';
import { compileProgram, type CompiledProgram, type EntryBundle } from './compile';
import { BATTLE_OVER, StepLimitError, describeError } from './errors';
import { mulberry32 } from './rng';
import {
  BATTLE_API_NAMES,
  ProgramRuntime,
  distanceBetween,
  makeSeededMath,
  snapshotEntries,
} from './sandbox';
import { formatValue, toVarValue } from './serialize';

/** 每回合 onTurn 最多被呼叫的次數 */
export const MAX_ONTURN_CALLS = 4;
const MAX_LOG_TEXT = 500;
/** 生命週期回呼內嘗試行動時回傳給學生的說明 */
const HOOK_NO_ACTION_MESSAGE = '生命週期回呼裡不能行動，請在 onTurn() 行動';

interface ActOutcome {
  result: ActionResult;
  damage?: number;
  crit?: boolean;
  /** 成功攻擊的目標（戰場上的即時單位；只供引擎內部觸發生命週期回呼，不進 Trace） */
  target?: UnitState;
}
interface TurnState {
  ap: number;
}
interface Slot {
  rt: ProgramRuntime;
  entry: (() => unknown) | null;
  ts: TurnState;
  broken: boolean;
  /** 生命週期回呼（僅 schemaVersion 2 關卡才會有內容） */
  hooks: Partial<Record<LifecycleHookName, (...args: unknown[]) => unknown>>;
  /** 回呼執行期間為 true：getAP() 回傳 0、moveTo／attack 一律被拒（R4） */
  inHook: boolean;
}
type Mode = 'student' | 'enemy';

const byId = (a: { id: string }, b: { id: string }): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

function fail(reason: ActionFailReason, message: string): ActOutcome {
  return { result: { ok: false, reason, message, apSpent: 0 } };
}

class BattleSim implements AiHost {
  readonly spec: BattleSpec;
  readonly board: BattleSpec['board'];
  readonly units: UnitState[];
  private readonly limits: SandboxLimits;
  private readonly student: UnitState | undefined;
  private readonly obstacles: Set<string>;
  private readonly critRand: (() => number) | null;
  private readonly seededMath: Math;
  private readonly apPerTurn: number;
  private readonly enemyAp: number;
  private readonly killedBy = new Map<string, UnitState>();
  /** schemaVersion >= 2 才啟用生命週期回呼、開戰前建立全部敵方 slot（R1）；v1 維持原流程 */
  private readonly hooksEnabled: boolean;

  private steps: TraceStep[] = [];
  private truncated = false;
  private turn = 1;
  private over: { outcome: Outcome; reason: string; turns: number } | null = null;
  /** 載入階段（執行頂層程式碼）出錯時，結果回合數記 0 */
  private loading = false;

  private studentSlot: Slot | null = null;
  private enemyProgram: CompiledProgram | null = null;
  private enemyProgramBroken = false;
  private readonly enemySlots = new Map<string, Slot>();
  private readonly builtinTs: TurnState = { ap: 0 };
  private readonly initialUnits: UnitState[];

  constructor(private readonly input: RunBattleInput) {
    this.spec = input.level.battles[input.difficulty];
    this.board = this.spec.board;
    this.limits = { ...DEFAULT_LIMITS, ...input.limits };
    this.units = this.spec.units.map((u) => ({ ...u, maxHp: u.hp, alive: true }));
    this.student = this.units.find((u) => u.controlledByStudent);
    this.obstacles = new Set(this.board.obstacles.map((o) => `${o.x},${o.y}`));
    const crit = this.spec.rules?.crit;
    this.critRand = crit ? mulberry32(input.seed) : null;
    this.seededMath = makeSeededMath(input.seed);
    this.apPerTurn = input.actionPointsPerTurn;
    this.enemyAp = input.opponentActionPointsPerTurn ?? this.spec.enemyActionPointsPerTurn;
    this.initialUnits = this.snapshotUnits();
    this.hooksEnabled = input.level.schemaVersion >= 2;
  }

  // ───────────── 對外 ─────────────

  run(): Trace {
    this.runInner();
    return this.buildTrace();
  }

  /**
   * 牆鐘超時（Worker 被終止）時的 Trace：只有初始狀態與一個 TimeoutError 步驟。
   * 學生程式的執行過程已隨 Worker 一起丟棄，所以沒有 exec／action 步驟。
   */
  timeoutTrace(timeoutMs: number): Trace {
    this.steps = [];
    this.truncated = false;
    this.pushError(`${ENGINE_ERROR_PREFIX.timeout} Execution exceeded ${timeoutMs} ms; possible infinite loop`, null, null);
    this.over = {
      outcome: 'timeout',
      reason: `程式執行超過 ${timeoutMs / 1000} 秒仍未結束（可能有無窮迴圈），已強制停止`,
      turns: 0,
    };
    return this.buildTrace();
  }

  private runInner(): void {
    const student = this.student;
    if (!student) {
      this.pushError('Error: Level has no student-controlled unit', null, null);
      this.finish('error', '關卡設定錯誤：找不到由學生控制的單位', 0);
      return;
    }

    const compiled = compileProgram(this.input.code, {
      captureVars: true,
      entryName: STUDENT_ENTRY_POINT,
      apiNames: BATTLE_API_NAMES,
      ...this.extraEntries(),
    });
    if (!compiled.ok) {
      const e = compiled.error;
      this.pushError(e.raw, e.line, e.column);
      this.finish('error', `程式有語法錯誤${e.line ? `（第 ${e.line} 行）` : ''}，無法開始戰鬥`, 0);
      return;
    }

    this.prepareEnemyProgram();

    // 載入學生程式（執行頂層程式碼）
    const slot: Slot = {
      rt: new ProgramRuntime(this.limits.maxSteps, {
        onExec: (line, snap) => this.recordExec(line, snap),
        isOver: () => this.over !== null,
      }),
      entry: null,
      ts: { ap: 0 },
      broken: false,
      hooks: {},
      inHook: false,
    };
    this.studentSlot = slot;
    this.loading = true;
    try {
      const entry = this.bindProgram(slot, compiled.program.instantiate(slot.rt.hooks, this.buildEnv(student, slot, 'student')));
      if (typeof entry !== 'function') {
        this.pushError(`ReferenceError: ${STUDENT_ENTRY_POINT} is not defined`, null, null);
        this.finish('error', `找不到 ${STUDENT_ENTRY_POINT}() 函式，無法開始戰鬥`, 0);
        return;
      }
      slot.entry = entry as () => unknown;
    } catch (e) {
      this.onProgramError(e, slot, 'student', null);
      return;
    }
    this.loading = false;

    if (this.hooksEnabled) {
      this.turn = 1;
      this.runBattleStartHooks();
      if (this.over) return;
    }

    for (this.turn = 1; this.turn <= this.spec.maxTurns; this.turn++) {
      this.studentPhase();
      if (this.over) return;
      this.enemyPhase();
      if (this.over) return;
      this.endOfTurn();
      if (this.over) return;
    }
    // maxTurns 為 0 等極端設定：保險
    this.turn = this.spec.maxTurns;
    this.finish('draw', `到達第 ${this.spec.maxTurns} 回合上限，沒有分出勝負（平手）`);
  }

  // ───────────── 回合 ─────────────

  private studentPhase(): void {
    const slot = this.studentSlot as Slot;
    if (!(this.student as UnitState).alive) return;
    slot.ts.ap = this.apPerTurn;
    this.runCalls(slot, 'student', null);
  }

  /** onTurn 續呼規則：上一次呼叫至少花 1 AP 且 AP 還有剩才再呼叫，每回合最多 4 次 */
  private runCalls(slot: Slot, mode: Mode, unit: UnitState | null): void {
    for (let call = 0; call < MAX_ONTURN_CALLS; call++) {
      const before = slot.ts.ap;
      slot.rt.resetSteps();
      try {
        (slot.entry as () => unknown)();
      } catch (e) {
        this.onProgramError(e, slot, mode, unit);
        return;
      }
      if (this.over) return;
      if (slot.ts.ap === before || slot.ts.ap <= 0) return;
    }
  }

  private enemyPhase(): void {
    const enemies = this.units.filter((u) => u.team === 'enemy' && u.alive).sort(byId);
    for (const unit of enemies) {
      if (this.over) return;
      if (!unit.alive) continue;
      if (this.enemyProgram || this.enemyProgramBroken) {
        if (this.enemyProgram) this.runEnemyCode(unit);
      } else {
        const ai = this.spec.enemyAI;
        if ('builtin' in ai) {
          this.builtinTs.ap = this.enemyAp;
          runBuiltinAi(ai.builtin as BuiltinAi, unit, this);
        }
      }
    }
  }

  private prepareEnemyProgram(): void {
    const ai = this.spec.enemyAI;
    const code = this.input.opponentCode ?? ('code' in ai ? ai.code : undefined);
    if (code === undefined) return;
    const r = compileProgram(code, {
      captureVars: false,
      entryName: STUDENT_ENTRY_POINT,
      apiNames: BATTLE_API_NAMES,
      ...this.extraEntries(),
    });
    if (r.ok) this.enemyProgram = r.program;
    else {
      this.enemyProgramBroken = true;
      this.pushError(`[enemy] ${r.error.raw}`, null, null);
    }
  }

  /** 取得（必要時建立並載入）某敵方單位的程式實例；v1 延遲到首次輪到該單位，v2 於開戰前一次建立 */
  private ensureEnemySlot(unit: UnitState): Slot {
    const existing = this.enemySlots.get(unit.id);
    if (existing) return existing;
    const s: Slot = {
      rt: new ProgramRuntime(this.limits.maxSteps, { isOver: () => this.over !== null }),
      entry: null,
      ts: { ap: 0 },
      broken: false,
      hooks: {},
      inHook: false,
    };
    this.enemySlots.set(unit.id, s);
    try {
      const entry = this.bindProgram(
        s,
        (this.enemyProgram as CompiledProgram).instantiate(s.rt.hooks, this.buildEnv(unit, s, 'enemy')),
      );
      if (typeof entry !== 'function') {
        s.broken = true;
        this.pushError(`[enemy ${unit.id}] ReferenceError: ${STUDENT_ENTRY_POINT} is not defined`, null, null);
      } else s.entry = entry as () => unknown;
    } catch (e) {
      this.onProgramError(e, s, 'enemy', unit);
    }
    return s;
  }

  private runEnemyCode(unit: UnitState): void {
    const slot = this.ensureEnemySlot(unit);
    if (slot.broken || !slot.entry) return;
    slot.ts.ap = this.enemyAp;
    this.runCalls(slot, 'enemy', unit);
  }

  private endOfTurn(): void {
    const w = this.spec.winCondition;
    const name = (this.student as UnitState).name;
    if (w.type === 'eliminate' && !this.anyEnemyAlive()) {
      this.finish('win', `${name}在第 ${this.turn} 回合擊敗了所有敵人`);
    } else if (w.type === 'survive' && this.turn >= w.turns) {
      this.finish('win', `${name}撐過了 ${w.turns} 回合`);
    } else if (this.turn >= this.spec.maxTurns) {
      if (w.type === 'survive') this.finish('win', `${name}撐到了第 ${this.turn} 回合`);
      else this.finish('draw', `到達第 ${this.spec.maxTurns} 回合上限，沒有分出勝負（平手）`);
    }
  }

  /** 每次成功行動後立即判定 */
  private evaluate(): void {
    if (this.over) return;
    const student = this.student as UnitState;
    if (!student.alive) {
      const killer = this.killedBy.get(student.id);
      this.finish('lose', `${student.name}在第 ${this.turn} 回合被${killer ? killer.name : '敵人'}擊倒`);
      return;
    }
    const w = this.spec.winCondition;
    if (w.type === 'eliminate' && !this.anyEnemyAlive()) {
      this.finish('win', `${student.name}在第 ${this.turn} 回合擊敗了所有敵人`);
    } else if (w.type === 'reach' && student.x === w.x && student.y === w.y) {
      this.finish('win', `${student.name}在第 ${this.turn} 回合到達目標位置 (${w.x}, ${w.y})`);
    }
  }

  private finish(outcome: Outcome, reason: string, turns?: number): void {
    if (this.over) return;
    this.over = { outcome, reason, turns: turns ?? this.turn };
  }

  private anyEnemyAlive(): boolean {
    return this.units.some((u) => u.team === 'enemy' && u.alive);
  }

  // ───────────── 生命週期回呼（schemaVersion 2）─────────────

  /** v2 才要求編譯器一併擷取生命週期回呼；v1 回傳空物件 → compileProgram 維持原形 */
  private extraEntries(): { extraEntries?: readonly string[] } {
    return this.hooksEnabled ? { extraEntries: STUDENT_LIFECYCLE_HOOKS } : {};
  }

  /** 把 instantiate 的結果拆成入口函式；v2 同時把回呼存進 slot.hooks */
  private bindProgram(slot: Slot, result: unknown): unknown {
    if (!this.hooksEnabled) return result;
    const bundle = result as EntryBundle;
    for (const name of STUDENT_LIFECYCLE_HOOKS) {
      const fn = bundle.hooks[name];
      if (fn) slot.hooks[name] = fn;
    }
    return bundle.entry;
  }

  /** 開戰前：學生先，再依 id 字典序一次建立全部敵方 slot，最後依序執行敵方 onBattleStart */
  private runBattleStartHooks(): void {
    const student = this.student as UnitState;
    this.fireHook(this.studentSlot as Slot, 'student', student, 'onBattleStart', '開戰準備（onBattleStart）', []);
    if (this.over || !this.enemyProgram) return;
    const enemies = this.units.filter((u) => u.team === 'enemy').sort(byId);
    for (const unit of enemies) this.ensureEnemySlot(unit);
    for (const unit of enemies) {
      const slot = this.enemySlots.get(unit.id) as Slot;
      this.fireHook(slot, 'enemy', unit, 'onBattleStart', '', []);
    }
  }

  /**
   * 執行單一生命週期回呼。學生有定義時先推 event 步驟再執行（讓回呼內的 exec 跟在後面）；敵方不寫任何步驟。
   * R5：回呼前保存外層步數／行號並重設步數，結束一律還原；例外各自交 onProgramError，不外洩到呼叫者。
   */
  private fireHook(
    slot: Slot,
    mode: Mode,
    unit: UnitState,
    name: LifecycleHookName,
    detail: string,
    args: unknown[],
  ): void {
    const fn = slot.hooks[name];
    if (!fn || slot.broken || this.over) return;
    if (mode === 'student') this.pushEvent(name, unit.id, detail);
    const savedSteps = slot.rt.steps;
    const savedLastLine = slot.rt.lastLine;
    const savedCallLine = slot.rt.callLine;
    slot.rt.resetSteps();
    slot.inHook = true;
    try {
      fn(...args);
    } catch (e) {
      this.onProgramError(e, slot, mode, unit);
    } finally {
      slot.inHook = false;
      slot.rt.steps = savedSteps;
      slot.rt.lastLine = savedLastLine;
      slot.rt.callLine = savedCallLine;
    }
  }

  private slotOf(unit: UnitState): Slot | null {
    if (unit === this.student) return this.studentSlot;
    return this.enemySlots.get(unit.id) ?? null;
  }

  /**
   * 成功攻擊後觸發回呼（commit 內，已扣 AP、記錄行動、evaluate 且戰鬥未結束）：
   * 目標仍存活 → 目標的 onDamaged；目標陣亡 → 兩事件互斥，改對攻擊方陣營存活單位（依 id）觸發 onEnemyDefeated。
   */
  private fireAttackHooks(actor: UnitState, out: ActOutcome): void {
    const target = out.target as UnitState;
    if (target.alive) {
      const slot = this.slotOf(target);
      if (!slot) return;
      const damage = out.damage ?? 0;
      this.fireHook(
        slot,
        target === this.student ? 'student' : 'enemy',
        target,
        'onDamaged',
        `受到${actor.name}攻擊，扣 ${damage} 點傷害（剩餘 ${target.hp} HP）`,
        [{ attacker: { ...actor }, damage, crit: out.crit === true, hpAfter: target.hp }],
      );
      return;
    }
    const allies = this.units.filter((u) => u.alive && u.team === actor.team).sort(byId);
    for (const unit of allies) {
      if (this.over) return;
      const slot = this.slotOf(unit);
      if (!slot) continue;
      this.fireHook(
        slot,
        unit === this.student ? 'student' : 'enemy',
        unit,
        'onEnemyDefeated',
        `擊倒${target.name}（onEnemyDefeated）`,
        [{ ...target }],
      );
    }
  }

  private pushEvent(event: LifecycleHookName, unitId: string, detail: string): void {
    // event 與 action 同級，不受 truncated（maxTraceSteps）影響
    this.steps.push({ seq: this.steps.length, turn: this.turn, kind: 'event', event, unitId, detail });
  }

  // ───────────── 錯誤 ─────────────

  private onProgramError(e: unknown, slot: Slot, mode: Mode, unit: UnitState | null): void {
    if (e === BATTLE_OVER || this.over) return;
    const raw = describeError(e);
    if (mode === 'student') {
      const line = slot.rt.lastLine || null;
      this.pushError(raw, line, null);
      const reason =
        e instanceof StepLimitError
          ? `第 ${this.turn} 回合程式執行的步數超過上限（疑似無窮迴圈），戰鬥中止`
          : `第 ${this.turn} 回合程式發生錯誤${line ? `（第 ${line} 行）` : ''}，戰鬥中止`;
      this.finish('error', reason, this.loading ? 0 : this.turn);
    } else {
      // 敵方（關卡或對手）程式出錯：記錄後該單位不再行動，戰鬥繼續
      slot.broken = true;
      this.pushError(`[enemy${unit ? ` ${unit.id}` : ''}] ${raw}`, null, null);
    }
  }

  private pushError(raw: string, line: number | null, column: number | null): void {
    this.steps.push({ seq: this.steps.length, turn: this.turn, kind: 'error', line, column, raw });
  }

  // ───────────── Trace 記錄 ─────────────

  private snapshotUnits(): UnitState[] {
    return this.units.map((u) => ({ ...u }));
  }

  private recordExec(line: number, snap?: () => Record<string, unknown>): void {
    if (this.steps.length >= this.limits.maxTraceSteps) {
      this.truncated = true;
      return;
    }
    const vars: Record<string, VarValue> = {};
    if (snap) {
      try {
        for (const [k, v] of snapshotEntries(snap())) {
          Object.defineProperty(vars, k, { value: toVarValue(v), enumerable: true, writable: true, configurable: true });
        }
      } catch {
        /* 快照失敗就留空，不影響戰鬥 */
      }
    }
    this.steps.push({ seq: this.steps.length, turn: this.turn, kind: 'exec', line, vars });
  }

  private recordLog(line: number, values: unknown[]): void {
    if (this.steps.length >= this.limits.maxTraceSteps) {
      this.truncated = true;
      return;
    }
    let text = values.map((v) => (typeof v === 'string' ? v : formatValue(v))).join(' ');
    if (text.length > MAX_LOG_TEXT) text = text.slice(0, MAX_LOG_TEXT) + '…';
    this.steps.push({ seq: this.steps.length, turn: this.turn, kind: 'log', line, text });
  }

  private recordAction(
    mode: Mode,
    actor: UnitState,
    line: number | null,
    type: 'moveTo' | 'attack',
    args: VarValue[],
    out: ActOutcome,
  ): void {
    const common = {
      seq: this.steps.length,
      turn: this.turn,
      unitId: actor.id,
      action: { type, args },
      result: { ...out.result },
      ...(out.damage !== undefined ? { damage: out.damage, crit: out.crit === true } : {}),
      units: this.snapshotUnits(),
    };
    if (mode === 'student') this.steps.push({ ...common, kind: 'action', line: line ?? 0 });
    else this.steps.push({ ...common, kind: 'enemy', line });
  }

  private buildTrace(): Trace {
    const over = this.over ?? { outcome: 'draw' as Outcome, reason: '戰鬥結束', turns: this.turn };
    return {
      schemaVersion: this.input.level.schemaVersion,
      levelId: this.input.level.id,
      difficulty: this.input.difficulty,
      seed: this.input.seed,
      actionPointsPerTurn: this.input.actionPointsPerTurn,
      code: this.input.code,
      initial: {
        turn: 1,
        board: { width: this.board.width, height: this.board.height, obstacles: this.board.obstacles.map((o) => ({ ...o })) },
        units: this.initialUnits,
      },
      steps: this.steps,
      truncated: this.truncated,
      result: { outcome: over.outcome, turns: over.turns, reason: over.reason },
    };
  }

  // ───────────── 學生／敵方程式可見的 API ─────────────

  private buildEnv(actor: UnitState, slot: Slot, mode: Mode): Record<string, unknown> {
    const view = (u: UnitState): UnitState => ({ ...u });
    const line = (): number | null => slot.rt.currentLine() || null;
    return {
      getSelf: () => view(actor),
      getEnemies: () => this.units.filter((u) => u.alive && u.team !== actor.team).sort(byId).map(view),
      getAllies: () => this.units.filter((u) => u.alive && u.team === actor.team && u.id !== actor.id).sort(byId).map(view),
      distance: distanceBetween,
      inRange: (t: unknown) => (t === undefined || t === null ? false : distanceBetween(actor, t) <= actor.range),
      getTurn: () => this.turn,
      getAP: () => (slot.inHook ? 0 : slot.ts.ap),
      getBoard: () => ({
        width: this.board.width,
        height: this.board.height,
        obstacles: this.board.obstacles.map((o) => ({ ...o })),
      }),
      moveTo: (x: unknown, y: unknown): ActionResult => {
        if (slot.inHook) return this.rejectInHook(mode, actor, line(), 'moveTo', [toVarValue(x), toVarValue(y)]);
        const out = this.performMove(actor, x, y, slot.ts.ap);
        return this.commit(mode, actor, slot.ts, line(), 'moveTo', [toVarValue(x), toVarValue(y)], out);
      },
      attack: (target: unknown): ActionResult => {
        const id = targetId(target);
        if (slot.inHook) return this.rejectInHook(mode, actor, line(), 'attack', [id !== undefined ? id : toVarValue(target)]);
        const out = this.performAttack(actor, target, slot.ts.ap);
        return this.commit(mode, actor, slot.ts, line(), 'attack', [id !== undefined ? id : toVarValue(target)], out);
      },
      log: (...values: unknown[]): void => {
        if (mode === 'student') this.recordLog(slot.rt.currentLine(), values);
      },
      Math: this.seededMath,
    };
  }

  /** 回呼內嘗試行動：一律 NO_AP、不花 AP、不動戰場；只有學生會留下一筆失敗的 action 步驟 */
  private rejectInHook(mode: Mode, actor: UnitState, line: number | null, type: 'moveTo' | 'attack', args: VarValue[]): ActionResult {
    const out = fail('NO_AP', HOOK_NO_ACTION_MESSAGE);
    if (mode === 'student' && !this.over) this.recordAction(mode, actor, line, type, args, out);
    return { ...out.result };
  }

  /** 扣 AP、記錄步驟、行動成功時立刻判定勝負；v2 再觸發生命週期回呼 */
  private commit(
    mode: Mode,
    actor: UnitState,
    ts: TurnState,
    line: number | null,
    type: 'moveTo' | 'attack',
    args: VarValue[],
    out: ActOutcome,
  ): ActionResult {
    if (this.over) return { ...out.result };
    ts.ap -= out.result.apSpent;
    this.recordAction(mode, actor, line, type, args, out);
    if (out.result.apSpent > 0) this.evaluate();
    if (this.hooksEnabled && !this.over && type === 'attack' && out.result.ok && out.target) this.fireAttackHooks(actor, out);
    return { ...out.result };
  }

  // ───────────── AiHost（內建 AI 用）─────────────

  ap(): number {
    return this.builtinTs.ap;
  }
  isOver(): boolean {
    return this.over !== null;
  }
  isBlocked(x: number, y: number, self: UnitState): boolean {
    if (x < 0 || y < 0 || x >= this.board.width || y >= this.board.height) return true;
    if (this.obstacles.has(`${x},${y}`)) return true;
    return this.units.some((u) => u.alive && u !== self && u.x === x && u.y === y);
  }
  move(actor: UnitState, x: number, y: number): boolean {
    const out = this.performMove(actor, x, y, this.builtinTs.ap);
    if (!out.result.ok) return false;
    this.commit('enemy', actor, this.builtinTs, null, 'moveTo', [x, y], out);
    return true;
  }
  attack(actor: UnitState, target: UnitState): boolean {
    const out = this.performAttack(actor, target.id, this.builtinTs.ap);
    if (!out.result.ok) return false;
    this.commit('enemy', actor, this.builtinTs, null, 'attack', [target.id], out);
    return true;
  }

  // ───────────── 行動規則 ─────────────

  /**
   * moveTo 規則（student-api.ts）：整數參數 → 棋盤內 → 非原地；路徑先 x 後 y、一格一格走、最多 move 格，
   * 遇障礙物／其他存活單位／棋盤外即停。檢查順序：參數 → 路徑 → AP（會成功但沒 AP 才回 NO_AP）。
   * 失敗一律不花 AP、不改變狀態。
   */
  private performMove(actor: UnitState, rawX: unknown, rawY: unknown, ap: number): ActOutcome {
    const name = actor.name;
    if (!Number.isInteger(rawX) || !Number.isInteger(rawY)) {
      return fail('INVALID_ARGUMENT', `moveTo(x, y) 的 x、y 必須是整數（收到 ${formatValue(rawX)}、${formatValue(rawY)}）`);
    }
    const x = rawX as number;
    const y = rawY as number;
    if (x < 0 || y < 0 || x >= this.board.width || y >= this.board.height) {
      return fail('OUT_OF_BOARD', `目的地 (${x}, ${y}) 在棋盤外（棋盤大小 ${this.board.width}×${this.board.height}）`);
    }
    if (x === actor.x && y === actor.y) return fail('NO_MOVE', `${name}已經在 (${x}, ${y})，不需要移動`);

    let cx = actor.x;
    let cy = actor.y;
    let steps = 0;
    let blockedAt: { x: number; y: number } | null = null;
    while (steps < actor.move && (cx !== x || cy !== y)) {
      let nx = cx;
      let ny = cy;
      if (cx !== x) nx += Math.sign(x - cx);
      else ny += Math.sign(y - cy);
      if (this.isBlocked(nx, ny, actor)) {
        blockedAt = { x: nx, y: ny };
        break;
      }
      cx = nx;
      cy = ny;
      steps++;
    }

    if (steps === 0) {
      if (blockedAt) return fail('BLOCKED', `${name}無法前進：(${blockedAt.x}, ${blockedAt.y}) 被擋住了`);
      return fail('NO_MOVE', `${name}無法移動（移動力為 ${actor.move}）`);
    }
    if (ap <= 0) return fail('NO_AP', '行動點（AP）用完了，這回合不能再行動');

    actor.x = cx;
    actor.y = cy;
    if (blockedAt) {
      return {
        result: {
          ok: true,
          reason: 'BLOCKED',
          message: `${name}被擋住了，只走到 (${cx}, ${cy})（目的地是 (${x}, ${y})）`,
          apSpent: 1,
        },
      };
    }
    if (cx === x && cy === y) return { result: { ok: true, message: `${name}移動到 (${x}, ${y})`, apSpent: 1 } };
    return {
      result: { ok: true, message: `${name}移動了 ${steps} 格到 (${cx}, ${cy})，還沒到目的地 (${x}, ${y})`, apSpent: 1 },
    };
  }

  /**
   * attack 規則：target 可為 UnitView 或 id 字串；找不到／自己／友軍 → INVALID_TARGET；
   * 已陣亡 → TARGET_DEAD；超出射程 → OUT_OF_RANGE；以上都不花 AP。
   * 目標以「戰場上的即時狀態」判定（學生手上的舊視圖可能已過期）。
   * 有 crit 規則時，每次成功攻擊抽一次 mulberry32(seed)。
   */
  private performAttack(actor: UnitState, rawTarget: unknown, ap: number): ActOutcome {
    const id = targetId(rawTarget);
    const target = id === undefined ? undefined : this.units.find((u) => u.id === id);
    if (!target) return fail('INVALID_TARGET', '找不到這個攻擊目標（attack 要傳入敵人的單位或 id）');
    if (target.team === actor.team) {
      return fail('INVALID_TARGET', target === actor ? `${actor.name}不能攻擊自己` : `${target.name}是友軍，不能攻擊`);
    }
    if (!target.alive) return fail('TARGET_DEAD', `${target.name}已經陣亡了`);
    const dist = manhattan(actor, target);
    if (dist > actor.range) {
      return fail('OUT_OF_RANGE', `${target.name}不在攻擊範圍內（距離 ${dist}，射程 ${actor.range}）`);
    }
    if (ap <= 0) return fail('NO_AP', '行動點（AP）用完了，這回合不能再行動');

    const critRule = this.spec.rules?.crit;
    const crit = critRule && this.critRand ? this.critRand() < critRule.chance : false;
    const damage = crit && critRule ? Math.floor(actor.atk * critRule.multiplier) : actor.atk;
    target.hp = Math.max(0, target.hp - damage);
    let message = `${actor.name}攻擊${target.name}，${crit ? '暴擊！' : ''}造成 ${damage} 點傷害`;
    if (target.hp <= 0) {
      target.alive = false;
      this.killedBy.set(target.id, actor);
      message += `，${target.name}被擊倒了`;
    } else {
      message += `，${target.name}剩下 ${target.hp} HP`;
    }
    return { result: { ok: true, message, apSpent: 1 }, damage, crit, target };
  }
}

function targetId(t: unknown): string | undefined {
  if (typeof t === 'string') return t;
  if (t !== null && typeof t === 'object' && typeof (t as { id?: unknown }).id === 'string') return (t as { id: string }).id;
  return undefined;
}

export function runBattleSync(input: RunBattleInput): Trace {
  return new BattleSim(input).run();
}

/** 超時（Worker 被 terminate）時由主執行緒呼叫：不執行任何學生程式，只組出 outcome='timeout' 的 Trace。 */
export function buildTimeoutTrace(input: RunBattleInput, timeoutMs: number): Trace {
  return new BattleSim(input).timeoutTrace(timeoutMs);
}
