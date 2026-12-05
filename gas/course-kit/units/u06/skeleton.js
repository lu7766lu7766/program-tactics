/**
 * 單位 6 保底骨架（只留一個空格）
 *
 * 請把程式中的底線空格換成計算扣血後新血量、且不低於零的運算式。
 */
function attackAdjacent(ss) {
  const book = ss || SpreadsheetApp.getActiveSpreadsheet();
  const board = book.getSheetByName('棋盤');
  const units = book.getSheetByName('單位資料');

  const heroX = Number(units.getRange('D2').getValue());
  const heroY = Number(units.getRange('E2').getValue());
  const heroAtk = Number(units.getRange('H2').getValue());

  const enemyX = Number(units.getRange('D3').getValue());
  const enemyY = Number(units.getRange('E3').getValue());
  const enemyHp = Number(units.getRange('F3').getValue());
  const enemyStatus = String(units.getRange('J3').getValue());

  const distance = Math.abs(heroX - enemyX) + Math.abs(heroY - enemyY);
  if (enemyStatus === '倒下' || distance !== 1) {
    return { hit: false, damage: 0, defeated: false };
  }

  const newHp = ______; // TODO: 填入扣血且不小於零的血量算式
  units.getRange('F3').setValue(newHp);

  const defeated = newHp === 0;
  if (defeated) {
    units.getRange('J3').setValue('倒下');
    board.getRange(enemyY + 2, enemyX + 2).setValue('');
  }

  return { hit: true, damage: heroAtk, defeated: defeated };
}
