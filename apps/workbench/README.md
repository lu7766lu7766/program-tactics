# `@pt/workbench`（WP2 學生工作台）

Vite＋TypeScript 單頁應用，不用框架。學生端：編輯器、測資、對戰重播、中文錯誤轉譯、三層提示、出場單、排行榜；老師端：批次結算與成績匯出。

## 指令

| 指令 | 說明 |
|---|---|
| `npm run dev -w @pt/workbench` | 本機開發（<http://localhost:5173>），用真引擎＋MockStorage，並列出全部關卡 |
| `npm run build -w @pt/workbench` | 打包成**單一** `apps/workbench/dist/index.html` |
| `npm run typecheck`／`npm test`（repo 根目錄） | 型別檢查與單元測試 |

開發用網址參數：`?all=1`（列出全部關卡，見下）、`?level=js-s1-u04`（指定關卡）、`?engine=fake`（改用開發期的 FakeEngine 除錯）、`?view=teacher`（老師批次結算頁，本機假儲存層會以老師身分回應）、`?role=teacher`（學生頁但有老師入口）、`?busy=N`（前 N 次提交回忙碌）、`?speed=`／`?t=`（提示解鎖時間加速）、`?fresh=1`（清掉本機存檔）。

## 執行環境與儲存層

`src/main.ts` 啟動時用 `selectStorage()` 判斷：

- `typeof google !== 'undefined' && google.script.run` 存在（GAS HtmlService）→ `GasStorage`（`src/storage/gas-storage.ts`）；
- 否則 → `MockStorage`（記憶體，含示範班級資料）。

`GasStorage` 以 `google.script.run.withSuccessHandler().withFailureHandler().<函式名>()` 呼叫，函式名與 `StorageApi` 方法同名
（`whoami`、`submit`、`listGhosts`、`leaderboard`、`listClassAIs`、`submitBatchResults`、`exportGradesCsv`，對應 `gas/storage/src/gas-entry.ts`）。

- failure（含 GAS 超過並發上限）一律 **reject Error**，提交佇列把它當成可重試的錯誤，沿用同一個 `submissionId` 退避重試；
- 每次呼叫有逾時（學生端 60 秒、老師端 180 秒），逾時也 reject，避免佇列永遠卡住；寫入都是冪等的，逾時後重送安全；
- 尾端為 `undefined` 的參數不會送（`google.script.run` 不接受）。

## 引擎

`src/engine/workbench-engine.ts` 的 `WorkbenchEngine` 包住 `@pt/engine`：

- 預設用 `createEngine()`（Blob Worker，有牆鐘逾時與 nonce 防偽造）。
- 呼叫 reject `EngineWorkerError`（Worker 腳本載入失敗、被 GAS iframe 擋掉…）→ 用 `createInlineEngine()` **重跑同一次呼叫**，這一頁之後固定用 inline；頁首出現不打擾的提示「安全模式未啟用（瀏覽器不支援背景執行），已改用相容模式」。環境本來就沒有 Worker／Blob（`createEngine()` 直接回 inline）時也一樣顯示。
- 頁尾右下角小字顯示 `引擎模式：worker｜inline｜fake`（元素 `footer.app-footer` 的 `data-engine-mode` 屬性同值），IT 預檢時確認是 `worker`。滑鼠停上去有說明。
- `?engine=fake` 用 `FakeEngine`（只給除錯與單元測試；它照契約範例關卡寫，不會真的執行 onTurn，也不支援迴圈）。老師批次結算與學生頁共用同一個引擎。
- inline 模式沒有牆鐘逾時保護，只剩步數上限（`StepLimitError`）；災難性正規式這類插樁計不到的程式會卡住分頁。

## 關卡來源與選單

`src/level-source.ts` 在打包時用 `import.meta.glob` 把 `content/levels/index.json` 與各關 JSON 一起 inline（不需要網路）。

