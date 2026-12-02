/**
 * 單位 3 測資執行捷徑（實際測資定義於 student-sheet/Tests.js 的 runTests）
 *
 * 包含測資：
 * - u03-basic (basic)：從 (1, 2) 向右移動一格至 (2, 2)
 * - u03-normal (normal)：從左上角 (0, 0) 向右移動至 (1, 0)
 * - u03-hard (hard)：連續呼叫兩次向右移動，從 (2, 4) 走到 (4, 4)
 */
function runUnit03(ss) {
  return runTests('u03', ss);
}
