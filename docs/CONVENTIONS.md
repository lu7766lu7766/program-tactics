# 開發慣例（WP0 凍結版 v2：Vercel＋Google 登入）

計劃書：戰棋程式課程計劃書（Claude Docs）。本檔記錄工程面的約定，各工作包必須遵守。

## 目錄與工作包歸屬

| 路徑 | 工作包 | 內容 |
|---|---|---|
| `packages/contracts/` | WP0（凍結） | 所有跨包型別；修改需主力＋副手同意並升 schemaVersion |
| `packages/engine/` | WP1 | 戰棋引擎、Worker 沙箱、Acorn AST 插樁、測資計分 |
| `apps/workbench/` | WP2 | 學生工作台（Vite＋TS，部署 Vercel）、Google 登入、班級、重播、中文錯譯、提示、出場單、老師頁 |
| `gas/storage/` | WP3 | 儲存層 GAS Web App（clasp 專案）：doPost RPC、登入 Session、班級、標準解 |
| `content/levels/` | WP4 | 關卡 JSON 與 `index.json`（型別 `LevelIndex`） |
| `content/slides/` | WP4 | 7 分鐘示範簡報 |
| `gas/course-kit/` | WP5 | GAS 課：個人表範本、老師競技場、表單／Web App 模板、IT 預檢腳本 |

各包只改自己的目錄。需要改 `packages/contracts/` 時停下回報，不要自行修改。

## 工作包之間的邊界

- WP1 ↔ WP2：只透過 `Engine` 介面（`packages/contracts/src/engine.ts`）。WP2 開發初期可用假的 Engine 回傳手寫的 Trace。
- WP2 ↔ WP3：只透過 `StorageApi`（`storage.ts`）與 RPC 協定（`rpc.ts`）：前端 fetch POST text/plain 到 GAS doPost。WP2 本機開發用 `MockStorage`。
- 關卡內容：前端只拿 `PublicLevel`。剝除 `solution`、`teacherNotes` 是 **WP2 打包**的責任（並以測試保證產物不含標準解）；標準解由 **WP3 打包**嵌入 Code.gs。WP1 引擎只接受 `PublicLevel`，與關卡建置無關。
- WP4 只產出符合 `Level` 型別的 JSON；用 WP1 的引擎驗證「標準解全過、骨架填對後全過 basic、sampleBug 至少錯一題」。
- WP5 是獨立軌道：GAS 課的試算表版面、指令列格式由 WP5 自行定義並寫在 `gas/course-kit/README.md`，不依賴 `packages/contracts/`。

## 部署

- WP2 部署到 Vercel（靜態網站，可自訂網域）；環境變數 `VITE_GOOGLE_CLIENT_ID`、`VITE_GAS_API_URL`。
- WP3 部署為 GAS Web App：「以我身分執行」、「任何人皆可存取」；Script Properties：`GOOGLE_CLIENT_ID`、`SESSION_SECRET`、`SPREADSHEET_ID`。
- 學生程式在 Web Worker 執行，Worker 以 Blob URL 建立；`vercel.json` 的 CSP 須允許 `worker-src blob:`、`accounts.google.com`、`script.google.com`、`script.googleusercontent.com`。

## 技術約定

- TypeScript strict；npm workspaces；測試用 vitest；`npm run typecheck` 與 `npm test` 必須全綠。
- 座標 0-based，x 為欄、y 為列；距離為曼哈頓距離。
- 單位 id 編號補零（`slime-01`）。
- 學生程式語言：ES2020 子集（`let/const`、箭頭函式、樣板字串可用；不支援 `async`、`class`、`import`）。
- 所有給學生看的文字一律繁體中文。原始錯誤訊息的中文轉譯一律由 WP2 負責，引擎只回傳原文。
- 隨機數一律用 mulberry32(seed)，結果必須可重現。
- 使用者資料只存在站長的 Google 試算表（經 GAS 寫入），不經過 Vercel、不使用其他第三方服務。唯一外部腳本例外：Google Identity Services（`accounts.google.com/gsi/client`）。

## 不可做

- 不 push、不 merge；在自己的分支 commit。
- 不在程式碼或 commit 中放任何帳號、金鑰、email；`SESSION_SECRET` 只存在 GAS 指令碼屬性。
