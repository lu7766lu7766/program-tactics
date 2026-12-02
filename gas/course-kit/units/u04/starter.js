/**
 * 單位 4 起始程式碼：getRange / getValue / setValue 進階 — 依位移移動並檢查目標格
 *
 * 參數說明：
 * - dx: 水平位移（往右為 +1，往左為 -1，不動為 0）
 * - dy: 垂直位移（往下為 +1，往上為 -1，不動為 0）
 *
 * 任務目標：
 * 1. 讀取勇者目前座標 (x, y)（單位資料 D2 與 E2）
 * 2. 算出新座標 nextX = x + dx、nextY = y + dy
 * 3. 在寫入 '勇者' 之前，先用 getValue() 讀取目標格的內容 targetValue
 * 4. 清空原格、在新格寫入 '勇者'，並更新 D2 與 E2
 * 5. 回傳 targetValue === '★'（是否踩到目標格）
 */
function moveHeroBy(dx, dy, ss) {
  const book = ss || SpreadsheetApp.getActiveSpreadsheet();
  const board = book.getSheetByName('棋盤');
  const units = book.getSheetByName('單位資料');

  // TODO: 請在這裡完成移動與目標格檢查
}
