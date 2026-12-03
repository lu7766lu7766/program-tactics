/**
 * 單位 4 起始程式碼：getRange / getValue / setValue 進階 — 依位移移動並檢查目標格
 *
 * 參數說明：
 * - dx: 水平位移（往右為 +1，往左為 -1，不動為 0）
 * - dy: 垂直位移（往下為 +1，往上為 -1，不動為 0）
 *
 * 任務目標：
 * 1. 讀取主將目前的座標 x、y（在「單位資料」分頁的 D2 與 E2）
 * 2. 依據位移 dx、dy 算出移動後的新座標
 * 3. 在覆蓋目標格之前，先讀取「棋盤」目標格原本的內容
 * 4. 清空原本的格子、在新格寫入 '主將'，並更新 D2 與 E2 為新座標
 * 5. 回傳是否踩到目標格 '★'（布林值 true 或 false）
 */
function moveHeroBy(dx, dy, ss) {
  const book = ss || SpreadsheetApp.getActiveSpreadsheet();
  const board = book.getSheetByName('棋盤');
  const units = book.getSheetByName('單位資料');

  // TODO: 請在這裡完成移動與目標格檢查
}
