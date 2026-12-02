/**
 * 單位 2 保底骨架（只留一個空格）
 *
 * 請把程式中的底線空格換成這個選單按鈕要顯示的中文名稱（提示：與要觸發的函式名稱 endTurn 意義相同）。
 */
function onOpen() {
  const ui = SpreadsheetApp.getUi();
  ui.createMenu('戰棋選單')
    .addItem('______', 'endTurn') // TODO: 填入選單項目的中文名稱
    .addToUi();
}

function endTurn() {
  return engineEndTurn();
}
