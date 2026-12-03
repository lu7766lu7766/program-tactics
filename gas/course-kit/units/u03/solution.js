/**
 * 單位 3 標準解：getRange / getValue / setValue — 讓單位向右移動一格
 */
function moveHeroRight(ss) {
  const book = ss || SpreadsheetApp.getActiveSpreadsheet();
  const board = book.getSheetByName('棋盤');
  const units = book.getSheetByName('單位資料');

  const x = units.getRange('D2').getValue();
  const y = units.getRange('E2').getValue();

  board.getRange(y + 2, x + 2).setValue('');
  board.getRange(y + 2, x + 3).setValue('主將');
  units.getRange('D2').setValue(x + 1);
}
