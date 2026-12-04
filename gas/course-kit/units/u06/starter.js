/**
 * 單位 6 起始程式碼：曼哈頓距離與近戰攻擊結算（attackAdjacent）
 *
 * 任務目標：
 * 1. 從「單位資料」讀取第 2 列主將的座標與攻擊力，以及第 3 列敵人的座標、血量與狀態
 * 2. 若敵人狀態已經是「倒下」，或主將與敵人的曼哈頓距離不等於 1，不扣血並回傳未命中物件
 * 3. 若距離剛好為 1 且敵人存活：扣除主將攻擊力（血量最低為 0），將新血量寫回 F3
 * 4. 若敵人血量歸零，將 J3 改為「倒下」並清空敵人所在棋盤格
 * 5. 回傳結算物件 { hit, damage, defeated }
 */
function attackAdjacent(ss) {
  const book = ss || SpreadsheetApp.getActiveSpreadsheet();
  const board = book.getSheetByName('棋盤');
  const units = book.getSheetByName('單位資料');

  // TODO: 請在這裡完成距離判定與攻擊扣血結算
}
