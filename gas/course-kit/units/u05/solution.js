/**
 * 單位 5 標準解：邊界、障礙與佔據檢查（safeMoveHero）
 */
function safeMoveHero(dx, dy, ss) {
  const book = ss || SpreadsheetApp.getActiveSpreadsheet();
  const board = book.getSheetByName('棋盤');
  const units = book.getSheetByName('單位資料');

  const x = Number(units.getRange('D2').getValue());
  const y = Number(units.getRange('E2').getValue());
  const nextX = x + dx;
  const nextY = y + dy;

  if (nextX < 0 || nextX >= 8 || nextY < 0 || nextY >= 6) {
    return false;
  }

  const targetValue = String(board.getRange(nextY + 2, nextX + 2).getValue() || '').trim();
  if (targetValue === '#' || (targetValue !== '' && targetValue !== '★')) {
    return false;
  }

  board.getRange(y + 2, x + 2).setValue('');
  board.getRange(nextY + 2, nextX + 2).setValue('主將');
  units.getRange('D2').setValue(nextX);
  units.getRange('E2').setValue(nextY);

  return true;
}
