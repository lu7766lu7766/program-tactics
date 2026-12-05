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

import u05Starter from '../units/u05/starter.js?raw';
import u05Skeleton from '../units/u05/skeleton.js?raw';
import u05Solution from '../units/u05/solution.js?raw';
import u05Tests from '../units/u05/tests.js?raw';
import u05Hints from '../units/u05/hints.md?raw';
import u05Demo from '../units/u05/demo-script.md?raw';

import u06Starter from '../units/u06/starter.js?raw';
import u06Skeleton from '../units/u06/skeleton.js?raw';
import u06Solution from '../units/u06/solution.js?raw';
import u06Tests from '../units/u06/tests.js?raw';
import u06Hints from '../units/u06/hints.md?raw';
import u06Demo from '../units/u06/demo-script.md?raw';

import u07Starter from '../units/u07/starter.js?raw';
import u07Skeleton from '../units/u07/skeleton.js?raw';
import u07Solution from '../units/u07/solution.js?raw';
import u07Tests from '../units/u07/tests.js?raw';
import u07Hints from '../units/u07/hints.md?raw';
import u07Demo from '../units/u07/demo-script.md?raw';

import u08Starter from '../units/u08/starter.js?raw';
import u08Skeleton from '../units/u08/skeleton.js?raw';
import u08Solution from '../units/u08/solution.js?raw';
import u08Tests from '../units/u08/tests.js?raw';
import u08Hints from '../units/u08/hints.md?raw';
import u08Demo from '../units/u08/demo-script.md?raw';

import u09Starter from '../units/u09/starter.js?raw';
import u09Skeleton from '../units/u09/skeleton.js?raw';
import u09Solution from '../units/u09/solution.js?raw';
import u09Tests from '../units/u09/tests.js?raw';
import u09Hints from '../units/u09/hints.md?raw';
import u09Demo from '../units/u09/demo-script.md?raw';

import u10Starter from '../units/u10/starter.js?raw';
import u10Skeleton from '../units/u10/skeleton.js?raw';
import u10Solution from '../units/u10/solution.js?raw';
import u10Tests from '../units/u10/tests.js?raw';
import u10Hints from '../units/u10/hints.md?raw';
import u10Demo from '../units/u10/demo-script.md?raw';

interface UnitSpec {
  unitId: 'u01' | 'u02' | 'u03' | 'u04' | 'u05' | 'u06' | 'u07' | 'u08' | 'u09' | 'u10';
  runnerFn: string;
  starter: string;
  skeleton: string;
  skeletonAnswer: string;
  solution: string;
  testsWrapper: string;
  hints: string;
  demo: string;
  expectedTotalTests: number;
  requireErrorTable?: boolean;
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
    skeletonAnswer: '主將已就緒！',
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
  {
    unitId: 'u05',
    runnerFn: 'runUnit05',
    starter: u05Starter,
    skeleton: u05Skeleton,
    skeletonAnswer: "targetValue === '#'",
    solution: u05Solution,
    testsWrapper: u05Tests,
    hints: u05Hints,
    demo: u05Demo,
    expectedTotalTests: 3,
    requireErrorTable: true,
  },
  {
    unitId: 'u06',
    runnerFn: 'runUnit06',
    starter: u06Starter,
    skeleton: u06Skeleton,
    skeletonAnswer: 'Math.max(0, enemyHp - heroAtk)',
    solution: u06Solution,
    testsWrapper: u06Tests,
    hints: u06Hints,
    demo: u06Demo,
    expectedTotalTests: 3,
    requireErrorTable: true,
  },
  {
    unitId: 'u07',
    runnerFn: 'runUnit07',
    starter: u07Starter,
    skeleton: u07Skeleton,
    skeletonAnswer: 'dist <= 2',
    solution: u07Solution,
    testsWrapper: u07Tests,
    hints: u07Hints,
    demo: u07Demo,
    expectedTotalTests: 3,
    requireErrorTable: true,
  },
  {
    unitId: 'u08',
    runnerFn: 'runUnit08',
    starter: u08Starter,
    skeleton: u08Skeleton,
    skeletonAnswer: "named['行動']",
    solution: u08Solution,
    testsWrapper: u08Tests,
    hints: u08Hints,
    demo: u08Demo,
    expectedTotalTests: 3,
    requireErrorTable: true,
  },
  {
    unitId: 'u09',
    runnerFn: 'runUnit09',
    starter: u09Starter,
    skeleton: u09Skeleton,
    skeletonAnswer: 'MailApp.getRemainingDailyQuota() <= 0',
    solution: u09Solution,
    testsWrapper: u09Tests,
    hints: u09Hints,
    demo: u09Demo,
    expectedTotalTests: 3,
    requireErrorTable: true,
  },
  {
    unitId: 'u10',
    runnerFn: 'runUnit10',
    starter: u10Starter,
    skeleton: u10Skeleton,
    skeletonAnswer: 'HtmlService.createHtmlOutput(html)',
    solution: u10Solution,
    testsWrapper: u10Tests,
    hints: u10Hints,
    demo: u10Demo,
    expectedTotalTests: 3,
    requireErrorTable: true,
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
    if (unit.requireErrorTable) {
      expect(unit.demo).toContain('常見錯誤表');
    }
  });
});

