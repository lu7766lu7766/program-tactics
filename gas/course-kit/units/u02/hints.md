# 單位 2 三層提示：`onOpen` 自訂選單與「結束回合」

## 第一層：概念提示
- `onOpen()` 是 Google 試算表的**內建事件函式（簡單觸發器）**，只要有人打開試算表，它就會自動執行一次。
- `SpreadsheetApp.getUi()` 可以拿到試算表的「介面遙控器」，讓我們在上方工具列（說明旁邊）加一個自己的選單。
- 選單串接的常用方法：
  - `.createMenu('選單名稱')`：建立自訂選單。
  - `.addItem('按鈕文字', '函式名稱')`：加入按鈕項目，第二個參數**必須是字串**（加引號），而且**不要加小括號**（寫 `'endTurn'`，不是 `'endTurn()'`）。
  - `.addToUi()`：把組裝好的選單真正加到試算表介面上。
- `engineEndTurn()` 是老師在 `Engine.js` 寫好的回合結算函式，在 `endTurn()` 裡直接呼叫並 `return` 它的回傳值即可。

## 第二層：虛擬碼
```text
當試算表開啟時 (onOpen)：
  取得試算表介面 ui
  建立選單「戰棋選單」
  加入按鈕「結束回合」，按下去時執行 endTurn
  把選單加到畫面上 (addToUi)

當按下結束回合 (endTurn)：
  呼叫老師的 engineEndTurn() 結算回合
```

## 第三層：填空引導
```js
function onOpen() {
  const ui = SpreadsheetApp.getUi();
  ui.createMenu('戰棋選單')
    .addItem('______', 'endTurn') // 填入按鈕名稱：結束回合
    .addToUi();
}

function endTurn() {
  return engineEndTurn();
}
```
> 小提醒：想要在選單加上「執行單位 2 測資」的話，也可以多串一行 `.addItem('執行單位 2 測資', 'runTestsU02')`！
