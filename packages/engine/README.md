# @pt/engine（WP1：戰棋引擎與沙箱）

實作 `packages/contracts` 的 `Engine` 介面。

- 第一階段：純邏輯核心（acorn 插樁、戰場規則、內建 AI、測資計分），`createInlineEngine()` 在目前執行緒直接執行。
- 第二階段：Web Worker 包裝。**正式使用請呼叫 `createEngine()`**。

## 對外
- `createEngine(): Engine & { mode: 'worker' | 'inline' }`：瀏覽器用。每次 `runTests`／`runBattle`／`check` 都新開一個 Blob Worker；沒有 Worker／Blob 的環境（Node 測試）自動退回 `createInlineEngine()`，此時 `mode === 'inline'`（沒有牆鐘 timeout、沒有隔離，只剩步數上限）。
- `createInlineEngine(): Engine`：Promise 包裝的同步版。
- `createWorkerEngine({ createWorker, makeNonce? })`：以任意 `WorkerLike` 建立 Engine（測試注入假 Worker 用）。
- `runTestsSync(input) / runBattleSync(input) / checkSync(code)`：同步版本。
- `computeActionPoints()`：level.ts 的 AP 換算。
- `isBlobWorkerSupported()`：目前環境能否建立 Blob Worker。

## Worker 打包與開發流程
Worker 原始碼 `src/worker/entry.ts` 連同引擎（acorn、astring）由 esbuild 打包成單一 IIFE，存成字串常數 `src/worker/worker-source.generated.ts`（**已提交進 repo**），執行時 `new Blob([WORKER_SOURCE])` → `URL.createObjectURL` → `new Worker(url)`。沒有任何外部 worker 檔，所以 vite-plugin-singlefile 單檔打包、GAS HtmlService iframe 都不需額外處理。

- 修改 `src/` 下任何會被 Worker 用到的檔案（battle／compile／task／serialize…）後，必須執行 `npm run build:worker -w @pt/engine` 重新產生；`test/worker-source.test.ts` 會檢查產物是否最新，沒更新測試會失敗。
- `npm run smoke:worker -w @pt/engine`：用 Node `worker_threads` 載入同一份 inline 字串，跑範例關卡、檢查全域鎖定與牆鐘逾時（見 `scripts/smoke-worker.mjs`）。

## 實作約定（WP2 需要知道的）
- **行號／欄號一律 1-based。** 語法錯誤有行＋欄；執行期錯誤只有行（`column: null`），行號 = 出錯當下最後一個 exec 的行。
- **語法錯誤的 raw 來自 acorn**（`SyntaxError: Unexpected token` 等，已去掉尾端 `(行:欄)`）；執行期錯誤的 raw 是瀏覽器／V8 原文（`TypeError: …`）。WP2 的中文轉譯表要兩邊都顧到。
- 學生程式以 module 模式解析（強制 strict）；`class`、`async`／`await`、`import`／`export`、`eval` 一律回 `SyntaxError: Unsupported syntax: <what>`。
- `step.seq` = 該步在 `trace.steps` 的 0-based 索引（有測試鎖住，含 truncated、錯誤、timeout 的 trace）。
- **VarValue 的特殊值（契約 v1.3）**：JSON 放不下的值一律用標記物件 `{ $special: ... }`，前端才分得出「忘了 return 的 `undefined`」和「字串 `"undefined"`」：
  `undefined`／`NaN`／`Infinity`／`-Infinity`／函式 → `{ $special: 'undefined' | 'NaN' | 'Infinity' | '-Infinity' | 'function' }`；
  超過 3 層的物件／陣列、超過 20 項的陣列尾端 → `{ $special: 'truncated' }`（不再用字串 `"…"`）；物件超過 20 個鍵時，前 20 個之外多一個鍵 `"…"`，值為 `{ $special: 'truncated' }`。
  學生物件若有 `$special` 這個鍵，輸出時改名為 `$special_`（規則是單射：原本的 `$special_` 變 `$special__`，不會互相覆蓋）。
  bigint → `"10n"`、symbol → `"Symbol(x)"`（沒有對應標記，維持字串）；字串超過 200 字截斷＋`…`。函式值不會出現在 exec 的 `vars`。
  中文訊息（`TestCaseResult.message`、`log` 文字）裡的特殊值顯示原名（`undefined`、`NaN`、`函式`、`…`），不會顯示標記物件。
