/**
 * 單位 3 起始程式碼：getRange / getValue / setValue — 讓單位向右移動一格
 *
 * 座標慣例：
 * - 0-based (x, y) 對應「棋盤」分頁的 row = y + 2, col = x + 2
 * - 「單位資料」分頁第 2 列為勇者：D2 是 x，E2 是 y
 */
function moveHeroRight(ss) {
  const book = ss || SpreadsheetApp.getActiveSpreadsheet();
  const board = book.getSheetByName('棋盤');
  const units = book.getSheetByName('單位資料');

  // TODO:
  // 1. 用 units.getRange('D2').getValue() 取得勇者目前的 x
  // 2. 用 units.getRange('E2').getValue() 取得勇者目前的 y
  // 3. 用 board.getRange(y + 2, x + 2).setValue('') 清空原本的格子
  // 4. 用 board.getRange(y + 2, x + 3).setValue('勇者') 把勇者畫到右邊一格
  // 5. 用 units.getRange('D2').setValue(x + 1) 更新勇者的 x 座標
}
