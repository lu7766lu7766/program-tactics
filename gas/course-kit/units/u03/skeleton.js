/**
 * 單位 3 保底骨架（只留一個空格）
 *
 * 請把程式中的底線空格換成右邊一格的欄號公式（提示：欄號對應 x，棋盤從第 2 欄開始）。
 */
function moveHeroRight(ss) {
  const book = ss || SpreadsheetApp.getActiveSpreadsheet();
  const board = book.getSheetByName('棋盤');
  const units = book.getSheetByName('單位資料');

  const x = units.getRange('D2').getValue();
  const y = units.getRange('E2').getValue();

  board.getRange(y + 2, x + 2).setValue('');
  board.getRange(y + 2, ______).setValue('勇者'); // TODO: 填入右邊一格的欄號公式
  units.getRange('D2').setValue(x + 1);
}
