import { describe, expect, it } from 'vitest';
import engineCode from '../student-sheet/Engine.js?raw';
import studentCode from '../student-sheet/StudentCode.js?raw';
import testsCode from '../student-sheet/Tests.js?raw';
import u01Solution from '../units/u01/solution.js?raw';
import u02Solution from '../units/u02/solution.js?raw';
import u03Solution from '../units/u03/solution.js?raw';
import u04Solution from '../units/u04/solution.js?raw';
import u05Solution from '../units/u05/solution.js?raw';
import u06Solution from '../units/u06/solution.js?raw';
import u07Solution from '../units/u07/solution.js?raw';
import u08Solution from '../units/u08/solution.js?raw';
import u09Solution from '../units/u09/solution.js?raw';
import u10Solution from '../units/u10/solution.js?raw';
import { loadGasScripts } from './gas-runner';

interface TestSummary {
  unitId: string;
  passedCount: number;
  totalCount: number;
  allPassed: boolean;
  cases: Array<{ id: string; tier: string; name: string; passed: boolean; message: string }>;
}

describe('個人練習表範本（student-sheet）', () => {
  it('initCourseSheets 建立三個分頁、8×6 棋盤與正確座標換算', () => {
    const gas = loadGasScripts([{ name: 'Engine.js', code: engineCode }]);
    gas.call('initCourseSheets');

    const board = gas.env.spreadsheet.getSheetByName('棋盤');
    const units = gas.env.spreadsheet.getSheetByName('單位資料');
    const report = gas.env.spreadsheet.getSheetByName('測資／戰報');

    expect(board).not.toBeNull();
    expect(units).not.toBeNull();
    expect(report).not.toBeNull();

    // 座標換算驗證
    expect(gas.call('toA1', 0, 0)).toBe('B2');
    expect(gas.call('toA1', 1, 2)).toBe('C4');
    expect(gas.call('toA1', 7, 5)).toBe('I7');
    expect(gas.call('toBoardRowCol', 1, 2)).toEqual({ row: 4, col: 3 });

    // 8×6 棋盤格（B2:I7）
    const grid = board!.getRange('B2:I7').getValues();
    expect(grid).toHaveLength(6);
    expect(grid[0]).toHaveLength(8);
    expect(grid[2]?.[1]).toBe('主將');
    expect(grid[2]?.[5]).toBe('黃巾兵');
    expect(grid[2]?.[3]).toBe('#');
    expect(grid[2]?.[6]).toBe('★');

    // 背景色檢查
    expect(board!.getRange('C4').getBackground()).toBe('#DBEAFE');
    expect(board!.getRange('E4').getBackground()).toBe('#475569');
    expect(board!.getRange('H4').getBackground()).toBe('#FEF3C7');
    expect(board!.getRange('G4').getBackground()).toBe('#FEE2E2');

    // 單位資料第 2 列為 hero-01
    expect(units!.getRange('A2').getValue()).toBe('hero-01');
    expect(units!.getRange('D2').getValue()).toBe(1);
    expect(units!.getRange('E2').getValue()).toBe(2);
  });

  it('resolveRound 與 npcAct 會推進回合、移動/攻擊 NPC 並寫入戰報', () => {
    const gas = loadGasScripts([{ name: 'Engine.js', code: engineCode }]);
    gas.call('initCourseSheets');
    const book = gas.env.spreadsheet;

    // 放置主將於 (2, 2)，黃巾兵於 (4, 2)（無障礙物擋住），距離 2 -> 黃巾兵會靠近到 (3, 2)
    gas.call('setupScenario_', book, {
      obstacles: [],
      goal: { x: 7, y: 2 },
      units: [
        { id: 'hero-01', name: '主將', faction: '玩家', x: 2, y: 2, hp: 20, maxHp: 20, atk: 6 },
        { id: 'slime-01', name: '黃巾兵', faction: 'NPC', x: 4, y: 2, hp: 10, maxHp: 10, atk: 3 },
      ],
    });

    const r1 = gas.call<{ round: number; status: string }>('resolveRound', book);
    expect(r1.round).toBe(1);
    expect(r1.status).toBe('進行中');
    expect(book.getSheetByName('單位資料')!.getRange('D3').getValue()).toBe(3);

    // 第 2 回合距離 1 -> 黃巾兵攻擊主將，主將扣 3 HP 變成 17
    const r2 = gas.call<{ round: number; status: string }>('resolveRound', book);
    expect(r2.round).toBe(2);
    expect(book.getSheetByName('單位資料')!.getRange('F2').getValue()).toBe(17);

    // 戰報有寫入紀錄
    const reportSheet = book.getSheetByName('測資／戰報')!;
    expect(reportSheet.getLastRow()).toBeGreaterThanOrEqual(15);
  });

  it('起始範本 StudentCode.js 尚未作答時無法通過任何單位測資', () => {
    const gas = loadGasScripts([
      { name: 'Engine.js', code: engineCode },
      { name: 'StudentCode.js', code: studentCode },
      { name: 'Tests.js', code: testsCode },
    ]);
    gas.call('initCourseSheets');

    const summary = gas.call<TestSummary>('runTests', 'all');
    expect(summary.allPassed).toBe(false);
    expect(summary.passedCount).toBe(0);
    expect(summary.totalCount).toBe(28);
  });

  it('全部 10 個單元標準解一起載入時 runTests("all") 通過全部 28 題測資，且不蓋掉第 14 列既有戰報', () => {
    const gas = loadGasScripts([
      { name: 'Engine.js', code: engineCode },
      { name: 'Tests.js', code: testsCode },
      { name: 'u01/solution.js', code: u01Solution },
      { name: 'u02/solution.js', code: u02Solution },
      { name: 'u03/solution.js', code: u03Solution },
      { name: 'u04/solution.js', code: u04Solution },
      { name: 'u05/solution.js', code: u05Solution },
      { name: 'u06/solution.js', code: u06Solution },
      { name: 'u07/solution.js', code: u07Solution },
      { name: 'u08/solution.js', code: u08Solution },
      { name: 'u09/solution.js', code: u09Solution },
      { name: 'u10/solution.js', code: u10Solution },
    ]);
    gas.call('initCourseSheets');

    const reportSheet = gas.env.spreadsheet.getSheetByName('測資／戰報')!;
    const existingLogRow = ['2026-12-05T00:00:00.000Z', 7, '測試戰報', '主將', '既有戰報不可被覆寫', '保留檢查', ''];
    reportSheet.getRange(14, 1, 1, 7).setValues([existingLogRow]);

    const summary = gas.call<TestSummary>('runTests', 'all');
    expect(summary.allPassed).toBe(true);
    expect(summary.passedCount).toBe(28);
    expect(summary.totalCount).toBe(28);

    // 確認第 12 列起的【戰報紀錄】與第 14 列既有戰報未被蓋掉
    expect(reportSheet.getRange('A12').getValue()).toBe('【戰報紀錄】');
    expect(reportSheet.getRange('A13').getValue()).toBe('時間');
    expect(reportSheet.getRange(14, 1, 1, 7).getValues()[0]).toEqual(existingLogRow);

    // 確認「測資總表」分頁存在並包含 1 標題列 + 28 筆測資列 = 29 列
    const summarySheet = gas.env.spreadsheet.getSheetByName('測資總表');
    expect(summarySheet).not.toBeNull();
    const summaryRows = summarySheet!.getDataRange().getValues();
    expect(summaryRows).toHaveLength(29);
    expect(summaryRows[0]?.[0]).toBe('測資編號');
    expect(summaryRows[1]?.[0]).toBe('u01-basic');
    expect(summaryRows[28]?.[0]).toBe('u10-hard');
  });
});
