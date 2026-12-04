# 單位 5 三層提示：邊界、障礙與佔據檢查

## 第一層：概念提示
上一個單位的移動沒有設防，主將可能會走進第 A 欄標題、撞穿 `#` 牆壁，甚至直接把 `黃巾兵` 蓋掉！
這個單位我們要幫主將加上「先檢查、再移動」的煞車機制：
- **檢查順序 1（棋盤邊界）**：棋盤共有 8 欄（`0` 到 `7`）與 6 列（`0` 到 `5`）。必須先確認預計座標沒有小於 `0` 或超出邊界，才可以去呼叫 `board.getRange(...)`（否則在邊界外可能會讀錯儲存格甚至出錯）。
- **檢查順序 2（目標格內容）**：只有「空字串 `''`」或「目標星號 `'★'`」可以踩上去；如果是 `'#'` 或其他單位名字，就表示此路不通。
- 只要任一項檢查不通過，就立刻 `return false;` 提前結束函式，這樣後面的清空與寫入動作都不會執行。

## 第二層：虛擬碼
```text
函式 safeMoveHero(dx, dy, ss)：
  讀出主將目前的 x 與 y
  計算 nextX = x + dx、nextY = y + dy

  如果 nextX < 0 或 nextX >= 8 或 nextY < 0 或 nextY >= 6：
    回傳 false（不改動任何格子）

  讀取棋盤 (nextY + 2, nextX + 2) 的文字 targetValue
  如果 targetValue 是 '#'，或 (targetValue 不是空字串 且 targetValue 不是 '★')：
    回傳 false（不改動任何格子）

  把原格 (y + 2, x + 2) 設為空字串 ''
  把新格 (nextY + 2, nextX + 2) 設為 '主將'
  把單位資料 D2 更新成 nextX，E2 更新成 nextY
  回傳 true
```

## 第三層：填空引導
```js
function safeMoveHero(dx, dy, ss) {
  const book = ss || SpreadsheetApp.getActiveSpreadsheet();
  const board = book.getSheetByName('棋盤');
  const units = book.getSheetByName('單位資料');

  const x = Number(units.getRange('D2').getValue());
  const y = Number(units.getRange('E2').getValue());
  const nextX = x + dx;
  const nextY = y + dy;

  if (nextX < 0 || nextX >= 8 || nextY < 0 || nextY >= 6) {
    return false;
  }

  const targetValue = String(board.getRange(nextY + 2, nextX + 2).getValue() || '').trim();
  if (______ || (targetValue !== '' && targetValue !== '★')) { // 提示：填入判斷 targetValue 是否為 '#' 的比較式
    return false;
  }

  board.getRange(y + 2, x + 2).setValue('');
  board.getRange(nextY + 2, nextX + 2).setValue('主將');
  units.getRange('D2').setValue(nextX);
  units.getRange('E2').setValue(nextY);

  return true;
}
```
