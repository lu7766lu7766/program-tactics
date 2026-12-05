/**
 * 單位 9 保底骨架（只留一個空格）
 *
 * 請把程式中的底線空格換成檢查今日寄信剩餘額度小於等於零的判斷條件。
 */
function notifyBattleResult(recipient, ss) {
  const book = ss || SpreadsheetApp.getActiveSpreadsheet();
  const report = book.getSheetByName('測資／戰報');
  const units = book.getSheetByName('單位資料');

  const addr = typeof recipient === 'string' ? recipient.trim() : '';
  if (!addr || addr.indexOf('@') === -1) {
    return { sent: false, reason: '收件人 Email 格式無效' };
  }

  if (______) { // TODO: 檢查今日剩餘寄信額度是否已耗盡
    return { sent: false, reason: '今日寄信配額已用完' };
  }

  const round = report.getRange('E1').getValue();
  const status = report.getRange('G1').getValue();
  const hp = units.getRange('F2').getValue();
  const maxHp = units.getRange('G2').getValue();

  const subject = '【戰棋戰報】第 ' + round + ' 回合｜' + status + '（主將 HP ' + hp + '/' + maxHp + '）';
  const body =
    '戰棋回合結算通知：\n' +
    '- 目前回合：第 ' + round + ' 回合\n' +
    '- 勝敗狀態：' + status + '\n' +
    '- 主將血量：' + hp + ' / ' + maxHp;

  MailApp.sendEmail(addr, subject, body);
  return { sent: true, subject: subject };
}
