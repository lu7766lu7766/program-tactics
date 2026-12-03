/** 重播器對真引擎 Trace 的處理：enemy／line:null、truncated、timeout、特殊值。 */
import type { Trace } from '@pt/contracts';
import { buildTimeoutTrace, runBattleSync } from '@pt/engine';
import { describe, expect, it } from 'vitest';
import { getLevel } from '../level-source';
import { solutionOf } from '../test-support/raw-levels';
import { ReplayModel, describeStep } from './replay-model';
import { OUTCOME_LABEL, TIMEOUT_NOTE, TRUNCATED_NOTE, resultNotes } from './replayer';
import { formatVarText } from './var-view';

const level = getLevel('js-s1-u04')!;
const battle = (code: string, extra: Partial<Parameters<typeof runBattleSync>[0]> = {}): Trace =>
  runBattleSync({ level, difficulty: 'normal', code, actionPointsPerTurn: 4, seed: 3, ...extra });

describe('真引擎 trace：敵方步驟與 line: null', () => {
  const trace = battle(solutionOf(level));
  const model = new ReplayModel(trace);

  it('內建 AI 的 enemy 步驟 line 是 null，重播不高亮學生的程式', () => {
    const enemySteps = trace.steps.filter((s) => s.kind === 'enemy');
    expect(enemySteps.length).toBeGreaterThan(0);
    expect(enemySteps.every((s) => s.line === null)).toBe(true);
    for (const f of model.frames) if (f.step?.kind === 'enemy') expect(f.line).toBeNull();
  });

  it('seq 等於陣列索引，時間軸格數 = 步驟數 + 1', () => {
    trace.steps.forEach((s, i) => expect(s.seq).toBe(i));
    expect(model.length).toBe(trace.steps.length + 1);
  });

  it('敵方行動有說明文字、有行動者；單位位置跟著更新', () => {
    const idx = model.frames.findIndex((f) => f.step?.kind === 'enemy');
    const f = model.frame(idx);
    expect(f.actingUnitId).not.toBeNull();
    expect(describeStep(trace, f.step).length).toBeGreaterThan(0);
  });

  it('opponentCode 的敵方步驟有「敵方原始碼」的行號，但重播不能拿來高亮學生的程式', () => {
    const t = battle(solutionOf(level), { opponentCode: solutionOf(level) });
    const enemyWithLine = t.steps.filter((s) => s.kind === 'enemy' && s.line !== null);
    expect(enemyWithLine.length).toBeGreaterThan(0);
    const m = new ReplayModel(t);
    for (const f of m.frames) if (f.step?.kind === 'enemy') expect(f.line, `frame ${f.index}`).toBeNull();
    // 點行號時也不會跳到敵方步驟
    const line = (enemyWithLine[0] as { line: number }).line;
    const hit = m.nearestFrameOnLine(0, line);
    if (hit !== null) expect(m.frame(hit).step?.kind).not.toBe('enemy');
  });

  it('敵方程式出錯的 error 步驟（line: null）：不會壞，說明是對手的問題', () => {
    const t = battle(solutionOf(level), { opponentCode: 'function onTurn() { undefinedFn(); }' });
    const m = new ReplayModel(t);
    const idx = m.frames.findIndex((f) => f.step?.kind === 'error');
    expect(idx).toBeGreaterThan(0);
    expect(m.frame(idx).line).toBeNull();
    expect(describeStep(t, m.frame(idx).step)).toBe('對手的程式出錯了');
    expect(m.logsUpTo(m.length - 1).some((l) => l.kind === 'error')).toBe(true);
  });
});

describe('真引擎 trace：truncated', () => {
  const trace = battle(solutionOf(level), { limits: { maxTraceSteps: 25 } });
  const model = new ReplayModel(trace);

  it('truncated 為 true，之後只剩行動（沒有 exec）', () => {
    expect(trace.truncated).toBe(true);
    const lastExec = trace.steps.map((s) => s.kind).lastIndexOf('exec');
    const after = trace.steps.slice(lastExec + 1);
    expect(after.length).toBeGreaterThan(0);
    expect(after.every((s) => s.kind === 'action' || s.kind === 'enemy' || s.kind === 'error')).toBe(true);
    trace.steps.forEach((s, i) => expect(s.seq).toBe(i));
  });

  it('lastExecFrame 指到最後一個 exec 的格；之後的格沿用最後的變數', () => {
    expect(model.lastExecFrame).toBeGreaterThan(0);
    expect(model.frame(model.lastExecFrame).step?.kind).toBe('exec');
    expect(model.lastExecFrame).toBeLessThan(model.length - 1);
    expect(model.frame(model.length - 1).vars).toEqual(model.frame(model.lastExecFrame).vars);
  });

  it('整條時間軸都能走完，不丟例外', () => {
    for (let i = 0; i < model.length; i += 1) expect(() => model.frame(i)).not.toThrow();
  });

  it('橫幅補充說明：「後面的步驟太多，只記錄行動」', () => {
    expect(TRUNCATED_NOTE).toBe('後面的步驟太多，只記錄行動');
    expect(resultNotes(trace)).toEqual([`${TRUNCATED_NOTE}。`]);
  });

  it('沒被截斷的 trace 沒有說明；沒有 exec 的 trace lastExecFrame 是 -1', () => {
    expect(resultNotes(battle(solutionOf(level)))).toEqual([]);
    expect(new ReplayModel(buildTimeoutTrace({ level, difficulty: 'normal', code: solutionOf(level), actionPointsPerTurn: 4, seed: 1 }, 2000)).lastExecFrame).toBe(-1);
  });
});

describe('真引擎 trace：timeout', () => {
  const trace = buildTimeoutTrace({ level, difficulty: 'normal', code: solutionOf(level), actionPointsPerTurn: 4, seed: 1 }, 2000);
  const model = new ReplayModel(trace);

  it('結局是 timeout，只有一個 error 步驟，初始盤面還在', () => {
    expect(trace.result.outcome).toBe('timeout');
    expect(trace.steps).toHaveLength(1);
    expect(trace.steps[0]).toMatchObject({ seq: 0, kind: 'error', line: null, column: null });
    expect(model.length).toBe(2);
    expect(model.frame(0).units).toEqual(trace.initial.units);
  });

  it('結局標籤與說明', () => {
    expect(OUTCOME_LABEL.timeout).toBe('執行太久');
    expect(resultNotes(trace)).toEqual([TIMEOUT_NOTE]);
    expect(TIMEOUT_NOTE).toContain('程式執行太久被停下來了');
  });

  it('時間軸上的說明是中文', () => {
    expect(describeStep(trace, trace.steps[0] ?? null)).toBe('程式執行太久被停下來了');
  });
});

describe('真引擎 trace：變數裡的特殊值', () => {
  it('忘了 return 的 undefined 與字串 "undefined" 在變數表看得出差別', () => {
    const code = `function onTurn() {\n  const a = undefined;\n  const b = "undefined";\n  const c = 0 / 0;\n  log(a);\n}`;
    const t = battle(code);
    const m = new ReplayModel(t);
    const vars = m.frames.map((f) => f.vars).find((v) => 'a' in v && 'b' in v && 'c' in v);
    expect(vars).toBeTruthy();
    expect(vars?.a).toEqual({ $special: 'undefined' });
    expect(vars?.b).toBe('undefined');
    expect(vars?.c).toEqual({ $special: 'NaN' });
    expect(formatVarText(vars?.a)).toBe('undefined');
    expect(formatVarText(vars?.b)).toBe('"undefined"');
  });
});
