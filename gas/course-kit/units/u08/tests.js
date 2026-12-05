/**
 * 單位 8 測資執行捷徑（實際測資定義於 student-sheet/Tests.js 的 runTests）
 *
 * 包含測資：
 * - u08-basic (basic)：表單送出「移動」成功移動主將、寫入戰報並回傳 ok=true
 * - u08-normal (normal)：表單送出「攻擊」命中相鄰黃巾兵、扣血並寫入戰報
 * - u08-hard (hard)：送出無效行動或撞牆移動不當機，回傳 ok=false 並寫入戰報
 */
function runUnit08(ss) {
  return runTests('u08', ss);
}
