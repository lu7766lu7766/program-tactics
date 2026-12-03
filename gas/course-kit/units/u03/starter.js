/**
 * 單位 3 起始程式碼：getRange / getValue / setValue — 讓單位向右移動一格
 *
 * 座標慣例：
 * - 0-based 座標 (0, 0) 位於「棋盤」分頁的 B2（第 2 列、第 2 欄）
 * - 「單位資料」分頁第 2 列為主將：D2 是 x，E2 是 y
 */
function moveHeroRight(ss) {
  const book = ss || SpreadsheetApp.getActiveSpreadsheet();
  const board = book.getSheetByName('棋盤');
  const units = book.getSheetByName('單位資料');

  // TODO:
  // 1. 讀出主將目前的 x 座標（在「單位資料」分頁的 D2）
  // 2. 讀出主將目前的 y 座標（在「單位資料」分頁的 E2）
  // 3. 清空「棋盤」分頁上主將原本所在的格子
  // 4. 在「棋盤」分頁右邊一格寫入 '主將'
  // 5. 更新「單位資料」分頁的 D2，讓主將的 x 座標加 1
}
