/**
 * FakeEngine：開發期代替 WP1 真引擎，實作 contracts 的 `Engine`。
 *
 * 限制（都只影響開發期，真引擎不會有）：
 *  - runTests 直接在主執行緒用 new Function 執行學生的「題目函式」（沒有沙箱）。
 *    含迴圈的程式不執行（避免卡死分頁），只有明顯無窮迴圈會回報步數超限。
 *  - runBattle 不執行 onTurn，而是假設 onTurn 是範例關卡的固定流程：
 *    取第一個敵人 → canAttack(me, enemy) 為真就 attack，否則 moveTo(敵人座標)。
 *    canAttack 本身是真的被執行（所以不同寫法會得到不同戰局）。
 *  - 為了讓重播的「紀錄」面板有東西可看，每次判斷後都會附一則 log 步驟
 *    （真引擎只在學生呼叫 log() 時才有 log）。
 */

import type {
  ActionInfo,
  CheckResult,
  Engine,
  Outcome,
  PublicLevel,
  RunBattleInput,
  RunTestsInput,
  SandboxLimits,
  TestCase,
  TestCaseResult,
  TestReport,
  Trace,
  TraceStep,
  UnitState,
  VarValue,
} from '@pt/contracts';
import { BASE_VARIANT_ID, DEFAULT_LIMITS, STUDENT_ENTRY_POINT, TRACE_SCHEMA_VERSION, selectTests } from '@pt/contracts';
import { findAnchors, pickReturnLine } from './anchors';
import { checkSyntax, hasInfiniteLoop, hasLoop, maskCode } from './fake-syntax';
import { MiniBattle, initialState, manhattan } from './mini-battle';

const STEP_LIMIT_RAW = 'Execution step limit exceeded (200000)';
const NO_LOOP_RAW = 'FakeEngine: 假引擎不支援含迴圈的程式（真引擎會正確執行）';

// ───────────────────────── AP 換算（level.ts） ─────────────────────────

export function computeActionPoints(args: {
  basicPassed: number;
  basicTotal: number;
  hardPassed: number;
  hardTotal: number;
  usedSkeleton: boolean;
}): number {
  const { basicPassed, basicTotal, hardPassed, hardTotal, usedSkeleton } = args;
  if (usedSkeleton) return basicTotal > 0 && basicPassed === basicTotal ? 1 : 0;
  const basicAP = basicTotal > 0 ? Math.round((basicPassed / basicTotal) * 3) : 0;
  // 契約 v1.3：basic 全過才給困難加分
  const bonusAP = basicTotal > 0 && basicPassed === basicTotal && hardTotal > 0 && hardPassed === hardTotal ? 1 : 0;
  return Math.min(basicAP + bonusAP, 4);
}

// ───────────────────────── 執行學生程式（開發期、無沙箱） ─────────────────────────

type Fn = (...args: unknown[]) => unknown;

interface CompileOk {
  ok: true;
  fn: Fn;
  onTurn?: Fn;
  logs: string[];
}
interface CompileFail {
  ok: false;
  raw: string;
  line: number | null;
  column: number | null;
}

const SHADOWED = ['window', 'document', 'globalThis', 'self', 'fetch', 'localStorage', 'sessionStorage', 'XMLHttpRequest'];
/** new Function 的包裝會在學生程式前面多 2 行（"(function anonymous(...\n) {\n"） */
const WRAPPER_LINE_OFFSET = 2;

function errorLine(e: unknown, lineCount: number): { line: number | null; column: number | null } {
  const stack = e instanceof Error ? (e.stack ?? '') : '';
  const m = /<anonymous>:(\d+):(\d+)/.exec(stack);
  if (!m) return { line: null, column: null };
  const line = Number(m[1]) - WRAPPER_LINE_OFFSET;
  return line >= 1 && line <= lineCount ? { line, column: Number(m[2]) } : { line: null, column: null };
}

function describeThrown(e: unknown): string {
  if (e instanceof Error) return `${e.name}: ${e.message}`;
  return String(e);
}

