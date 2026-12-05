/**
 * 單位 9 標準解：MailApp 戰報寄信與配額防呆（notifyBattleResult）
 */
function notifyBattleResult(recipient, ss) {
  const book = ss || SpreadsheetApp.getActiveSpreadsheet();
  const report = book.getSheetByName('測資／戰報');
  const units = book.getSheetByName('單位資料');

  const addr = typeof recipient === 'string' ? recipient.trim() : '';
  if (!addr || addr.indexOf('@') === -1) {
    return { sent: false, reason: '收件人 Email 格式無效' };
  }

  if (MailApp.getRemainingDailyQuota() <= 0) {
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
