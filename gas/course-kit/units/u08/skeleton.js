/**
 * 單位 8 保底骨架（只留一個空格）
 *
 * 請把程式中的底線空格換成從表單欄位集合讀取行動名稱的屬性存取語法。
 */
function onFormSubmit(e, ss) {
  const book = ss || SpreadsheetApp.getActiveSpreadsheet();
  const board = book.getSheetByName('棋盤');
  const units = book.getSheetByName('單位資料');
  const report = book.getSheetByName('測資／戰報');

  const named = e && e.namedValues ? e.namedValues : {};
  const actionVal = ______; // TODO: 從表單物件取出指令欄位的值
  const action = String(Array.isArray(actionVal) ? (actionVal[0] !== undefined ? actionVal[0] : '') : actionVal || '').trim();

  let ok = false;
  let message = '';

  if (action === '移動') {
    const rawDx = Array.isArray(named.dx) ? named.dx[0] : named.dx;
    const rawDy = Array.isArray(named.dy) ? named.dy[0] : named.dy;
    const dx = rawDx === undefined || rawDx === '' ? NaN : Number(rawDx);
    const dy = rawDy === undefined || rawDy === '' ? NaN : Number(rawDy);

    if (!Number.isFinite(dx) || !Number.isFinite(dy)) {
      message = '表單位移數值無效';
    } else {
      const x = Number(units.getRange('D2').getValue());
      const y = Number(units.getRange('E2').getValue());
      const nextX = x + dx;
      const nextY = y + dy;

      if (nextX < 0 || nextX >= 8 || nextY < 0 || nextY >= 6) {
        message = '移動超出棋盤邊界 (' + nextX + ', ' + nextY + ')';
      } else {
        const targetValue = String(board.getRange(nextY + 2, nextX + 2).getValue() || '').trim();
        if (targetValue === '#' || (targetValue !== '' && targetValue !== '★')) {
          message = '目標格受阻無法移動：' + targetValue;
        } else {
          board.getRange(y + 2, x + 2).setValue('');
          board.getRange(nextY + 2, nextX + 2).setValue('主將');
          units.getRange('D2').setValue(nextX);
          units.getRange('E2').setValue(nextY);
          ok = true;
          message = '表單指令移動主將至 (' + nextX + ', ' + nextY + ')';
        }
      }
    }
  } else if (action === '攻擊') {
    if (units.getLastRow() < 3) {
      message = '找不到可攻擊的敵方單位';
    } else {
      const heroX = Number(units.getRange('D2').getValue());
      const heroY = Number(units.getRange('E2').getValue());
      const heroAtk = Number(units.getRange('H2').getValue());
      const enemyX = Number(units.getRange('D3').getValue());
      const enemyY = Number(units.getRange('E3').getValue());
      const enemyHp = Number(units.getRange('F3').getValue());
      const enemyStatus = String(units.getRange('J3').getValue());
      const dist = Math.abs(heroX - enemyX) + Math.abs(heroY - enemyY);

      if (enemyStatus === '倒下' || dist !== 1) {
        message = '攻擊無效：目標已倒下或不在相鄰一格';
      } else {
        const newHp = Math.max(0, enemyHp - heroAtk);
        units.getRange('F3').setValue(newHp);
        if (newHp === 0) {
          units.getRange('J3').setValue('倒下');
          board.getRange(enemyY + 2, enemyX + 2).setValue('');
        }
        ok = true;
        message = '表單指令攻擊命中，敵人剩餘 HP ' + newHp;
      }
    }
  } else {
    message = '不支援的表單行動：' + (action || '空白');
  }

  const currentRound = Number(report.getRange('E1').getValue() || 0);
  const logRow = Math.max(14, report.getLastRow() + 1);
  report.getRange(logRow, 1, 1, 7).setValues([[new Date().toISOString(), currentRound, '表單指令', '主將', message, action || '無', '']]);

  return { ok: ok, action: action, message: message };
}
