/**
 * 單位 7 標準解：陣列批次讀寫與迴圈範圍攻擊（resolveAreaAttack）
 */
function resolveAreaAttack(ss) {
  const book = ss || SpreadsheetApp.getActiveSpreadsheet();
  const board = book.getSheetByName('棋盤');
  const units = book.getSheetByName('單位資料');

  const lastRow = units.getLastRow();
  if (lastRow < 2) {
    return 0;
  }

  const rows = units.getRange(2, 1, lastRow - 1, 10).getValues();
  let heroRow = null;
  for (let i = 0; i < rows.length; i += 1) {
    if (String(rows[i][2]) === '玩家') {
      heroRow = rows[i];
      break;
    }
  }
  if (!heroRow) {
    return 0;
  }

  const heroX = Number(heroRow[3]);
  const heroY = Number(heroRow[4]);
  const heroAtk = Number(heroRow[7]);
  let hitCount = 0;

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    const faction = String(row[2]);
    const status = String(row[9]);
    const nx = Number(row[3]);
    const ny = Number(row[4]);
    const dist = Math.abs(nx - heroX) + Math.abs(ny - heroY);

    if (faction === 'NPC' && status === '存活' && dist <= 2) {
      const newHp = Math.max(0, Number(row[5]) - heroAtk);
      row[5] = newHp;
      if (newHp === 0) {
        row[9] = '倒下';
        board.getRange(ny + 2, nx + 2).setValue('');
      }
      hitCount += 1;
    }
  }

  units.getRange(2, 1, rows.length, 10).setValues(rows);
  return hitCount;
}
