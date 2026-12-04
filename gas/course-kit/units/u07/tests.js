/**
 * 單位 7 測資執行捷徑（實際測資定義於 student-sheet/Tests.js 的 runTests）
 *
 * 包含測資：
 * - u07-basic (basic)：射程內 1 敵命中、射程外 1 敵無傷，回傳 1
 * - u07-normal (normal)：射程內 2 敵同時受創（其中 1 敵倒下並清棋盤），回傳 2
 * - u07-hard (hard)：已倒下敵人不重複計算；射程內全空回傳 0
 */
function runUnit07(ss) {
  return runTests('u07', ss);
}
