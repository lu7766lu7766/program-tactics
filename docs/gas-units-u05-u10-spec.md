# GAS 課 U5–U10 單元規格書（Phase B，待 Claude 重置後由 Opus 複核）

狀態：**暫定實作版**（2026-12-04，因 Claude Code 週額度達上限，經使用者授權先由 Neon 擬定規格、Hydrogen 實作於整合分支待驗，待 12/5 21:00 Claude 重置後送 Opus 主驗與合併 `main`）。
依據：`gas/course-kit/README.md`、`gas/course-kit/student-sheet/Engine.js`、`gas/course-kit/test/units.test.ts`、`gas/course-kit/test/anti-leak.test.ts`。

## 1. 共通規範
- 獨立軌道，**不動 `packages/contracts/`、`packages/engine/`、`apps/workbench/`、`content/`、`gas/storage/`**，只改 `gas/course-kit/`。
- 每單元 `gas/course-kit/units/uNN/`（`u05`～`u10`）必含 6 個檔案：
  1. `starter.js`（起始碼：只含中文步驟註解與空函式，測資通過數必為 0，不得洩漏解答行）
  2. `skeleton.js`（保底骨架：只留一個 `______` 空格；空格行、前後各一行註解與檔頭註解不得含答案；未填不通過 basic、填對通過 basic）
  3. `solution.js`（標準解：全過本單元全部 3 題測資）
  4. `tests.js`（測資捷徑函式 `runUnit05(ss)` ～ `runUnit10(ss)`，呼叫 `runTests('u05', ss)` 等）
  5. `hints.md`（三層提示：第一層概念提示**不得出現整段解答結構或換名解答**、第二層虛擬碼、第三層填空引導）
  6. `demo-script.md`（繁體中文「七分鐘示範講稿」，含常見錯誤表）
- 同步更新：
  - `gas/course-kit/student-sheet/StudentCode.js`（追加 U5–U10 起始碼函式，維持未作答時 `runTests('all')` 0 通過）
  - `gas/course-kit/student-sheet/Tests.js`（新增 `runUnit05Tests_` ～ `runUnit10Tests_`，`runTests('all')` 涵蓋 `u01..u10` 共 28 題測資；**注意**：`Tests.js` 內的 `u08` 測資在單獨執行時不可依賴學生有先寫 U5/U6，或須清楚載入對應 helper／獨立測試 `onFormSubmit`；建議在 `Engine.js` 保持純引擎，而在 `u08` 測資中若學生未定義 `safeMoveHero`／`attackAdjacent` 則由 `Tests.js` 或 `u08` 自帶防呆，或 `u08` 直接實作表單解析與移動／攻擊結算邏輯，不依賴 U5/U6 函式存在！→ **定案：每單元 `solution.js` 必須能獨立在 `loadGasScripts([Engine.js, Tests.js, unitTests.js, solution.js])` 下通過所有測資，不依賴其他單元的學生函式！**）
  - `gas/course-kit/test/units.test.ts`、`anti-leak.test.ts`、`student-sheet.test.ts`、`gas/course-kit/README.md` 同步擴充到 `u01..u10`。

## 2. 六個新單元規格

