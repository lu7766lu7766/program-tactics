/**
 * 單位 5 起始程式碼：邊界、障礙與佔據檢查（safeMoveHero）
 *
 * 參數說明：
 * - dx: 水平位移（往右 +1，往左 -1，不動 0）
 * - dy: 垂直位移（往下 +1，往上 -1，不動 0）
 *
 * 任務目標：
 * 1. 從「單位資料」讀取主將目前的座標 x (D2) 與 y (E2)
 * 2. 計算預計前往的座標 (nextX, nextY)
 * 3. 若新座標超出棋盤範圍（x 不在 0..7 或 y 不在 0..5），不改動試算表並直接回傳 false
 * 4. 讀取「棋盤」分頁目標格的文字；若是牆壁 '#'，或是非空且非目標格 '★'（表示有其他單位佔據），不改動試算表並回傳 false
 * 5. 確定可通行後，清空原格、在新格寫入 '主將'、更新 D2 與 E2，並回傳 true
 */
function safeMoveHero(dx, dy, ss) {
  const book = ss || SpreadsheetApp.getActiveSpreadsheet();
  const board = book.getSheetByName('棋盤');
  const units = book.getSheetByName('單位資料');

  // TODO: 請在這裡完成邊界、障礙與佔據檢查後再移動主將
}
