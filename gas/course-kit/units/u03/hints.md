# 單位 3 三層提示：`getRange` / `getValue` / `setValue` 讓單位移動

## 第一層：概念提示
在試算表上移動一個棋子，其實分成「擦掉舊位置 → 畫上新位置 → 記錄新座標」三件事：
1. `sheet.getRange('D2').getValue()`：用 A1 位置讀出儲存格裡的值；`sheet.getRange('D2').setValue(新值)` 則可把新座標寫回儲存格。
2. `sheet.getRange(row, col).setValue('...')`：用列號 `row`、欄號 `col` 寫入文字（寫入空字串 `''` 即清空）。
3. 我們棋盤的 `(x, y)` 是從 `0` 開始算的，而且棋盤左上角從 **`B2`（第 2 列、第 2 欄）** 開始，所以：
   - 目前位置：`row = y + 2`、`col = x + 2`
   - 右邊一格：`x` 多 1，所以 `col = (x + 1) + 2 = x + 3`

## 第二層：虛擬碼
```text
取得棋盤分頁 board 與單位資料分頁 units
讀出勇者目前的 x = units 的 D2
讀出勇者目前的 y = units 的 E2

把 board 的 (y + 2, x + 2) 設成空白 ''
把 board 的 (y + 2, x + 3) 設成 '勇者'
把 units 的 D2 更新成 x + 1
```

## 第三層：填空引導
```js
function moveHeroRight(ss) {
  const book = ss || SpreadsheetApp.getActiveSpreadsheet();
  const board = book.getSheetByName('棋盤');
  const units = book.getSheetByName('單位資料');

  const x = units.getRange('D2').getValue();
  const y = units.getRange('E2').getValue();

  board.getRange(y + 2, x + 2).setValue('');
  board.getRange(y + 2, ______).setValue('勇者'); // 填入 x + 3
  units.getRange('D2').setValue(x + 1);
}
```
> 常見卡關：如果忘記更新 `units.getRange('D2').setValue(x + 1)`，執行第 2 次時勇者會又從舊座標出發，過不了第 3 題測資喔！
