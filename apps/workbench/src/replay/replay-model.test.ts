import type { Trace } from '@pt/contracts';
import { beforeAll, describe, expect, it } from 'vitest';
import { FakeEngine } from '../engine/fake-engine';
import { fakeEngineLevel as level } from '../engine/fake-level';
import { ReplayModel, describeStep, formatVarValue } from './replay-model';

let trace: Trace;
let model: ReplayModel;

beforeAll(async () => {
  trace = await new FakeEngine().runBattle({ level, difficulty: 'normal', code: (level as unknown as { solution: string }).solution, actionPointsPerTurn: 2, seed: 7 });
  model = new ReplayModel(trace);
});

describe('ReplayModel', () => {
  it('時間軸比步驟多一格（第 0 格＝初始盤面）', () => {
    expect(model.length).toBe(trace.steps.length + 1);
    expect(model.frame(0).step).toBeNull();
    expect(model.frame(0).units).toEqual(trace.initial.units);
    expect(model.frame(1).step).toBe(trace.steps[0]);
  });

  it('單位位置取自最近一個 action／enemy 步驟', () => {
    const idx = model.frames.findIndex((f) => f.step?.kind === 'action');
    const step = model.frame(idx).step;
    if (step?.kind !== 'action') throw new Error('x');
    expect(model.frame(idx).units).toEqual(step.units);
    // action 之後遇到 exec，單位位置不變
    const after = model.frame(idx + 1);
    expect(after.step?.kind === 'exec' ? after.units : model.frame(idx).units).toEqual(model.frame(idx).units);
  });

  it('exec 步驟：line 與 vars 對應；action／enemy 沿用上一個 exec 的 vars', () => {
    const execIdx = model.frames.findIndex((f) => f.step?.kind === 'exec' && Object.keys(f.vars).length > 0);
    const f = model.frame(execIdx);
    expect(f.line).toBe((f.step as { line: number }).line);
    expect(Object.keys(f.vars)).toContain('me');
    const actIdx = model.frames.findIndex((f2) => f2.step?.kind === 'action');
    expect(Object.keys(model.frame(actIdx).vars)).toContain('me');
    expect(model.frame(actIdx).vars).toEqual((model.frames.slice(0, actIdx).reverse().find((x) => x.step?.kind === 'exec') as { vars: unknown }).vars);
  });

  it('changedVars：新變數與值改變的變數有標出來', () => {
    const idx = model.frames.findIndex((f) => f.step?.kind === 'exec' && f.vars && 'enemy' in f.vars);
    expect(model.frame(idx).changedVars).toContain('enemy');
  });

  it('攻擊造成的傷害會記在該格（盤面浮字）', () => {
    const idx = model.frames.findIndex((f) => f.step?.kind === 'action' && f.step.action.type === 'attack' && f.step.result.ok);
    expect(model.frame(idx).damage[0]).toMatchObject({ unitId: 'slime-01', amount: 4 });
  });

  it('敵方內建 AI 沒有行號 → line 為 null', () => {
    const idx = model.frames.findIndex((f) => f.step?.kind === 'enemy');
    expect(model.frame(idx).line).toBeNull();
    expect(model.frame(idx).actingUnitId).toBe('slime-01');
  });

  it('nextAction 往前往後跳到行動格', () => {
    const first = model.nextAction(0, 1) as number;
    expect(['action', 'enemy']).toContain(model.frame(first).step?.kind);
    expect(model.nextAction(first, -1)).toBeNull();
    const second = model.nextAction(first, 1) as number;
    expect(second).toBeGreaterThan(first);
    expect(model.nextAction(second, -1)).toBe(first);
  });

  it('nearestFrameOnLine：找最近一個顯示該行的 exec／action；沒有執行過的行回 null', () => {
    const moveLine = (trace.steps.find((s) => s.kind === 'action') as { line: number }).line;
    const hit = model.nearestFrameOnLine(0, moveLine);
    expect(hit).not.toBeNull();
    expect(model.frame(hit as number).line).toBe(moveLine);
    expect(model.nearestFrameOnLine(0, 999)).toBeNull();
  });

  it('logsUpTo：只含到目前為止的 log', () => {
    const firstLog = model.frames.findIndex((f) => f.step?.kind === 'log');
    expect(model.logsUpTo(firstLog - 1)).toHaveLength(0);
    expect(model.logsUpTo(firstLog)).toHaveLength(1);
    expect(model.logsUpTo(model.length - 1).length).toBeGreaterThan(1);
  });
});

describe('描述與格式化', () => {
  it('describeStep 一律中文', () => {
    for (const s of [null, ...trace.steps.slice(0, 30)]) expect(/[一-鿿]/.test(describeStep(trace, s))).toBe(true);
  });

  it('formatVarValue', () => {
    expect(formatVarValue(3)).toBe('3');
    expect(formatVarValue('a')).toBe('"a"');
    expect(formatVarValue(null)).toBe('null');
    expect(formatVarValue({ x: 1, y: 2 })).toBe('{x: 1, y: 2}');
    expect(formatVarValue([1, 2])).toBe('[1, 2]');
  });
});
