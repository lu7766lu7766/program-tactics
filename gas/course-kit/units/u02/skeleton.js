/**
 * 單位 2 保底骨架（只留一個空格）
 *
 * 請把程式中的底線空格換成選單按鈕要顯示的名稱「結束回合」。
 */
function onOpen() {
  const ui = SpreadsheetApp.getUi();
  ui.createMenu('戰棋選單')
    .addItem('______', 'endTurn') // TODO: 將左側空格換成：結束回合
    .addToUi();
}

function endTurn() {
  return engineEndTurn();
}
