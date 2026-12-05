# 單位 6 三層提示：曼哈頓距離與近戰攻擊結算

## 第一層：概念提示
戰棋遊戲裡的近戰攻擊，不是隨便站在哪裡都能打到敵人，必須剛好在敵人「上下左右相鄰一格」才打得到：
- **曼哈頓距離**：棋盤不能走斜線時，兩點之間的最短步數就是「橫向差距絕對值 + 縱向差距絕對值」，用 `Math.abs(...)` 取絕對值相加，相鄰一格的結果會剛好等於 `1`。
- **血量不可變成負數**：扣血後的數值如果小於 `0`，記得先把它限制在最低 `0`（例如取「計算結果」與 `0` 兩者較大值），避免出現負血量。
- **擊倒處理**：只有當敵人本來存活且本次血量降到 `0` 時，才把狀態欄改為 `'倒下'` 並把棋盤上的敵人字樣清成 `''`。
- **回傳物件**：這次函式不只要回傳布林值，而是要回傳一個包含三個欄位的物件 `{ hit, damage, defeated }`。

## 第二層：虛擬碼
```text
函式 attackAdjacent(ss)：
  讀出主將 (D2, E2) 與攻擊力 (H2)
  讀出敵人 (D3, E3)、血量 (F3) 與狀態 (J3)

  計算曼哈頓距離 distance = |heroX - enemyX| + |heroY - enemyY|
  如果 敵人狀態 === '倒下' 或 distance !== 1：
    回傳 { hit: false, damage: 0, defeated: false }

  newHp = Math.max(0, enemyHp - heroAtk)
  把 newHp 寫回 F3

  如果 newHp === 0：
    把 J3 寫為 '倒下'
    清空棋盤 (enemyY + 2, enemyX + 2) 為 ''

  回傳 { hit: true, damage: heroAtk, defeated: (newHp === 0) }
```

## 第三層：填空引導
```js
function attackAdjacent(ss) {
  const book = ss || SpreadsheetApp.getActiveSpreadsheet();
  const board = book.getSheetByName('棋盤');
  const units = book.getSheetByName('單位資料');

  const heroX = Number(units.getRange('D2').getValue());
  const heroY = Number(units.getRange('E2').getValue());
  const heroAtk = Number(units.getRange('H2').getValue());

  const enemyX = Number(units.getRange('D3').getValue());
  const enemyY = Number(units.getRange('E3').getValue());
  const enemyHp = Number(units.getRange('F3').getValue());
  const enemyStatus = String(units.getRange('J3').getValue());

  const distance = Math.abs(heroX - enemyX) + Math.abs(heroY - enemyY);
  if (enemyStatus === '倒下' || distance !== 1) {
    return { hit: false, damage: 0, defeated: false };
  }

  const newHp = ______; // 提示：用 Math.max(0, enemyHp - heroAtk) 避免負血量
  units.getRange('F3').setValue(newHp);

  const defeated = newHp === 0;
  if (defeated) {
    units.getRange('J3').setValue('倒下');
    board.getRange(enemyY + 2, enemyX + 2).setValue('');
  }

  return { hit: true, damage: heroAtk, defeated: defeated };
}
```
