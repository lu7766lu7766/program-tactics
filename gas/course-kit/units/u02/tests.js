/**
 * 單位 2 測資執行捷徑（實際測資定義於 student-sheet/Tests.js 的 runTests）
 *
 * 包含測資：
 * - u02-basic (basic)：onOpen 建立「戰棋選單」與「結束回合」項目（對應 endTurn）
 * - u02-normal (normal)：endTurn() 觸發回合結算並推進回合數
 */
function runUnit02(ss) {
  return runTests('u02', ss);
}