- 只列 JS 上學期 U1–U4；頁首有關卡選單（少於兩關時退回純文字標題）。切換關卡時目前的程式會先存檔，每一關的存檔、開始時間各自獨立；最後選的關卡會記在 `pt.lastLevel.v1`。
- **正式模式只列 `published=true` 的關卡**；清單是空的時學生看到「目前沒有開放的關卡」。
- **`?all=1` 列出全部**（選單上未公開的關卡標「（未公開）」）。本機 `npm run dev` 預設就是全部。目前 content 的 `published` 都是 `false`，所以**試教前用 `?all=1`**；等老師校準後把 `index.json` 對應的關卡改成 `true`、重新打包。
- 老師批次結算的關卡下拉也用同一份清單與同一個 `?all=1`。

## 重播與錯誤顯示（真引擎 Trace）

- **特殊值**（契約 v1.3 `SpecialValue`）：變數表與測資訊息用 `src/replay/var-view.ts` 顯示，`undefined`／`NaN`／`Infinity`／`-Infinity`／`函式`／`…` 是灰色斜體，字串 `"undefined"` 有引號、一般字體；物件的 `"…"` 鍵顯示「…（還有更多）」。測資失敗時以結構化的 `expected`／`actual` 組成「期望 …，得到 …」。
- **錯誤轉譯**（`src/errors/translate.ts`）依 `ENGINE_ERROR_PREFIX` 先判斷：`StepLimitError:` →「程式跑了太多步，可能有停不下來的迴圈」（附行號）；`TimeoutError:` →「程式執行太久被停下來了」；`[enemy` →「對手的程式出錯了，這不是你的問題」（不標學生的行號、不顯示原文）。acorn 的語法錯誤原文只有 `SyntaxError: Unexpected token`（沒有符號、也沒有 `(行:欄)`），轉譯器用引擎給的行與欄回到原始碼找出是哪個符號；`Unsupported syntax: class` 等也有說明。
- **敵方步驟**（`kind: 'enemy'`）的 `line` 是敵方原始碼的行號，重播一律不拿來高亮學生的程式。
- **truncated**（`trace.truncated`）：結果橫幅加註「後面的步驟太多，只記錄行動。」，最後一個 exec 之後變數表改顯示同樣的說明。**timeout**：橫幅標「執行太久」並說明這場沒有留下過程。
- **出場單**：一般出場單的 `lineVerified` = 該行出現在真 Trace 的 exec／action 步驟；診斷範例（sampleBug）用真引擎帶入 `seed`／`difficulty`／`actionPointsPerTurn` 重現，`lineVerified` = `line === sampleBug.bugLine`（契約規則），測試另外確認 bugLine 真的出現在重播裡。

## 老師批次結算頁

入口：`whoami().role === 'teacher'` 時學生頁頂列出現「老師批次結算」；或網址 `?view=teacher`。
不是老師的人開 `?view=teacher` 只會看到「只有老師可以使用」，不會呼叫任何老師 API。

流程：選班級與關卡 → 載入全班 AI（`listClassAIs`）→ 在瀏覽器兩兩對戰（`Engine.runBattle`，`code`＝玩家方、`opponentCode`＝對手方）→ `submitBatchResults` 回寫 → 可匯出 CSV（`exportGradesCsv` → `grades-<classId>.csv`，加 UTF-8 BOM 讓 Excel 正確顯示中文，並在頁面顯示內容供複製，以防 iframe 擋下載）。

- **配對**：有序配對，N 份 AI → N×(N−1) 場、每場一列（玩家方視角）。引擎的對戰不對稱（`code` 是學生方、`opponentCode` 取代 enemyAI），A vs B 與 B vs A 是兩場不同戰局，各跑一場讓雙方都當過先手。`runBatch({ bothSides: false })` 可改成 C(N,2) 場。同一個 alias 有多份時只取最新。
- **可重現**：`batchId` 為 UUID v4；每場 `seed = FNV-1a(baseSeed, levelId, playerAlias, opponentAlias) & 0x7fffffff`，與 AI 排列順序、batchId 無關。同樣的 AI 與 batchId 重算得到完全相同的列，去重鍵 `(batchId, playerAlias, opponentAlias, seed)` 因此一致。
- **回寫**：每 300 列一批；遇到忙碌（`retryAfterMs`）或呼叫失敗以指數退避重試（最多 6 次）；仍失敗時保留結果，按「重新送出結果」以同一個 batchId 原樣重送。
- 對戰時引擎自己丟例外的配對不會寫入，畫面會註明場數。
- 引擎是真引擎，`opponentCode` 會真的執行，雙方對打（`?engine=fake` 的 FakeEngine 不執行 `opponentCode`）。

