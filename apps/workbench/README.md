# `@pt/workbench`（WP2 學生工作台）

Vite＋TypeScript 單頁應用，不用框架。學生端：編輯器、測資、對戰重播、中文錯誤轉譯、三層提示、出場單、排行榜；老師端：批次結算與成績匯出。

## 指令

| 指令 | 說明 |
|---|---|
| `npm run dev -w @pt/workbench` | 本機開發（<http://localhost:5173>），用 FakeEngine＋MockStorage |
| `npm run build -w @pt/workbench` | 打包成**單一** `apps/workbench/dist/index.html` |
| `npm run typecheck`／`npm test`（repo 根目錄） | 型別檢查與單元測試 |

開發用網址參數：`?view=teacher`（老師批次結算頁，本機假儲存層會以老師身分回應）、`?role=teacher`（學生頁但有老師入口）、`?busy=N`（前 N 次提交回忙碌）、`?speed=`／`?t=`（提示解鎖時間加速）、`?fresh=1`（清掉本機存檔）。

## 執行環境與儲存層

`src/main.ts` 啟動時用 `selectStorage()` 判斷：

- `typeof google !== 'undefined' && google.script.run` 存在（GAS HtmlService）→ `GasStorage`（`src/storage/gas-storage.ts`）；
- 否則 → `MockStorage`（記憶體，含示範班級資料）。

`GasStorage` 以 `google.script.run.withSuccessHandler().withFailureHandler().<函式名>()` 呼叫，函式名與 `StorageApi` 方法同名
（`whoami`、`submit`、`listGhosts`、`leaderboard`、`listClassAIs`、`submitBatchResults`、`exportGradesCsv`，對應 `gas/storage/src/gas-entry.ts`）。

- failure（含 GAS 超過並發上限）一律 **reject Error**，提交佇列把它當成可重試的錯誤，沿用同一個 `submissionId` 退避重試；
- 每次呼叫有逾時（學生端 60 秒、老師端 180 秒），逾時也 reject，避免佇列永遠卡住；寫入都是冪等的，逾時後重送安全；
- 尾端為 `undefined` 的參數不會送（`google.script.run` 不接受）。

引擎目前一律是 `FakeEngine`（WP1 真引擎完成後在 `main.ts` 換掉兩行 engine 建構）。

## 老師批次結算頁

入口：`whoami().role === 'teacher'` 時學生頁頂列出現「老師批次結算」；或網址 `?view=teacher`。
不是老師的人開 `?view=teacher` 只會看到「只有老師可以使用」，不會呼叫任何老師 API。

流程：選班級與關卡 → 載入全班 AI（`listClassAIs`）→ 在瀏覽器兩兩對戰（`Engine.runBattle`，`code`＝玩家方、`opponentCode`＝對手方）→ `submitBatchResults` 回寫 → 可匯出 CSV（`exportGradesCsv` → `grades-<classId>.csv`，加 UTF-8 BOM 讓 Excel 正確顯示中文，並在頁面顯示內容供複製，以防 iframe 擋下載）。

- **配對**：有序配對，N 份 AI → N×(N−1) 場、每場一列（玩家方視角）。引擎的對戰不對稱（`code` 是學生方、`opponentCode` 取代 enemyAI），A vs B 與 B vs A 是兩場不同戰局，各跑一場讓雙方都當過先手。`runBatch({ bothSides: false })` 可改成 C(N,2) 場。同一個 alias 有多份時只取最新。
- **可重現**：`batchId` 為 UUID v4；每場 `seed = FNV-1a(baseSeed, levelId, playerAlias, opponentAlias) & 0x7fffffff`，與 AI 排列順序、batchId 無關。同樣的 AI 與 batchId 重算得到完全相同的列，去重鍵 `(batchId, playerAlias, opponentAlias, seed)` 因此一致。
- **回寫**：每 300 列一批；遇到忙碌（`retryAfterMs`）或呼叫失敗以指數退避重試（最多 6 次）；仍失敗時保留結果，按「重新送出結果」以同一個 batchId 原樣重送。
- 對戰時引擎自己丟例外的配對不會寫入，畫面會註明場數。
- 注意：FakeEngine 不執行 `opponentCode`，開發期的勝負只反映玩家方的 canAttack 寫法；真引擎接上後才會真正雙方對打。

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
6. **Web Worker**：真引擎用 Blob URL 建立 Worker，單檔裡不引用任何外部 worker 檔。本階段工作台本身沒有建立 Worker。
7. **模組腳本**：輸出是單一行內 `<script type="module">`（target es2020），在 DOM 解析後才執行；`#app` 一定存在。
8. **大小**：約 545 KB（gzip 約 186 KB），遠低於 HtmlService 的檔案限制。

## 已知限制

- CSV 下載使用 Blob＋`<a download>`；HtmlService 的沙箱 iframe 是否放行下載要在實機確認（IT 預檢項目）。不行時老師仍可從頁面上顯示的內容複製。
- 打包時 `vite-plugin-singlefile` 會印出 `inlineDynamicImports option is deprecated` 警告（外掛內部設定，Vite 8 / rolldown 下無害）。