| 單元 | 函式簽章 | 任務規格 | 3 題測資（basic / normal / hard） |
|---|---|---|---|
| **U5** | `safeMoveHero(dx, dy, ss)` | 讀主將 `(x, y)` 算 `(nextX, nextY)`：超出 `0..7` / `0..5`、或目標格為 `'#'`、或目標格非空且非 `'★'`（被其他單位佔據）→ 不改棋盤與座標，回傳 `false`。合法才清空原格、寫入 `'主將'`、更新 `D2/E2` 並回傳 `true`。 | `u05-basic`：合法空地移動回傳 `true` 且座標更新；`u05-normal`：撞障礙 `'#'` 回傳 `false` 且原格與座標不變；`u05-hard`：越界（如 `x < 0` 或 `y >= 6`）與撞敵人 `'黃巾兵'` 皆回傳 `false` 且不覆蓋棋盤。 |
| **U6** | `attackAdjacent(ss)` | 讀主將（Row 2）與目標敵人（Row 3）：若敵人狀態為 `'倒下'` 或曼哈頓距離 `!== 1` → 不扣血，回傳 `{ hit: false, damage: 0, defeated: false }`。若距離 `=== 1` 且存活 → 扣主將 `atk`（最低 0），寫回 `F3`；若歸零設 `J3 = '倒下'` 並清空敵人棋盤格；回傳 `{ hit: true, damage: heroAtk, defeated: newHp === 0 }`。 | `u06-basic`：距離 1 攻擊存活黃巾兵，扣血且 `hit: true, defeated: false`；`u06-normal`：距離 > 1 揮空，`hit: false`、敵血不變；`u06-hard`：最後一擊歸零（不負）、`J3='倒下'` 且清空棋盤格，且再攻已倒下目標回 `hit: false`。 |
| **U7** | `resolveAreaAttack(ss)` | 用 `getValues()` 讀 `單位資料` 第 2 列至末列，以 `for` 走訪所有 NPC：條件為 `faction === 'NPC' && status === '存活' && 曼哈頓距離 <= 2`，扣主將 `atk`（最低 0），歸零設 `'倒下'` 並清空棋盤格；最後用 `setValues()` 一次寫回單位資料，回傳命中敵人數。 | `u07-basic`：射程內 1 敵命中、射程外 1 敵無傷，回傳 `1`；`u07-normal`：射程內 2 敵同時受創（其中 1 敵倒下、棋盤清空），回傳 `2`；`u07-hard`：已倒下敵人不重複計算；射程內全空回傳 `0`。 |
| **U8** | `onFormSubmit(e, ss)` | 解析表單事件 `e.namedValues`（`行動`：`'移動'` 或 `'攻擊'`、`dx`、`dy` 轉數字）：獨立執行對應的移動防呆或相鄰攻擊結算（不依賴 U5/U6 函式存在），並寫入一筆紀錄到 `測資／戰報` 分頁（第 14 列起追加），回傳 `{ ok, action, message }`；無效行動或無效位移不丟例外、回傳 `{ ok: false, ... }` 並寫紀錄。 | `u08-basic`：表單送 `'移動'`（`dx='1', dy='0'`）成功移動主將、寫入戰報並回 `ok: true`；`u08-normal`：表單送 `'攻擊'` 命中相鄰黃巾兵、扣血並寫入戰報；`u08-hard`：送無效行動（如 `'撤退'`）或撞牆移動不當機，回 `ok: false` 並寫戰報。 |
| **U9** | `notifyBattleResult(recipient, ss)` | 讀 `測資／戰報` 回合（`E1`）、勝敗狀態（`G1`）與 `單位資料` 主將血量（`F2`/`G2`）；檢查 `recipient`（非空字串且含 `'@'`）與 `MailApp.getRemainingDailyQuota() > 0`；不符則不寄信、回 `{ sent: false, reason }`；符合則組中文主旨與內文（含回合、血量、狀態）呼叫 `MailApp.sendEmail(recipient, subject, body)` 並回 `{ sent: true, subject }`。 | `u09-basic`：合法 email 寄出 1 封信（`MailApp` 紀錄 1 封、主旨與內文含回合與血量）回 `sent: true`；`u09-normal`：空白或無 `@` 的 email 不寄信回 `sent: false`；`u09-hard`：配額為 0（`mailDailyQuota: 0`）時安全不丟錯、不寄信回 `sent: false`。 |
| **U10** | `doGet(e, ss)` | 讀 `單位資料` 所有單位，依「狀態 `'存活'` 優先 → `hp` 由高到低 → `name` 字典序」排序，組裝含標題與 `<table>` 的中文排行榜 HTML；所有動態文字必經 HTML 跳脫（`& < > " '`）防 XSS；回傳 `HtmlService.createHtmlOutput(html).setTitle('戰棋程式課排行榜')`。 | `u10-basic`：回傳 `HtmlOutput`，title 含「排行榜」、內容含 `<table>` 與各單位名稱／血量；`u10-normal`：排序正確（存活高血 > 存活低血 > 倒下）；`u10-hard`：單位名稱含 `<script>alert(1)</script>` 時已跳脫（輸出不含原始 `<script>` 標籤）。 |

## 3. 驗證要求
- `npm run typecheck` 全過
- `npm test` 全過（含 `gas/course-kit/test/units.test.ts`、`anti-leak.test.ts`、`student-sheet.test.ts`、`preflight.test.ts` 及所有其他套件測試）
- 特別注意 `anti-leak.test.ts` 的嚴格字串比對：所有 `starter.js`、`StudentCode.js`、`skeleton.js` 註解絕不可含解答關鍵程式碼行或空格答案！
