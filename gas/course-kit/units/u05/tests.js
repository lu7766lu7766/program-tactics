/**
 * 單位 5 測資執行捷徑（實際測資定義於 student-sheet/Tests.js 的 runTests）
 *
 * 包含測資：
 * - u05-basic (basic)：合法空地移動回傳 true 且座標更新
 * - u05-normal (normal)：撞障礙 '#' 回傳 false 且原格與座標不變
 * - u05-hard (hard)：越界與撞敵人皆回傳 false 且不覆蓋棋盤
 */
function runUnit05(ss) {
  return runTests('u05', ss);
}
