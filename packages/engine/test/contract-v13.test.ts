import { ENGINE_ERROR_PREFIX } from '@pt/contracts';
import { describe, expect, it } from 'vitest';
import { buildTimeoutTrace, runBattleSync, runTestsSync } from '../src';
import { battle, exampleLevel, makeLevel, stepsOf } from './helpers';

const baseTest = exampleLevel.task.tests[0]!;

describe('契約 v1.3：seq = steps 陣列的 0-based 索引', () => {
  const expectSeqIsIndex = (t: ReturnType<typeof battle>) => t.steps.forEach((s, i) => expect(s.seq, `steps[${i}]`).toBe(i));

  it('exec／action／enemy／log／error 混合的 trace', () => {
    const code = [
      'function onTurn() {',
      '  const e = getEnemies()[0];',
      '  log("hi");',
      '  moveTo(1, 2);',
      '  attack(e);',
      '  if (getTurn() === 2) { null.x; }',
      '}',
    ].join('\n');
    const t = battle(code, { enemyAI: { builtin: 'chaser' }, maxTurns: 3 });
    const kinds = new Set(t.steps.map((s) => s.kind));
    for (const k of ['exec', 'log', 'action', 'enemy', 'error'] as const) expect(kinds.has(k), k).toBe(true);
    expectSeqIsIndex(t);
  });

  it('超過 maxTraceSteps 之後（truncated）seq 仍然連續、等於索引', () => {
    const t = battle('function onTurn() { for (let i = 0; i < 100; i++) { moveTo(0, 2); } }', { maxTurns: 2 }, { limits: { maxTraceSteps: 30 } });
    expect(t.truncated).toBe(true);
    expectSeqIsIndex(t);
  });

  it('語法錯誤與載入階段出錯的 trace', () => {
    expectSeqIsIndex(battle('function onTurn( {'));
    expectSeqIsIndex(battle('null.x;\nfunction onTurn() {}'));
  });

  it('timeout 的 trace', () => {
    const t = buildTimeoutTrace({ level: exampleLevel, difficulty: 'normal', code: 'x', actionPointsPerTurn: 3, seed: 1 }, 2000);
    expectSeqIsIndex(t);
  });
});

describe('契約 v1.3：ENGINE_ERROR_PREFIX', () => {
  it('步數超限（runBattle／runTests）以 "StepLimitError:" 開頭', () => {
    const t = battle('function onTurn() { while (true) {} }', {}, { limits: { maxSteps: 500 } });
    expect(stepsOf(t, 'error')[0]?.raw.startsWith(ENGINE_ERROR_PREFIX.stepLimit)).toBe(true);
    const level = { ...exampleLevel, task: { ...exampleLevel.task, functionName: 'f', tests: [{ ...baseTest, id: 'a', tier: 'basic' as const, args: [], expected: 1 }] } };
    const r = runTestsSync({ level, code: 'function f() { while (true) {} }', usedSkeleton: false, limits: { maxSteps: 500 } });
    expect(r.results[0]?.error?.raw.startsWith(ENGINE_ERROR_PREFIX.stepLimit)).toBe(true);
  });

  it('敵方程式編譯錯 "[enemy] …"、執行錯 "[enemy <id>] …"，都以 "[enemy" 開頭', () => {
    const compileErr = runBattleSync({ level: makeLevel({ enemyAI: { code: 'function onTurn( {' } }), difficulty: 'normal', code: 'function onTurn() {}', actionPointsPerTurn: 3, seed: 1 });
    const e1 = stepsOf(compileErr, 'error')[0]?.raw ?? '';
    expect(e1.startsWith(ENGINE_ERROR_PREFIX.enemy)).toBe(true);
    expect(e1.startsWith('[enemy] SyntaxError')).toBe(true);

    const runtimeErr = battle('function onTurn() {}', { enemyAI: { code: 'function onTurn() { null.x; }' } });
    const e2 = stepsOf(runtimeErr, 'error')[0]?.raw ?? '';
    expect(e2.startsWith(ENGINE_ERROR_PREFIX.enemy)).toBe(true);
    expect(e2.startsWith('[enemy slime-01] TypeError')).toBe(true);
  });

  it('超時 trace：outcome = timeout、有 initial、raw 以 "TimeoutError:" 開頭', () => {
    const t = buildTimeoutTrace({ level: exampleLevel, difficulty: 'normal', code: 'while(1){}', actionPointsPerTurn: 3, seed: 5 }, 1500);
    expect(t.result.outcome).toBe('timeout');
    expect(t.result.reason).toContain('1.5 秒');
    expect(t.initial.units.length).toBeGreaterThan(0);
    expect(t.initial.units.every((u) => u.alive && u.hp === u.maxHp)).toBe(true);
    expect(t.steps).toHaveLength(1);
    expect(t.steps[0]).toMatchObject({ kind: 'error', line: null, column: null });
    expect(stepsOf(t, 'error')[0]?.raw.startsWith(ENGINE_ERROR_PREFIX.timeout)).toBe(true);
    expect(t.seed).toBe(5);
    expect(t.code).toBe('while(1){}');
  });
});
