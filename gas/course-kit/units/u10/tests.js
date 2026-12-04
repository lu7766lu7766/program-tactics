/**
 * 單位 10 測資執行捷徑（實際測資定義於 student-sheet/Tests.js 的 runTests）
 *
 * 包含測資：
 * - u10-basic (basic)：回傳 HtmlOutput，標題含「排行榜」且內容含 <table> 與單位資訊
 * - u10-normal (normal)：排序正確（存活高血 > 存活低血 > 倒下）
 * - u10-hard (hard)：單位名稱含 <script>alert(1)</script> 時已正確跳脫防 XSS
 */
function runUnit10(ss) {
  return runTests('u10', ss);
}
