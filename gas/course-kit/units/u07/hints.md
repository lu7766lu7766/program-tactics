# 單位 7 三層提示：批次讀寫與迴圈範圍攻擊

## 第一層：概念提示
當棋盤上一次有好幾個敵人時，一格一格呼叫 `getRange().getValue()` 會又慢又麻煩。GAS 最實用的技巧是「整張表一次搬進記憶體，改完再一次寫回去」：
- **一次讀出二維陣列**：`getValues()` 會回傳陣列包陣列，例如 `rows[i]` 代表第 `i` 個單位那一列。
- **欄位索引從 `0` 開始**：在「單位資料」分頁裡，A 欄（單位ID）是索引 `0`，陣營在索引 `2`、x/y 在 `3` 與 `4`、HP 在 `5`、攻擊力在 `7`、狀態在 `9`。
- **條件過濾三合一**：用 `for` 迴圈看過每一列，只有「陣營是 NPC」、「狀態是存活」、「曼哈頓距離不超過 2」三個條件同時成立時，才扣血並讓命中計數加 1。
- **一次寫回試算表**：迴圈全部算完之後，再用 `setValues(rows)` 把更新好的二維陣列整批寫回試算表。

## 第二層：虛擬碼
```text
函式 resolveAreaAttack(ss)：
  取得「單位資料」最後一列 lastRow；若 < 2 回傳 0
  用 getValues() 讀出第 2 列到最後一列的 10 欄資料 rows
  在 rows 中找出玩家主將的 heroX、heroY、heroAtk
  宣告 hitCount = 0

  對 rows 的每一列 row 執行迴圈：
    讀取 faction = row[2]、status = row[9]、nx = row[3]、ny = row[4]
    計算 dist = |nx - heroX| + |ny - heroY|
    如果 faction === 'NPC' 且 status === '存活' 且 dist <= 2：
      計算 newHp = Math.max(0, row[5] - heroAtk)
      更新 row[5] = newHp
      如果 newHp === 0：
        更新 row[9] = '倒下'
        清空棋盤 (ny + 2, nx + 2)
      hitCount += 1

  用 setValues(rows) 一次寫回「單位資料」
  回傳 hitCount
```

## 第三層：填空引導
```js
function resolveAreaAttack(ss) {
  const book = ss || SpreadsheetApp.getActiveSpreadsheet();
  const board = book.getSheetByName('棋盤');
  const units = book.getSheetByName('單位資料');

  const lastRow = units.getLastRow();
  if (lastRow < 2) {
    return 0;
  }

  const rows = units.getRange(2, 1, lastRow - 1, 10).getValues();
  let heroRow = null;
  for (let i = 0; i < rows.length; i += 1) {
    if (String(rows[i][2]) === '玩家') {
      heroRow = rows[i];
      break;
    }
  }
  if (!heroRow) {
    return 0;
  }

  const heroX = Number(heroRow[3]);
  const heroY = Number(heroRow[4]);
  const heroAtk = Number(heroRow[7]);
  let hitCount = 0;

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    const faction = String(row[2]);
    const status = String(row[9]);
    const nx = Number(row[3]);
    const ny = Number(row[4]);
    const dist = Math.abs(nx - heroX) + Math.abs(ny - heroY);

    if (faction === 'NPC' && status === '存活' && ______) { // 提示：填入距離小於等於 2 的條件（dist <= 2）
      const newHp = Math.max(0, Number(row[5]) - heroAtk);
      row[5] = newHp;
      if (newHp === 0) {
        row[9] = '倒下';
        board.getRange(ny + 2, nx + 2).setValue('');
      }
      hitCount += 1;
    }
  }

  units.getRange(2, 1, rows.length, 10).setValues(rows);
  return hitCount;
}
```
