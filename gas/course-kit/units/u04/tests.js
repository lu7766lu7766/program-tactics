/**
 * 單位 4 測資執行捷徑（實際測資定義於 student-sheet/Tests.js 的 runTests）
 *
 * 包含測資：
 * - u04-basic (basic)：向下移動一格至空地回傳 false
 * - u04-normal (normal)：斜向移動並踩上目標格 ★ 回傳 true
 * - u04-hard (hard)：連續兩次移動抵達目標格 ★
 */
function runUnit04(ss) {
  return runTests('u04', ss);
}
