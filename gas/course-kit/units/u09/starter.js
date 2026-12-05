/**
 * 單位 9 起始程式碼：MailApp 戰報寄信與配額防呆（notifyBattleResult）
 *
 * 參數說明：
 * - recipient: 收件人 Email 字串（例如 student01@example.com）
 * - ss: 試算表物件（選填，預設使用目前作用中試算表）
 *
 * 任務目標：
 * 1. 先檢查收件人是否為非空字串且包含 '@'，若無效則不寄信並回傳 { sent: false, reason }
 * 2. 檢查 MailApp 今日剩餘寄信配額是否大於 0，若不足則不寄信並回傳 { sent: false, reason }
 * 3. 從「測資／戰報」讀取目前回合 (E1) 與勝敗狀態 (G1)，並從「單位資料」讀取主將血量 (F2/G2)
 * 4. 組裝包含回合、血量與狀態的中文主旨與內文，呼叫 MailApp.sendEmail 寄出
 * 5. 寄出後回傳 { sent: true, subject }
 */
function notifyBattleResult(recipient, ss) {
  const book = ss || SpreadsheetApp.getActiveSpreadsheet();
  const report = book.getSheetByName('測資／戰報');
  const units = book.getSheetByName('單位資料');

  // TODO: 請在這裡完成收件人驗證、配額檢查與 MailApp 戰報通知
}
