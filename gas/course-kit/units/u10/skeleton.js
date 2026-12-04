/**
 * 單位 10 保底骨架（只留一個空格）
 *
 * 請把程式中的底線空格換成將 HTML 字串包裝為網頁輸出物件的 GAS 服務呼叫。
 */
function doGet(e, ss) {
  const book = ss || SpreadsheetApp.getActiveSpreadsheet();
  const unitsSheet = book.getSheetByName('單位資料');

  const lastRow = unitsSheet.getLastRow();
  const rows = lastRow >= 2 ? unitsSheet.getRange(2, 1, lastRow - 1, 10).getValues() : [];

  const units = [];
  for (let i = 0; i < rows.length; i += 1) {
    const r = rows[i];
    if (!r[0]) continue;
    units.push({
      id: String(r[0]),
      name: String(r[1]),
      faction: String(r[2]),
      hp: Number(r[5]),
      maxHp: Number(r[6]),
      status: String(r[9] || '存活'),
    });
  }

  units.sort(function (a, b) {
    const aAlive = a.status === '存活' ? 0 : 1;
    const bAlive = b.status === '存活' ? 0 : 1;
    if (aAlive !== bAlive) {
      return aAlive - bAlive;
    }
    if (b.hp !== a.hp) {
      return b.hp - a.hp;
    }
    if (a.name < b.name) return -1;
    if (a.name > b.name) return 1;
    return 0;
  });

  const escapeHtml = function (val) {
    return String(val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  };

  let bodyRows = '';
  for (let i = 0; i < units.length; i += 1) {
    const u = units[i];
    bodyRows +=
      '<tr><td>' +
      (i + 1) +
      '</td><td>' +
      escapeHtml(u.name) +
      '</td><td>' +
      escapeHtml(u.faction) +
      '</td><td>' +
      escapeHtml(u.hp) +
      ' / ' +
      escapeHtml(u.maxHp) +
      '</td><td>' +
      escapeHtml(u.status) +
      '</td></tr>';
  }

  const html =
    '<!doctype html><html><head><meta charset="utf-8"><title>戰棋程式課排行榜</title></head><body>' +
    '<h1>戰棋程式課排行榜</h1>' +
    '<table><thead><tr><th>名次</th><th>名稱</th><th>陣營</th><th>HP</th><th>狀態</th></tr></thead><tbody>' +
    bodyRows +
    '</tbody></table></body></html>';

  return ______.setTitle('戰棋程式課排行榜'); // TODO: 將組裝好的網頁字串轉成輸出物件
}
