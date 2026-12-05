# 單位 8 三層提示：表單事件 `onFormSubmit` 與戰報寫入

## 第一層：概念提示
當 Google 表單收到玩家填寫的行動指令，且在 Apps Script 設定好「試算表 → 提交表單時」的可安裝觸發器後，GAS 才會自動把答案打包成事件物件 `e` 傳進 `onFormSubmit(e)`（若學校網域封鎖觸發器，則改由自訂選單手動觸發）：
- **事件資料格式**：表單欄位都在 `e.namedValues` 裡面，而且每個欄位的值通常是一個陣列（例如 `['1']`），讀出來記得用 `Number(...)` 轉成數字再做加減。
- **獨立運作原則**：這個函式自己就可以處理「移動防呆」或「相鄰攻擊」，不要假設外部一定有別的學生函式存在。
- **異常不能當機**：遇到不認識的行動名稱（如 `'撤退'`）或撞牆移動時，不要拋出錯誤，而是設定 `ok = false` 並把原因記進戰報。
- **戰報追加列號**：在「測資／戰報」分頁中，第 13 列是戰報標題，新戰報應該從第 14 列或目前最後一列的下一列開始寫入。

## 第二層：虛擬碼
```text
函式 onFormSubmit(e, ss)：
  從 e.namedValues 取出 行動、dx、dy
  設定 ok = false、message = ''

  如果 行動 === '移動'：
    將 dx、dy 轉成數字並驗證是否為有效數值
    讀取主將座標並計算 nextX、nextY
    檢查邊界 (0..7, 0..5) 與棋盤目標格是否可走
    若合法則移動主將、更新 D2/E2、設 ok = true
  否則如果 行動 === '攻擊'：
    讀取主將與第 3 列敵人資料，檢查敵人存活且曼哈頓距離為 1
    若合法則扣血（最低 0），歸零時改「倒下」並清棋盤，設 ok = true
  否則：
    設定無效行動訊息

  將 [時間, 回合, '表單指令', '主將', message, action, ''] 寫入戰報第 14 列起下一空白列
  回傳 { ok, action, message }
```

## 第三層：填空引導
```js
function onFormSubmit(e, ss) {
  const book = ss || SpreadsheetApp.getActiveSpreadsheet();
  const board = book.getSheetByName('棋盤');
  const units = book.getSheetByName('單位資料');
  const report = book.getSheetByName('測資／戰報');

  const named = e && e.namedValues ? e.namedValues : {};
  const actionVal = ______; // 提示：從 named 取出 '行動' 欄位（named['行動']）
  const action = String(Array.isArray(actionVal) ? (actionVal[0] !== undefined ? actionVal[0] : '') : actionVal || '').trim();
  // ...其餘依虛擬碼完成移動、攻擊與戰報寫入
}
```
