/**
 * 單位 6 測資執行捷徑（實際測資定義於 student-sheet/Tests.js 的 runTests）
 *
 * 包含測資：
 * - u06-basic (basic)：距離 1 攻擊存活黃巾兵，扣血且 hit=true、defeated=false
 * - u06-normal (normal)：距離大於 1 揮空，hit=false 且敵人血量不變
 * - u06-hard (hard)：最後一擊歸零、狀態改「倒下」並清棋盤，再攻已倒下目標回傳 hit=false
 */
function runUnit06(ss) {
  return runTests('u06', ss);
}
