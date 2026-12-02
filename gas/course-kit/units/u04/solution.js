/**
 * 單位 4 標準解：getRange / getValue / setValue 進階 — 依位移移動並檢查目標格
 */
function moveHeroBy(dx, dy, ss) {
  const book = ss || SpreadsheetApp.getActiveSpreadsheet();
  const board = book.getSheetByName('棋盤');
  const units = book.getSheetByName('單位資料');

  const x = units.getRange('D2').getValue();
  const y = units.getRange('E2').getValue();
  const nextX = x + dx;
  const nextY = y + dy;

  const targetValue = board.getRange(nextY + 2, nextX + 2).getValue();

  board.getRange(y + 2, x + 2).setValue('');
  board.getRange(nextY + 2, nextX + 2).setValue('勇者');
  units.getRange('D2').setValue(nextX);
  units.getRange('E2').setValue(nextY);

  return targetValue === '★';
}