- 攻擊的 `action.args` 一律記成目標 id（`["slime-01"]`），不論學生傳的是字串還是 UnitView。
- 敵方程式（`enemyAI.code`／`opponentCode`）：不發 exec／log；`enemy` 步驟的 `line` 是敵方原始碼的行號；敵方程式出錯 → `error` 步驟（`raw` 以 `[enemy` 開頭：編譯錯為 `[enemy] …`，執行錯為 `[enemy <id>] …`；line/column 為 null），該單位之後不再行動，戰鬥繼續。
- 內建 AI 失敗的行動不記錄（只記成功的 `enemy` 步驟，`line: null`）。
- 載入階段（頂層程式碼）出錯 → `result.turns = 0`；頂層 exec 步驟的 `turn` 為 1。
- `Math.random` 被換成以 seed 決定的版本；`Date`、`window`、`fetch` 等全域被遮蔽成 `undefined`（inline 模式下盡力而為；真正的隔離靠 Worker）。

### 錯誤原文前綴（`ENGINE_ERROR_PREFIX`）
- 步數超過 `maxSteps`：`StepLimitError: …`。
- 牆鐘超時（Worker 被 terminate）：`TimeoutError: …`。
- 敵方程式出錯：編譯錯 `[enemy] <原始錯誤>`，執行錯 `[enemy <unitId>] <原始錯誤>`，都以 `[enemy` 開頭。

### 超時行為（牆鐘 `limits.timeoutMs`，預設 2000 ms）
- `timeoutMs` 一到，主執行緒 `terminate()` Worker 並**正常 resolve**（不是 reject）：
  - `runBattle`：回傳 `outcome = 'timeout'` 的 Trace。`initial` 是關卡的初始狀態；`steps` 只有一個 `error` 步驟（`seq: 0`、`line/column: null`、`raw` 以 `TimeoutError:` 開頭）；`result.turns = 0`。**執行到一半的步驟不會保留**（引擎同步執行，Worker 被終止時沒有送出過任何中間步驟）。
  - `runTests`：Worker 每跑完一題就回報一次，所以已跑完的題照原結果保留；卡住的那一題記為失敗，`error.raw` 以 `TimeoutError:` 開頭（`line/column: null`）；之後沒跑到的題也記為失敗，`raw` 同樣以 `TimeoutError:` 開頭（內容為 "Not run because an earlier test timed out"）。`timeoutMs` 是**每一題**各自起算的牆鐘。AP 照一般規則換算。
  - `check`：回 `{ ok: false, line: null, column: null, raw: 'TimeoutError: …' }`。
- 計時從 Worker 回報 `started`（已收到請求、即將執行學生程式）時重新起算，Worker 啟動（下載、解析腳本）慢不會算進學生的時間；在收到 `started` 之前也有同樣長度的計時，所以 Worker 完全起不來時最久 `timeoutMs` 就會逾時。
- 一般的無窮迴圈（`while (true) {}`）會先被插樁的步數上限（`maxSteps`）攔下，產生 `StepLimitError`；牆鐘 timeout 是最後防線，攔的是插樁計不到的長時間運算（例如災難性的正規式、超大的 `repeat`）。
- Worker 本身壞掉（腳本載入失敗、引擎預期外的例外）→ promise **reject** `EngineWorkerError`。WP2 可決定要顯示錯誤，或改用 `createInlineEngine()`。

### nonce 協定（防學生程式偽造結果）
1. 主執行緒每次呼叫產生 128 位元隨機 nonce（`crypto.getRandomValues`），隨請求 `{ nonce, kind, input }` 傳給**新開的** Worker。
2. Worker 的入口把 nonce 存在閉包的區域變數裡（不掛在任何全域物件上），並只處理第一則訊息。處理前先抓住真正的 `postMessage`，再把全域的 `postMessage`／`self`／`importScripts`／`fetch`／`XMLHttpRequest`／`WebSocket`（以及 `Worker`、`SharedWorker`、`EventSource`、`BroadcastChannel`、`MessageChannel`、`indexedDB`、`caches`、`close`、`onmessage`）覆寫成不可寫、不可設定的 `undefined`。學生程式另外在 `compile.ts` 被同名函式參數遮蔽。
3. Worker 的每則回覆都附同一個 nonce：`started`、`progress`（runTests 每題一次）、`done`、`failed`。型別見 `src/worker/protocol.ts`。
4. 主執行緒只接受 `nonce` 完全相等的訊息；其餘（學生程式自己呼叫 `postMessage` 假造的）一律忽略，不影響正在等的結果也不影響計時。收到 `done` 或逾時後立刻 `terminate()`，之後殘留的訊息一律無效。
5. 每次呼叫新開 Worker，所以呼叫之間沒有任何共享狀態。

已知限制：這是教室程度的防護，不是完整的安全邊界。學生程式若能繞過遮蔽取得 Worker 的全域物件（例如經由函式的 `constructor`），仍可改寫內建物件的原型來干擾「自己這一次」的執行結果，但碰不到 nonce、碰不到其他次呼叫，也碰不到主頁面（Worker 沒有 DOM、沒有 `google.script.run`）。
