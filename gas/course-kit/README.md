# GAS 課套件（gas/course-kit）

本套件提供高中零基礎 Google Apps Script（GAS）戰棋課程的教學環境、IT 預檢專案、個人練習表範本、單位 1–10 教材與本機 Vitest 驗證。

## 目錄結構

| 路徑 | 用途 |
|---|---|
| `preflight/` | 獨立的 IT 預檢 GAS 專案（含 `Preflight.js`、`WorkerCheck.html`、`appsscript.json`） |
| `student-sheet/` | 個人練習表範本的 GAS 專案（`Engine.js`、`StudentCode.js`、`Tests.js`） |
| `units/u01` ～ `units/u10` | 單位 1–10 教材（起始碼、保底骨架、標準解、測資捷徑、三層提示、7 分鐘講稿） |
| `test/` | 本機 Vitest 測試與記憶體模擬版 `SpreadsheetApp` / `MailApp` / `HtmlService` |

---

## 一、試算表版面規格

每位學生的「個人練習表」固定包含三個分頁：

### 1. `棋盤` 分頁（8×6 格戰棋棋盤）
- **棋盤範圍**：`B2:I7`（共 **8 欄 × 6 列**）。
- **座標標頭**：
  - 第 1 列 `B1:I1` 標示 `x` 座標 `0` 到 `7`（由左至右）。
  - 第 A 欄 `A2:A7` 標示 `y` 座標 `0` 到 `5`（由上至下）。
  - `A1` 標示 `y \ x`；第 9–10 列放置圖例與座標換算小抄。
- **儲存格文字與顏色規則**：

| 格內文字 | 意義 | 背景色 | 文字色 |
|---|---|---|---|
| `""`（空白） | 可通行空地 | `#FFFFFF`（白） | `#0F172A` |
| `"#"` | 障礙物（不可通行） | `#475569`（深灰） | `#FFFFFF` |
| `"★"` | 目標格（主將踩上獲勝） | `#FEF3C7`（淡黃） | `#92400E` |
| `"主將"` | 玩家控制單位（`hero-01`） | `#DBEAFE`（淡藍） | `#1E3A8A` |
| `"黃巾兵"` 等 | 敵方 NPC（如 `slime-01`） | `#FEE2E2`（淡紅） | `#991B1B` |

### 2. `單位資料` 分頁
第 1 列為固定欄位標題，第 2 列固定為玩家主單位 `hero-01`（方便初學者以 `D2`、`E2` 讀寫座標），第 3 列起為敵方 NPC：

| 欄 | A | B | C | D | E | F | G | H | I | J |
|---|---|---|---|---|---|---|---|---|---|---|
| **標題** | `單位ID` | `名稱` | `陣營` | `x` | `y` | `HP` | `最大HP` | `攻擊力` | `移動力` | `狀態` |
| **範例（Row 2）** | `hero-01` | `主將` | `玩家` | `1` | `2` | `20` | `20` | `6` | `2` | `存活` |
| **範例（Row 3）** | `slime-01` | `黃巾兵` | `NPC` | `5` | `2` | `10` | `10` | `3` | `1` | `存活` |

### 3. `測資／戰報` 分頁
- **第 1 列狀態摘要**：`C1` 為目前執行測資的單位代號、`E1` 為目前回合數、`G1` 為勝敗狀態。
- **第 3–10 列【測資結果】**：`runTests(unitId)` 執行後寫入 `測資編號`、`難度`、`測資名稱`、`結果`（通過／未通過）、`詳細說明`、`執行時間`。
- **第 13 列起【戰報紀錄】**：`resolveRound()` / `npcAct()` 每次回合結算後追加一筆時間、回合、事件類型、單位與戰報內容。

---

## 二、單位座標慣例與 A1 標記法換算

本課程一律採用 **0-based 座標系**：
- `x` 為**欄**索引，範圍 `0` 到 `7`（由左至右，共 8 欄）。
- `y` 為**列**索引，範圍 `0` 到 `5`（由上至下，共 6 列）。
- 距離計算採用曼哈頓距離：`|x1 - x2| + |y1 - y2|`。

### 與試算表位置及 A1 標記法換算

因為 `棋盤` 分頁保留第 1 列與第 A 欄作為座標軸標頭，棋盤左上角 `(0, 0)` 位於儲存格 **`B2`**（第 2 列、第 2 欄）：

1. **轉為 `getRange(row, col)` 1-based 參數**：
   - `row = y + 2`
   - `col = x + 2`
2. **轉為儲存格 A1 標記法**：
   - 欄字母 = `String.fromCharCode(66 + x)`（ASCII `66` 為 `'B'`）
   - 列號 = `y + 2`
   - 組合為 `欄字母 + 列號`（實作見 `Engine.js` 的 `toA1(x, y)` 與 `toBoardRowCol(x, y)`）
3. **A1 反向換算為 `(x, y)`**：
   - `x = 欄編號 - 2`（`B→0`, `C→1`, ..., `I→7`）
   - `y = 列號 - 2`（`2→0`, `3→1`, ..., `7→5`）

