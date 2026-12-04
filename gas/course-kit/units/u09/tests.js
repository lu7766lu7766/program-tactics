/**
 * 單位 9 測資執行捷徑（實際測資定義於 student-sheet/Tests.js 的 runTests）
 *
 * 包含測資：
 * - u09-basic (basic)：合法 Email 寄出 1 封信（主旨與內文含回合與血量），回傳 sent=true
 * - u09-normal (normal)：空白或無 '@' 的 Email 不寄信，回傳 sent=false
 * - u09-hard (hard)：每日配額為 0 時安全降級不丟錯、不寄信，回傳 sent=false
 */
function runUnit09(ss) {
  return runTests('u09', ss);
}
