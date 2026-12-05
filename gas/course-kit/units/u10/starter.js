/**
 * 單位 10 起始程式碼：Web App 排行榜與 XSS 防護（doGet）
 *
 * 參數說明：
 * - e: Web App GET 請求事件物件
 * - ss: 試算表物件（選填，預設使用目前作用中試算表）
 *
 * 任務目標：
 * 1. 從「單位資料」讀取所有單位列（第 2 列起）
 * 2. 依規則排序：狀態為「存活」者優先，接著 HP 由高到低，最後依名稱字典序排列
 * 3. 將所有動態文字進行 HTML 跳脫（& < > " '），防止 XSS 腳本注入攻擊
 * 4. 組裝含標題與 <table> 的中文排行榜 HTML 字串
 * 5. 使用 HtmlService 將網頁內容包裝成 HtmlOutput，並設定標題為「戰棋程式課排行榜」後回傳
 */
function doGet(e, ss) {
  const book = ss || SpreadsheetApp.getActiveSpreadsheet();
  const unitsSheet = book.getSheetByName('單位資料');

  // TODO: 請在這裡完成單位排序、HTML 跳脫與 HtmlOutput 網頁回傳
}
