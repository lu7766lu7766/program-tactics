/**
 * runTests：task 模式。只注入純函式 distance 與 log；getSelf／moveTo 等戰場函式不存在（呼叫會是 ReferenceError）。
 * 每題測資用全新的程式實例執行，參數每次深拷貝，題與題之間不會互相污染。
 */
import {
  DEFAULT_LIMITS,
  type RunTestsInput,
  type TestCaseResult,
  type TestReport,
} from '@pt/contracts';
import { compileProgram } from './compile';
import { describeError, type RawError } from './errors';
import { ProgramRuntime, TASK_API_NAMES, distanceBetween, makeSeededMath } from './sandbox';
import { deepEqual, formatValue, toVarValue } from './serialize';

const TASK_MATH_SEED = 20240901;

/** level.ts 的 AP 換算：basicAP = round(basicPassed/basicTotal*3)；全過困難測資再 +1，上限 4；用骨架時全過 basic 得 1 */
export function computeActionPoints(r: {
  basicPassed: number;
  basicTotal: number;
  hardPassed: number;
  hardTotal: number;
  usedSkeleton: boolean;
}): number {
  if (r.usedSkeleton) return r.basicTotal > 0 && r.basicPassed === r.basicTotal ? 1 : 0;
  const basicAP = r.basicTotal > 0 ? Math.round((r.basicPassed * 3) / r.basicTotal) : 0;
  // v1.3：basic 全過才給困難加分
  const bonusAP =
    r.basicTotal > 0 && r.basicPassed === r.basicTotal && r.hardTotal > 0 && r.hardPassed === r.hardTotal ? 1 : 0;
  return Math.min(4, basicAP + bonusAP);
}

export function runTestsSync(input: RunTestsInput): TestReport {
  const { level, code, usedSkeleton } = input;
  const limits = { ...DEFAULT_LIMITS, ...input.limits };
  const tests = level.task.tests;
  const fnName = level.task.functionName;

  const errorResult = (id: string, error: RawError): TestCaseResult => ({ id, passed: false, message: '', error });

  let results: TestCaseResult[];
  const compiled = compileProgram(code, { captureVars: false, entryName: fnName, apiNames: TASK_API_NAMES });
  if (!compiled.ok) {
    results = tests.map((t) => errorResult(t.id, compiled.error));
  } else {
    results = tests.map((t) => {
      const rt = new ProgramRuntime(limits.maxSteps);
      const env = { distance: distanceBetween, log: () => undefined, Math: makeSeededMath(TASK_MATH_SEED) };
      let fn: unknown;
      try {
        fn = compiled.program.instantiate(rt.hooks, env);
      } catch (e) {
        return errorResult(t.id, { raw: describeError(e), line: rt.lastLine || null, column: null });
      }
      if (typeof fn !== 'function') {
        return errorResult(t.id, { raw: `ReferenceError: ${fnName} is not defined`, line: null, column: null });
      }
      let actual: unknown;
      try {
        rt.resetSteps();
        actual = (fn as (...a: unknown[]) => unknown)(...(structuredClone(t.args) as unknown[]));
      } catch (e) {
        return errorResult(t.id, { raw: describeError(e), line: rt.lastLine || null, column: null });
      }
      const passed = deepEqual(actual, t.expected);
      return {
        id: t.id,
        passed,
        actual: toVarValue(actual),
        message: passed ? '通過' : `期望 ${formatValue(t.expected)}，得到 ${formatValue(actual)}`,
      };
    });
  }

  let basicPassed = 0;
  let basicTotal = 0;
  let hardPassed = 0;
  let hardTotal = 0;
  tests.forEach((t, i) => {
    const ok = results[i]?.passed === true;
    if (t.tier === 'basic') {
      basicTotal++;
      if (ok) basicPassed++;
    } else {
      hardTotal++;
      if (ok) hardPassed++;
    }
  });

  return {
    levelId: level.id,
    usedSkeleton,
    results,
    basicPassed,
    basicTotal,
    hardPassed,
    hardTotal,
    actionPoints: computeActionPoints({ basicPassed, basicTotal, hardPassed, hardTotal, usedSkeleton }),
  };
}

