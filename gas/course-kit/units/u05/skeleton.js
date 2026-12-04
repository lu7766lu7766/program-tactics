/**
 * 單位 5 保底骨架（只留一個空格）
 *
 * 請把程式中的底線空格換成「目標格為牆壁符號」的比較運算式。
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
  if (______ || (targetValue !== '' && targetValue !== '★')) { // TODO: 填入阻擋不可通行障礙的判斷條件
    return false;
  }

  board.getRange(y + 2, x + 2).setValue('');
  board.getRange(nextY + 2, nextX + 2).setValue('主將');
  units.getRange('D2').setValue(nextX);
  units.getRange('E2').setValue(nextY);

  return true;
}
