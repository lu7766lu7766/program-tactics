# @pt/engine（WP1，第一階段：純邏輯核心）

實作 `packages/contracts` 的 `Engine` 介面核心。第一階段不含 Web Worker；`createInlineEngine()` 在目前執行緒直接執行（無牆鐘 timeout），Worker 包裝與 `createEngine()` 屬第二階段。

## 對外
- `runTestsSync(input) / runBattleSync(input) / checkSync(code)`：同步版本；`createInlineEngine(): Engine` 是 Promise 包裝。
- `computeActionPoints()`：level.ts 的 AP 換算。

## 實作約定（WP2 需要知道的）
- **行號／欄號一律 1-based。** 語法錯誤有行＋欄；執行期錯誤只有行（`column: null`），行號 = 出錯當下最後一個 exec 的行。
- **語法錯誤的 raw 來自 acorn**（`SyntaxError: Unexpected token` 等，已去掉尾端 `(行:欄)`）；執行期錯誤的 raw 是瀏覽器／V8 原文（`TypeError: …`）。WP2 的中文轉譯表要兩邊都顧到。
- 學生程式以 module 模式解析（強制 strict）；`class`、`async`／`await`、`import`／`export`、`eval` 一律回 `SyntaxError: Unsupported syntax: <what>`。
- `step.seq` = 該步在 `trace.steps` 的 0-based 索引。
- **VarValue 的特殊值**：`undefined → "undefined"`、`NaN → "NaN"`、`±Infinity → "Infinity"/"-Infinity"`、函式 → `"[Function]"`、bigint → `"10n"`；字串超過 200 字截斷＋`…`；物件最多 20 個鍵。函式值不會出現在 exec 的 `vars`。
- 攻擊的 `action.args` 一律記成目標 id（`["slime-01"]`），不論學生傳的是字串還是 UnitView。
- 敵方程式（`enemyAI.code`／`opponentCode`）：不發 exec／log；`enemy` 步驟的 `line` 是敵方原始碼的行號；敵方程式出錯 → `error` 步驟（`raw` 以 `[enemy <id>] ` 開頭、line/column 為 null），該單位之後不再行動，戰鬥繼續。
- 內建 AI 失敗的行動不記錄（只記成功的 `enemy` 步驟，`line: null`）。
- 載入階段（頂層程式碼）出錯 → `result.turns = 0`；頂層 exec 步驟的 `turn` 為 1。
- `Math.random` 被換成以 seed 決定的版本；`Date`、`window`、`fetch` 等全域被遮蔽成 `undefined`（盡力而為，真正隔離靠第二階段的 Worker）。