function stubBattleApi(units: UnitState[]): Record<string, unknown> {
  const self = units.find((u) => u.controlledByStudent) ?? (units[0] as UnitState);
  return {
    getSelf: () => ({ ...self }),
    getEnemies: () => units.filter((u) => u.team === 'enemy').map((u) => ({ ...u })),
    getAllies: () => [],
    inRange: () => false,
    getTurn: () => 1,
    getAP: () => 0,
    moveTo: () => ({ ok: false, message: '', apSpent: 0 }),
    attack: () => ({ ok: false, message: '', apSpent: 0 }),
  };
}

function compile(
  code: string,
  fnName: string,
  mode: 'task' | 'battle',
  units: UnitState[],
): CompileOk | CompileFail {
  const logs: string[] = [];
  const globals: Record<string, unknown> = {
    distance: (a: { x: number; y: number } | null | undefined, b: { x: number; y: number } | null | undefined) =>
      a && b ? manhattan(a, b) : Infinity,
    log: (...v: unknown[]) => {
      logs.push(v.map(String).join(' '));
    },
    ...(mode === 'battle' ? stubBattleApi(units) : {}),
  };
  for (const name of SHADOWED) globals[name] = undefined;
  const names = Object.keys(globals);
  const lineCount = code.split('\n').length;
  try {
    const factory = new Function(
      ...names,
      `"use strict";${code}\n;return { fn: typeof ${fnName} === 'function' ? ${fnName} : undefined, onTurn: typeof ${STUDENT_ENTRY_POINT} === 'function' ? ${STUDENT_ENTRY_POINT} : undefined };`,
    ) as (...a: unknown[]) => { fn?: Fn; onTurn?: Fn };
    const exported = factory(...names.map((n) => globals[n]));
    if (!exported.fn) return { ok: false, raw: `ReferenceError: ${fnName} is not defined`, line: null, column: null };
    if (mode === 'battle' && !exported.onTurn) {
      return { ok: false, raw: `ReferenceError: ${STUDENT_ENTRY_POINT} is not defined`, line: null, column: null };
    }
    const ok: CompileOk = { ok: true, fn: exported.fn, logs };
    if (exported.onTurn) ok.onTurn = exported.onTurn;
    return ok;
  } catch (e) {
    return { ok: false, raw: describeThrown(e), ...errorLine(e, lineCount) };
  }
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a as object);
  const kb = Object.keys(b as object);
  return ka.length === kb.length && ka.every((k) => deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

function fmt(v: unknown): string {
  if (v === undefined) return 'undefined';
  if (typeof v === 'number' && !Number.isFinite(v)) return String(v);
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

function toVar(v: unknown): VarValue {
  if (v === undefined) return '(undefined)';
  if (typeof v === 'number' && !Number.isFinite(v)) return String(v);
  try {
    return JSON.parse(JSON.stringify(v)) as VarValue;
  } catch {
    return String(v);
  }
}

function unitVar(u: UnitState): VarValue {
  return {
    id: u.id,
    name: u.name,
    hp: u.hp,
    atk: u.atk,
    range: u.range,
    move: u.move,
    x: u.x,
    y: u.y,
    alive: u.alive,
  };
}

// ───────────────────────── FakeEngine ─────────────────────────

export interface FakeEngineOptions {
  /** 模擬 Worker 執行的延遲（毫秒）；單元測試用 0 */
  latencyMs?: number;
}

export class FakeEngine implements Engine {
  constructor(private readonly opts: FakeEngineOptions = {}) {}

  private async delay(): Promise<void> {
    const ms = this.opts.latencyMs ?? 0;
    if (ms > 0) await new Promise((r) => setTimeout(r, ms));
  }

  async check(code: string): Promise<CheckResult> {
    return checkSyntax(code);
  }

  async runTests(input: RunTestsInput): Promise<TestReport> {
    await this.delay();
    const { level, code, usedSkeleton } = input;
    const tests = selectTests(level, input.variantId);
    const basicTotal = tests.filter((t) => t.tier === 'basic').length;
    const hardTotal = tests.filter((t) => t.tier === 'hard').length;
    const lineCount = code.split('\n').length;

    const failAll = (raw: string, line: number | null, column: number | null): TestReport =>
      finishReport(
        level,
        usedSkeleton,
        tests.map((t) => ({ id: t.id, passed: false, message: '', error: { raw, line, column } })),
        tests,
        input.variantId,
      );

    const syntax = checkSyntax(code);
    if (!syntax.ok) return failAll(syntax.raw, syntax.line, syntax.column);

    const masked = maskCode(code);
    if (hasInfiniteLoop(masked)) return failAll(STEP_LIMIT_RAW, null, null);
    if (hasLoop(masked)) return failAll(NO_LOOP_RAW, null, null);

    const compiled = compile(code, level.task.functionName, 'task', []);
    if (!compiled.ok) return failAll(compiled.raw, compiled.line, compiled.column);

    const results: TestCaseResult[] = tests.map((t) => {
      try {
        const args = JSON.parse(JSON.stringify(t.args)) as unknown[];
        const actual = compiled.fn(...args);
        const passed = deepEqual(actual, t.expected);
        const r: TestCaseResult = {
          id: t.id,
          passed,
          actual: toVar(actual),
          message: passed ? '通過' : `期望 ${fmt(t.expected)}，得到 ${fmt(actual)}`,
        };
        return r;
      } catch (e) {
        return {
          id: t.id,
          passed: false,
          message: '',
          error: { raw: describeThrown(e), ...errorLine(e, lineCount) },
        };
      }
    });
    return finishReport(level, usedSkeleton, results, tests, input.variantId);
  }

  async runBattle(input: RunBattleInput): Promise<Trace> {
    await this.delay();
    const limits: SandboxLimits = { ...DEFAULT_LIMITS, ...input.limits };
    const { level, difficulty, code, actionPointsPerTurn, seed } = input;
    const spec = level.battles[difficulty];
    const initial = initialState(spec);
    const steps: TraceStep[] = [];
    let truncated = false;

    const push = (step: DistributiveOmit<TraceStep, 'seq'>): void => {
      if (steps.length >= limits.maxTraceSteps && (step.kind === 'exec' || step.kind === 'log')) {
        truncated = true;
        return;
      }
      steps.push({ ...step, seq: steps.length } as TraceStep);
    };
    const finish = (outcome: Outcome, turns: number, reason: string): Trace => ({
      schemaVersion: TRACE_SCHEMA_VERSION,
      levelId: level.id,
      difficulty,
      seed,
      actionPointsPerTurn,
      code,
      initial,
      steps,
      truncated,
      result: { outcome, turns, reason },
    });
    const failWith = (raw: string, line: number | null, column: number | null, outcome: Outcome, turn: number): Trace => {
      push({ turn, kind: 'error', line, column, raw });
      const where = line !== null ? `（第 ${line} 行）` : '';
      return finish(outcome, turn, outcome === 'timeout' ? `程式執行太久被中止${where}` : `程式執行時出錯${where}`);
    };

    // ── 先檢查程式本身 ──
    const syntax = checkSyntax(code);
    if (!syntax.ok) return failWith(syntax.raw, syntax.line, syntax.column, 'error', 1);
    const masked = maskCode(code);
    if (hasInfiniteLoop(masked)) return failWith(STEP_LIMIT_RAW, null, null, 'timeout', 1);
    if (hasLoop(masked)) return failWith(NO_LOOP_RAW, null, null, 'error', 1);

    const battle = new MiniBattle(spec, seed, level);
    const compiled = compile(code, level.task.functionName, 'battle', battle.units);
    if (!compiled.ok) return failWith(compiled.raw, compiled.line, compiled.column, 'error', 1);

    const anchors = findAnchors(code, level.task.functionName);
    const lineCount = code.split('\n').length;

    // 勝負判定：每次成功行動後立即判（student-api.ts）
    let ended: { outcome: Outcome; reason: string } | null = null;

    for (let turn = 1; turn <= spec.maxTurns && !ended; turn += 1) {
      // ── 學生單位：重複呼叫 onTurn，最多 4 次 ──
      let ap = actionPointsPerTurn;
      for (let call = 0; call < 4 && ap > 0 && !ended; call += 1) {
        const me = battle.student();
        const enemy = battle.alive('enemy')[0];
        if (!enemy) break;
        const apBefore = ap;

        push({ turn, kind: 'exec', line: anchors.me, vars: {} });
        push({ turn, kind: 'exec', line: anchors.enemy, vars: { me: unitVar(me) } });
        push({ turn, kind: 'exec', line: anchors.cond, vars: { me: unitVar(me), enemy: unitVar(enemy) } });

        // canAttack 真的被執行
        let canAttack: unknown;
        const paramVars = (): Record<string, VarValue> =>
          Object.fromEntries(anchors.fnParams.map((p, i) => [p, unitVar(i === 0 ? me : enemy)]));
        try {
          push({ turn, kind: 'exec', line: anchors.fnFirst, vars: paramVars() });
          canAttack = compiled.fn({ ...me }, { ...enemy });
        } catch (e) {
          const where = errorLine(e, lineCount);
          return failWith(describeThrown(e), where.line, where.column, 'error', turn);
        }
        const retLine = pickReturnLine(anchors, canAttack);
        if (retLine !== anchors.fnFirst) push({ turn, kind: 'exec', line: retLine, vars: paramVars() });
        push({
          turn,
          kind: 'log',
          line: anchors.cond,
          text: `${level.task.functionName}(${me.name}, ${enemy.name}) → ${fmt(canAttack)}`,
        });

        let action: ActionInfo;
        let rec;
        let line: number;
        if (canAttack) {
          action = { type: 'attack', args: [enemy.id] };
          rec = battle.attack(me, enemy);
          line = anchors.attack;
        } else {
          action = { type: 'moveTo', args: [enemy.x, enemy.y] };
          rec = battle.moveTo(me, enemy.x, enemy.y);
          line = anchors.move;
        }
        const stepBase = { turn, kind: 'action' as const, line, unitId: me.id, action, result: rec.result, units: battle.snapshot() };
        push({
          ...stepBase,
          ...(rec.damage !== undefined ? { damage: rec.damage } : {}),
          ...(rec.crit !== undefined ? { crit: rec.crit } : {}),
        });
        ap -= rec.result.apSpent;
        if (rec.result.ok) ended = battle.judge(turn, false);
        if (ap === apBefore) break; // 這次呼叫沒花 AP → 回合結束
      }
      if (ended) break;

      // ── 敵方：依 id 字典序逐一行動 ──
      const spent: Array<UnitState> = battle.alive('enemy');
      for (const e of spent) {
        if (ended) break;
        for (const { action, rec } of battle.enemyTurn(e, spec.enemyActionPointsPerTurn)) {
          push({
            turn,
            kind: 'enemy',
            line: null,
            unitId: e.id,
            action,
            result: rec.result,
            units: battle.snapshot(),
            ...(rec.damage !== undefined ? { damage: rec.damage } : {}),
            ...(rec.crit !== undefined ? { crit: rec.crit } : {}),
          });
          if (rec.result.ok) {
            ended = battle.judge(turn, false);
            if (ended) break;
          }
        }
      }
      if (!ended) ended = battle.judge(turn, true);
      if (ended) return finish(ended.outcome, turn, ended.reason);
    }
    if (ended) return finish(ended.outcome, lastTurn(steps), ended.reason);
    return finish('draw', spec.maxTurns, `到了第 ${spec.maxTurns} 回合還沒分出勝負`);
  }
}

type DistributiveOmit<T, K extends keyof never> = T extends unknown ? Omit<T, K> : never;

function lastTurn(steps: TraceStep[]): number {
  return steps.length ? (steps[steps.length - 1] as TraceStep).turn : 1;
}

function finishReport(
  level: PublicLevel,
  usedSkeleton: boolean,
  results: TestCaseResult[],
  tests: TestCase[],
  variantId: string = BASE_VARIANT_ID,
): TestReport {
  const tierOf = new Map(tests.map((t) => [t.id, t.tier]));
  const count = (tier: 'basic' | 'hard') => ({
    total: tests.filter((t) => t.tier === tier).length,
    passed: results.filter((r) => r.passed && tierOf.get(r.id) === tier).length,
  });
  const basic = count('basic');
  const hard = count('hard');
  return {
    levelId: level.id,
    usedSkeleton,
    variantId,
    results,
    basicPassed: basic.passed,
    basicTotal: basic.total,
    hardPassed: hard.passed,
    hardTotal: hard.total,
    actionPoints: computeActionPoints({
      basicPassed: basic.passed,
      basicTotal: basic.total,
      hardPassed: hard.passed,
      hardTotal: hard.total,
      usedSkeleton,
    }),
  };
}