## 排行榜

`src/panels/leaderboard-panel.ts` 顯示 `leaderboard(classId)`，順序照伺服器（勝 → 和 → 負少），勝負只顯示、不計分，稱號用文字。學生端是右側第 ⑤ 分頁，只查自己的班（`whoami().classId`；伺服器也會擋別班）；老師頁在最下方。

## 單一 HTML 打包與 HtmlService

`vite-plugin-singlefile` 把 JS、CSS 全部 inline，`dist/` 只有 `index.html`，沒有 `<link>`、外部 `<script src>`、字型或圖片連結。檢查：

```sh
grep -c -E 'src="http|href="http' apps/workbench/dist/index.html   # 應為 0
```

（檔內唯一的 `http://www.w3.org/2000/svg` 是 SVG 命名空間字串，不會被載入。）

給 WP3（`gas/storage`）的注意事項：

1. **複製與提供**：打包時把 `apps/workbench/dist/index.html` 複製成 GAS 專案的 HTML 檔，`doGet` 用 `HtmlService.createHtmlOutputFromFile(...)` 回傳。
2. **viewport**：頁面已含 `<meta name="viewport" content="width=device-width, initial-scale=1.0">`。HtmlService 預設會自己補 viewport，建議 `doGet` 仍呼叫 `.addMetaTag('viewport', 'width=device-width, initial-scale=1')`，避免手機／平板上縮放異常。
3. **標題**：`.setTitle('戰棋程式課')`。
4. **不要用 template**：用 `createHtmlOutputFromFile` 原樣輸出，不要用 `createTemplateFromFile`／`evaluate()`；模板模式會把檔內的 `<?` 當成 scriptlet 解析，目前 bundle 內沒有 `<?`，但原樣輸出最保險。
5. **網址參數**：HtmlService 頁面在 googleusercontent 的 iframe 裡，`location.search` 看不到 Web App 網址上的 `?view=teacher`。前端用 `google.script.url.getLocation()` 讀取（`src/route.ts`，最多等 1.5 秒，失敗當成學生頁），不需要 `doGet` 轉傳。
6. **Web Worker**：真引擎用 Blob URL 建立 Worker（原始碼是字串常數，連同 4 關內容都 inline 在這份 HTML 裡），單檔裡不引用任何外部 worker 檔。HtmlService 的 iframe 是否放行 Blob Worker 要在實機確認：頁尾的「引擎模式」是 `worker` 就表示可以；若被擋會自動退回 `inline` 並在頁首提示。
7. **模組腳本**：輸出是單一行內 `<script type="module">`（target es2020），在 DOM 解析後才執行；`#app` 一定存在。
8. **大小**：約 901 KB（gzip 約 286 KB；含引擎、Worker 原始碼與 4 關內容），遠低於 HtmlService 的檔案限制。`npm run build -w @pt/gas-storage` 產生的 `Workbench.html` 與這份 `dist/index.html` 位元組完全相同。

## 已知限制

- CSV 下載使用 Blob＋`<a download>`；HtmlService 的沙箱 iframe 是否放行下載要在實機確認（IT 預檢項目）。不行時老師仍可從頁面上顯示的內容複製。
- 打包時 `vite-plugin-singlefile` 會印出 `inlineDynamicImports option is deprecated` 警告（外掛內部設定，Vite 8 / rolldown 下無害）。
