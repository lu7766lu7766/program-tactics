# 單位 9 三層提示：`MailApp` 寄信通知與配額防呆

## 第一層：概念提示
在 GAS 裡寄送戰報 Email 只需要用到 `MailApp` 服務，但實際在學校網域執行時，必須先做好兩道保護才不會出錯或浪費額度：
- **檢查收件人格式**：至少要確認傳入的是非空字串且裡面包含 `'@'` 符號；格式不合法時立刻提早回傳 `{ sent: false, reason }`，不要硬呼叫寄信。
- **檢查每日寄信配額**：免費帳號與教育帳號每天都有寄信上限，可用 `MailApp.getRemainingDailyQuota()` 先查詢剩餘封數；如果小於等於 `0`，就安全降級不寄信。
- **從試算表收集戰況**：把「測資／戰報」的回合數（`E1`）、勝敗狀態（`G1`）以及「單位資料」主將血量（`F2`/`G2`）組進中文主旨與內文，再交給 `MailApp.sendEmail(收件人, 主旨, 內文)`。

## 第二層：虛擬碼
```text
函式 notifyBattleResult(recipient, ss)：
  整理收件人字串 addr
  如果 addr 為空 或 不包含 '@'：
    回傳 { sent: false, reason: '收件人 Email 格式無效' }

  如果 MailApp.getRemainingDailyQuota() <= 0：
    回傳 { sent: false, reason: '今日寄信配額已用完' }

  從「測資／戰報」讀出 round (E1)、status (G1)
  從「單位資料」讀出 hp (F2)、maxHp (G2)
  組出含回合、血量與狀態的 subject 與 body

  呼叫 MailApp.sendEmail(addr, subject, body)
  回傳 { sent: true, subject }
```

## 第三層：填空引導
```js
function notifyBattleResult(recipient, ss) {
  const book = ss || SpreadsheetApp.getActiveSpreadsheet();
  const report = book.getSheetByName('測資／戰報');
  const units = book.getSheetByName('單位資料');

  const addr = typeof recipient === 'string' ? recipient.trim() : '';
  if (!addr || addr.indexOf('@') === -1) {
    return { sent: false, reason: '收件人 Email 格式無效' };
  }

  if (______) { // 提示：檢查 MailApp.getRemainingDailyQuota() <= 0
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
```
