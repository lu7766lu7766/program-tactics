# 開發慣例（WP0 凍結版 v1）

計劃書：戰棋程式課程計劃書（Claude Docs）。本檔記錄工程面的約定，各工作包必須遵守。

## 目錄與工作包歸屬

| 路徑 | 工作包 | 內容 |
|---|---|---|
| `packages/contracts/` | WP0（凍結） | 所有跨包型別；修改需主力＋副手同意並升 schemaVersion |
| `packages/engine/` | WP1 | 戰棋引擎、Worker 沙箱、Acorn AST 插樁、測資計分 |
| `apps/workbench/` | WP2 | 學生工作台（Vite＋TS）、重播、中文錯譯、提示、出場單、老師批次結算頁 |
| `gas/storage/` | WP3 | 儲存層 GAS Web App（clasp 專案） |
| `content/levels/` | WP4 | 關卡 JSON，檔名 `<course>-s<semester>-u<unit 兩位數>.json` |
| `content/slides/` | WP4 | 7 分鐘示範簡報 |
| `gas/course-kit/` | WP5 | GAS 課：個人表範本、老師競技場、表單／Web App 模板、IT 預檢腳本 |

各包只改自己的目錄。需要改 `packages/contracts/` 時停下回報，不要自行修改。

## 技術約定

- TypeScript strict；npm workspaces；測試用 vitest；`npm run typecheck` 與 `npm test` 必須全綠。
- 座標 0-based，x 為欄、y 為列；距離為曼哈頓距離。
- 學生程式語言：ES2020 子集（`let/const`、箭頭函式、樣板字串可用；不支援 `async`、`class`、`import`）。
- 所有給學生看的文字一律繁體中文。
- 隨機數一律由 seed 決定（可重現）。
- 學生資料只存在學校 Workspace（GAS＋試算表），不得使用外部第三方服務。

## 不可做

- 不 push、不 merge；在自己的分支 commit。
- 不在程式碼或 commit 中放任何帳號、金鑰、email。
