/**
 * 單位 8 起始程式碼：表單事件驅動與戰報寫入（onFormSubmit）
 *
 * 參數說明：
 * - e: 表單送出事件物件，包含 e.namedValues（例如 行動、dx、dy）
 * - ss: 試算表物件（選填，預設使用目前作用中試算表）
 *
 * 任務目標：
 * 1. 從 e.namedValues 解析「行動」（'移動' 或 '攻擊'）以及位移 dx、dy（轉為數字）
 * 2. 若為 '移動'：獨立檢查邊界 (0..7, 0..5) 與目標格阻擋，合法時移動主將並更新 D2/E2
 * 3. 若為 '攻擊'：獨立檢查第 3 列敵人是否存活且曼哈頓距離為 1，命中時扣血並處理擊倒與清格
 * 4. 若為其他無效行動或位移無效／受阻，不可丟出例外，改以失敗狀態收尾
 * 5. 無論成功或失敗，皆從「測資／戰報」第 14 列起追加一筆戰報紀錄，並回傳 { ok, action, message }
 */
function onFormSubmit(e, ss) {
  const book = ss || SpreadsheetApp.getActiveSpreadsheet();
  const board = book.getSheetByName('棋盤');
  const units = book.getSheetByName('單位資料');
  const report = book.getSheetByName('測資／戰報');

  // TODO: 請在這裡完成表單事件解析、獨立結算移動或攻擊，以及戰報紀錄寫入
}
