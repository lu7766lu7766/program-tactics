# 單位 4 三層提示：依位移移動並讀取目標格內容

## 第一層：概念提示
上個單位我們寫死了「只能往右走 (`x + 3`)」，今天改成把移動量變成參數 `(dx, dy)`：
- 目標座標：`nextX = x + dx`、`nextY = y + dy`（試算表位置一樣是列號 `nextY + 2`、欄號 `nextX + 2`）。
- **讀取順序很重要**：一定要「先用 `getValue()` 看目標格上有沒有 `★`，再把 `'主將'` 寫進去覆蓋它」！一旦覆蓋了，原本的 `★` 就讀不到了。
- 最後用 `===` 比較讀取到的內容是否等於 `'★'`（例如 `return targetValue === '★';`），就會回傳布林值 `true` 或 `false`。

## 第二層：虛擬碼
```text
函式 moveHeroBy(dx, dy, ss)：
  讀出主將目前的 x 與 y
  計算 nextX = x + dx、nextY = y + dy
  在覆蓋前，先讀取棋盤 (nextY + 2, nextX + 2) 的內容存成 targetValue

  把原格 (y + 2, x + 2) 清空為 ''
  把新格 (nextY + 2, nextX + 2) 寫入 '主將'
  把單位資料 D2 更新成 nextX，E2 更新成 nextY

  回傳 (targetValue === '★')
```

## 第三層：填空引導
```js
function moveHeroBy(dx, dy, ss) {
  const book = ss || SpreadsheetApp.getActiveSpreadsheet();
  const board = book.getSheetByName('棋盤');
  const units = book.getSheetByName('單位資料');

  const x = units.getRange('D2').getValue();
  const y = units.getRange('E2').getValue();
  const nextX = x + dx;
  const nextY = y + dy;

  const targetValue = board.getRange(nextY + 2, nextX + 2).getValue();

  board.getRange(y + 2, x + 2).setValue('');
  board.getRange(______, nextX + 2).setValue('主將'); // 提示：新格子的列號是 nextY + 2
  units.getRange('D2').setValue(nextX);
  units.getRange('E2').setValue(nextY);

  return targetValue === '★';
}
```
