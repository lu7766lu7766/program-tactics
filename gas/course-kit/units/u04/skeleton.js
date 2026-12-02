/**
 * 單位 4 保底骨架（只留一個空格）
 *
 * 請把程式中的底線空格換成新格子的試算表「列號」公式（提示：列號對應 y，棋盤從第 2 列開始）。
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
  board.getRange(______, nextX + 2).setValue('勇者'); // TODO: 將左側空格換成：nextY + 2
  units.getRange('D2').setValue(nextX);
  units.getRange('E2').setValue(nextY);

  return targetValue === '★';
}