| 0-based `(x, y)` | `getRange(row, col)` | 儲存格 A1 標記法 |
|---|---|---|
| `(0, 0)` | `getRange(2, 2)` | `B2` |
| `(1, 2)` | `getRange(4, 3)` | `C4` |
| `(6, 2)` | `getRange(4, 8)` | `H4` |
| `(7, 5)` | `getRange(7, 9)` | `I7` |

---

## 三、老師開課前的準備與派發步驟

### 步驟 1：先用真實學生帳號跑一次 IT 預檢（開課前至少 1 週）
1. 請學校 IT 或教師使用網域內的學生測試帳號（例如 `student01@example.edu`），依 [preflight/README.md](./preflight/README.md) 執行 `preflight/` 專案的 5 項實測。
2. 確認「授權未驗證指令碼、可安裝觸發器、MailApp 寄信給自己、部署 Web App、HtmlService Blob Web Worker」哪些通過、哪些被擋，並依據試算表產出的「降級方案」調整對應單元教學方式。

### 步驟 2：建立「個人練習表範本」
1. 用教師帳號在 Google 雲端硬碟建立一份新的空白試算表，命名為例如 `【範本】戰棋 GAS 個人練習表`。
2. 點選上方選單 **擴充功能 → Apps Script**。
3. 在編輯器中：
   - 開啟專案設定勾選「在編輯器中顯示 `appsscript.json` 資訊清單檔案」，貼入 [student-sheet/appsscript.json](./student-sheet/appsscript.json)。
   - 建立三個指令碼檔：`Engine`（貼入 [student-sheet/Engine.js](./student-sheet/Engine.js)）、`StudentCode`（貼入 [student-sheet/StudentCode.js](./student-sheet/StudentCode.js)）、`Tests`（貼入 [student-sheet/Tests.js](./student-sheet/Tests.js)）。
4. 存檔後，在上方函式選單選擇 `initCourseSheets` 並按 **執行**（完成教師帳號授權），確認試算表已自動產生 `棋盤`、`單位資料`、`測資／戰報` 三個分頁與初始棋盤色塊。
5. 將 `StudentCode` 保持在起始狀態，並把試算表的共用權限設為「同網域內知道連結的人可以檢視」。

### 步驟 3：發給學生（擇一）
- **方法 A（推薦，搭配 Google Classroom）**：
  1. 在 Classroom 建立作業，附加剛剛建好的「個人練習表範本」。
  2. 右側派發選項務必選擇 **「為每位學生建立副本」**。
  3. 學生點開作業時，系統會自動連同綁定的 Apps Script 一起複製成學生自己的試算表副本。
- **方法 B（使用 `/copy` 連結）**：
  1. 取得範本試算表網址，將結尾的 `/edit...` 改為 `/copy`。
  2. 把 `/copy` 連結發給學生，學生開啟後點選「建立副本」，即可得到獨立的個人練習表（含綁定指令碼）。

### 步驟 4：課堂實作提醒
- 單位 1 請預留約 15 分鐘帶領學生完成首次「審查權限 → 進階 → 前往 → 允許」授權流程。
- `Tests.js` 引用 `MailApp`，首次授權時 Google 會要求寄信權限；若學校封鎖寄信，依 IT 預檢降級方案處理。
- 學生只需修改 `StudentCode`；每次修改後存檔並執行 `runTestsU01` ～ `runTestsU10`（或 `runTests('u01')` ～ `runTests('u10')`），即可在 `測資／戰報` 分頁看到中文過關回饋（全部 10 單元共 28 題測資）。

## 四、單位 1–10 課程與測資一覽

| 單位 | 函式名稱 | 主題 | 測資數 |
|---|---|---|---|
| `u01` | `helloHero()` | 環境健檢與 `Logger.log` | 2 |
| `u02` | `onOpen()` / `endTurn()` | 自訂選單與回合結算 | 2 |
| `u03` | `moveHeroRight(ss)` | `getRange` / `getValue` / `setValue` 向右移動 | 3 |
| `u04` | `moveHeroBy(dx, dy, ss)` | 依位移移動並先讀取目標格 | 3 |
| `u05` | `safeMoveHero(dx, dy, ss)` | 邊界、障礙 `#` 與佔據檢查 | 3 |
| `u06` | `attackAdjacent(ss)` | 曼哈頓距離與近戰攻擊結算 | 3 |
| `u07` | `resolveAreaAttack(ss)` | `getValues` / `setValues` 與迴圈範圍攻擊 | 3 |
| `u08` | `onFormSubmit(e, ss)` | 表單事件驅動與戰報寫入（獨立結算） | 3 |
| `u09` | `notifyBattleResult(recipient, ss)` | `MailApp` 戰報寄信與配額防呆 | 3 |
| `u10` | `doGet(e, ss)` | Web App 排行榜與 HTML XSS 跳脫 | 3 |

---

## 五、本機開發與驗證

本套件包含一個記憶體中的二維陣列版 `SpreadsheetApp`（[test/fake-gas.ts](./test/fake-gas.ts)），於專案根目錄執行以下指令即可驗證所有 GAS 腳本與教材：

```bash
npm run typecheck
npm test
```