describe('單位 9 MailApp 配額情境補充驗證', () => {
  it('runTests("u09") 透過攔截驗證通過且絕不實際寄信（sentEmails.length === 0）', () => {
    const gas = loadGasScripts([
      { name: 'Engine.js', code: engineCode },
      { name: 'Tests.js', code: testsCode },
      { name: 'u09/solution.js', code: u09Solution },
    ]);
    gas.call('initCourseSheets');

    const summary = gas.call<{ passedCount: number; totalCount: number; allPassed: boolean }>('runTests', 'u09');
    expect(summary.allPassed).toBe(true);
    expect(summary.passedCount).toBe(3);
    expect(summary.totalCount).toBe(3);
    expect(gas.env.sentEmails.length).toBe(0);

    // 單獨直接呼叫 notifyBattleResult 時才會實際透過 MailApp 寄出 1 封信
    const directRes = gas.call<{ sent: boolean }>(
      'notifyBattleResult',
      'student01@example.com',
      gas.env.spreadsheet,
    );
    expect(directRes.sent).toBe(true);
    expect(gas.env.sentEmails.length).toBe(1);
    expect(gas.env.sentEmails[0]?.to).toBe('student01@example.com');
  });

  it('使用 fake-gas mailDailyQuota: 0 時安全降級不寄信，預設配額則正常寄出 1 封', () => {
    const zeroQuotaGas = loadGasScripts(
      [
        { name: 'Engine.js', code: engineCode },
        { name: 'Tests.js', code: testsCode },
        { name: 'u09/solution.js', code: u09Solution },
      ],
      { mailDailyQuota: 0 },
    );
    zeroQuotaGas.call('initCourseSheets');

    const zeroRes = zeroQuotaGas.call<{ sent: boolean; reason?: string }>(
      'notifyBattleResult',
      'student01@example.com',
    );
    expect(zeroRes.sent).toBe(false);
    expect(zeroRes.reason).toBeTruthy();
    expect(zeroQuotaGas.env.sentEmails).toHaveLength(0);

    const normalGas = loadGasScripts([
      { name: 'Engine.js', code: engineCode },
      { name: 'Tests.js', code: testsCode },
      { name: 'u09/solution.js', code: u09Solution },
    ]);
    normalGas.call('initCourseSheets');
    normalGas.env.spreadsheet.getSheetByName('測資／戰報')!.getRange('E1').setValue(5);

    const normalRes = normalGas.call<{ sent: boolean; subject?: string }>(
      'notifyBattleResult',
      'student01@example.com',
    );
    expect(normalRes.sent).toBe(true);
    expect(normalGas.env.sentEmails).toHaveLength(1);
    expect(normalGas.env.sentEmails[0]?.to).toBe('student01@example.com');
    expect(normalGas.env.sentEmails[0]?.subject).toContain('5');
    expect(normalGas.env.sentEmails[0]?.body).toContain('20');
  });
});
