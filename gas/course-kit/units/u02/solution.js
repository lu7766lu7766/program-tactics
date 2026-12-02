/**
 * 單位 2 標準解：onOpen 自訂選單與「結束回合」按鈕
 */
function onOpen() {
  const ui = SpreadsheetApp.getUi();
  ui.createMenu('戰棋選單')
    .addItem('結束回合', 'endTurn')
    .addToUi();
}

function endTurn() {
  return engineEndTurn();
}
