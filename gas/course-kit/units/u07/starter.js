/**
 * 單位 7 起始程式碼：陣列批次讀寫與迴圈範圍攻擊（resolveAreaAttack）
 *
 * 任務目標：
 * 1. 使用 getValues() 一次讀取「單位資料」第 2 列到最後一列的所有資料
 * 2. 找到主將的座標與攻擊力
 * 3. 用 for 迴圈走訪每一列單位：若為存活的敵方 NPC，且與主將的曼哈頓距離 <= 2，就扣血（最低 0）
 * 4. 若敵人血量歸零，將該列狀態改為「倒下」並清空棋盤上的該敵人儲存格
 * 5. 迴圈結束後，使用 setValues() 一次把更新後的二維陣列寫回「單位資料」，並回傳命中敵人數
 */
function resolveAreaAttack(ss) {
  const book = ss || SpreadsheetApp.getActiveSpreadsheet();
  const board = book.getSheetByName('棋盤');
  const units = book.getSheetByName('單位資料');

  // TODO: 請在這裡使用 getValues / for / setValues 完成範圍攻擊結算
}
