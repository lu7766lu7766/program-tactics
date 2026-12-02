import { describe, expect, it } from 'vitest';
import engineCode from '../student-sheet/Engine.js?raw';
import testsCode from '../student-sheet/Tests.js?raw';
import { loadGasScripts } from './gas-runner';

import u01Starter from '../units/u01/starter.js?raw';
import u01Skeleton from '../units/u01/skeleton.js?raw';
import u01Solution from '../units/u01/solution.js?raw';
import u01Tests from '../units/u01/tests.js?raw';
import u01Hints from '../units/u01/hints.md?raw';
import u01Demo from '../units/u01/demo-script.md?raw';

import u02Starter from '../units/u02/starter.js?raw';
import u02Skeleton from '../units/u02/skeleton.js?raw';
import u02Solution from '../units/u02/solution.js?raw';
import u02Tests from '../units/u02/tests.js?raw';
import u02Hints from '../units/u02/hints.md?raw';
import u02Demo from '../units/u02/demo-script.md?raw';

import u03Starter from '../units/u03/starter.js?raw';
import u03Skeleton from '../units/u03/skeleton.js?raw';
import u03Solution from '../units/u03/solution.js?raw';
import u03Tests from '../units/u03/tests.js?raw';
import u03Hints from '../units/u03/hints.md?raw';
import u03Demo from '../units/u03/demo-script.md?raw';

import u04Starter from '../units/u04/starter.js?raw';
import u04Skeleton from '../units/u04/skeleton.js?raw';
import u04Solution from '../units/u04/solution.js?raw';
import u04Tests from '../units/u04/tests.js?raw';
import u04Hints from '../units/u04/hints.md?raw';
import u04Demo from '../units/u04/demo-script.md?raw';

interface UnitSpec {
  unitId: 'u01' | 'u02' | 'u03' | 'u04';
  runnerFn: string;
  starter: string;
  skeleton: string;
  skeletonAnswer: string;
  solution: string;
  testsWrapper: string;
  hints: string;
  demo: string;
  expectedTotalTests: number;
}

interface TestSummary {
  unitId: string;
  passedCount: number;
  totalCount: number;
  allPassed: boolean;
  cases: Array<{ id: string; tier: string; name: string; passed: boolean; message: string }>;
}

const UNITS: UnitSpec[] = [
  {
    unitId: 'u01',
    runnerFn: 'runUnit01',
    starter: u01Starter,
    skeleton: u01Skeleton,
    skeletonAnswer: '勇者已就緒！',
    solution: u01Solution,
    testsWrapper: u01Tests,
    hints: u01Hints,
    demo: u01Demo,
    expectedTotalTests: 2,
  },
  {
    unitId: 'u02',
    runnerFn: 'runUnit02',
    starter: u02Starter,
    skeleton: u02Skeleton,
    skeletonAnswer: '結束回合',
    solution: u02Solution,
    testsWrapper: u02Tests,
    hints: u02Hints,
    demo: u02Demo,
    expectedTotalTests: 2,
  },
  {
    unitId: 'u03',
    runnerFn: 'runUnit03',
    starter: u03Starter,
    skeleton: u03Skeleton,
    skeletonAnswer: 'x + 3',
    solution: u03Solution,
    testsWrapper: u03Tests,
    hints: u03Hints,
    demo: u03Demo,
    expectedTotalTests: 3,
  },
  {
    unitId: 'u04',
    runnerFn: 'runUnit04',
    starter: u04Starter,
    skeleton: u04Skeleton,
    skeletonAnswer: 'nextY + 2',
    solution: u04Solution,
    testsWrapper: u04Tests,
    hints: u04Hints,
    demo: u04Demo,
    expectedTotalTests: 3,
  },
];

function runWithStudentCode(studentCode: string, testsWrapper: string, runnerFn: string): TestSummary {
  const gas = loadGasScripts([
    { name: 'Engine.js', code: engineCode },
    { name: 'Tests.js', code: testsCode },
    { name: 'unitTests.js', code: testsWrapper },
    { name: 'StudentCode.js', code: studentCode },
  ]);
  gas.call('initCourseSheets');
  return gas.call<TestSummary>(runnerFn);
}

describe.each(UNITS)('單位 $unitId 教材與測資驗證', (unit) => {
  it('標準解通過全部測資，並寫入「測資／戰報」', () => {
    const gas = loadGasScripts([
      { name: 'Engine.js', code: engineCode },
      { name: 'Tests.js', code: testsCode },
      { name: 'unitTests.js', code: unit.testsWrapper },
      { name: 'solution.js', code: unit.solution },
    ]);
    gas.call('initCourseSheets');
    const summary = gas.call<TestSummary>(unit.runnerFn);

    expect(summary.unitId).toBe(unit.unitId);
    expect(summary.totalCount).toBe(unit.expectedTotalTests);
    expect(summary.allPassed).toBe(true);
    expect(summary.passedCount).toBe(unit.expectedTotalTests);

    const reportSheet = gas.env.spreadsheet.getSheetByName('測資／戰報')!;
    expect(reportSheet.getRange('C1').getValue()).toBe(unit.unitId);
    expect(reportSheet.getRange('D4').getValue()).toBe('通過');
  });

  it('保底骨架只留一個空格；未填不通過，填對後通過 basic 測資', () => {
    const blanks = unit.skeleton.match(/______/g) ?? [];
    expect(blanks).toHaveLength(1);

    const unfilled = runWithStudentCode(unit.skeleton, unit.testsWrapper, unit.runnerFn);
    const unfilledBasic = unfilled.cases.filter((c) => c.tier === 'basic');
    expect(unfilledBasic.length).toBeGreaterThanOrEqual(1);
    expect(unfilledBasic.every((c) => c.passed)).toBe(false);

    const filledCode = unit.skeleton.replace('______', unit.skeletonAnswer);
    const filled = runWithStudentCode(filledCode, unit.testsWrapper, unit.runnerFn);
    const filledBasic = filled.cases.filter((c) => c.tier === 'basic');
    expect(filledBasic.length).toBeGreaterThanOrEqual(1);
    expect(filledBasic.every((c) => c.passed)).toBe(true);
  });

  it('起始程式碼不會通過測資', () => {
    const starterRes = runWithStudentCode(unit.starter, unit.testsWrapper, unit.runnerFn);
    expect(starterRes.allPassed).toBe(false);
    expect(starterRes.passedCount).toBe(0);
  });

  it('具備三層提示與七分鐘示範講稿（繁體中文）', () => {
    expect(unit.hints).toContain('第一層');
    expect(unit.hints).toContain('第二層');
    expect(unit.hints).toContain('第三層');
    expect(unit.demo).toContain('七分鐘示範講稿');
  });
});
