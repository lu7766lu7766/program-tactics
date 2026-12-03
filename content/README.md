# content（WP4：JS 關卡教案包）

關卡 JSON、示範講稿，以及驗證它們的測試。

## 目錄

| 路徑 | 內容 |
|---|---|
| `levels/` | 每個單位一個關卡檔（`js-s1-u01.json` …）與索引 `index.json`。格式見 `packages/contracts/src/level.ts` |
| `toolbox.json` | 兵書（工具箱）全域字典：每個條目的白話說明、示範寫法（example）與語意鍵（covers）。關卡以 `toolbox: { new, review }` 引用 |
| `slides/` | 每關一份 7 分鐘示範講稿（`.md`） |
| `test/` | 結構驗證、行為驗證（`new Function` 對照組）、正式引擎驗證 |

## 以 content 為準，契約範例只是格式示意

`packages/contracts/examples/js-s1-u04.json` 與 `content/levels/js-s1-u04.json` 描述的是同一個單位，但兩者**不是同步維護的副本**：

- **以 `content/levels/` 為準。** 老師與學生實際看到、引擎實際載入的是 `content/levels/js-s1-u04.json`（含平衡調整後的戰場數值、完整提示與講稿備註）。
- 契約範例只是給前後端與引擎開發者看的**格式示意**（欄位長什麼樣、怎麼組合），文字、起始碼、敵方設定、戰場數值都可能和 content 不同（例如範例的困難戰場用 `kiter` 並帶 `rules`，content 用 `chaser`）。
- 因此**不要**拿範例的數值當平衡依據，也不要要求兩邊一致；要改關卡就改 `content/levels/`。範例若因契約升級需要更新，由契約維護者處理，不屬於 WP4。

## 內容規則（以測試保證）

- **起始碼一題 basic 都不能過**：什麼都不改時 AP 必須是 0（契約 v1.3），所以起始碼不能寫成「固定回傳某個值」，改成留空或只放註解。
- 標準解 AP = 4；骨架填入正解（`usedSkeleton`）AP = 1；範例錯誤至少一題 basic 不過。
- 對戰平衡（用標準解、seed 1–5、正式引擎跑）：
  - 一般：AP 1～4 全勝（保底骨架只給 1 AP，落後的學生不能卡關）。單位 2–4 另外要求：AP 1 險勝（剩餘血量 ≤ 最大血量 40%）、AP 3 快勝（比 AP 1 少至少 2 回合，剩餘血量 ≥ 60%）。單位 1 是破冰關，維持寬鬆。
  - 困難：單位 2–4 在 AP 1 全敗、AP 2 以上至少 4/5 勝。單位 1 不限制。

## 題目變體與兵書（設計見 `docs/design-variants-toolbox.md`）

- 每關有 v0（老師示範版：`task.tests` 與 `params`）與 `task.variants`（v1…vN）。`{{key}}` 佔位符可出現在起始碼、提示、測資 label、骨架；`sampleBug.code` 不得含佔位符；U2 起 `solution` 不得含佔位符。
- 測試（`test/variants.test.ts`）會替每個版本跑：標準解全過、骨架填正解、sampleBug、起始碼 AP 0、天真解。`test/fixtures.ts` 的 `MIN_VARIANTS` 是每關最少變體數（階段 1a 暫設 1，內容補齊後改回 6）。
- 兵書覆蓋（`test/toolbox.test.ts`）：用 acorn 從標準解與起始碼抽語意鍵（`test/semantic-keys.ts`），必須都被本關 `toolbox.new ∪ review` 的 `covers` 涵蓋；`review` 必須是更早單元教過的；example 要 < 80 字元、不含 `{{key}}`、不是任何版本的標準解。只檢查通用屬性（`GENERIC_PROPS`），任務專屬的測資欄位由起始碼註解說明。
- 「宣告型關卡」（起始碼不含任務函式宣告，例如 U9）請加進 `test/fixtures.ts` 的 `STARTER_WITHOUT_TASK_FUNCTION`。

## 執行測試

```
npm test                  # 在 repo 根目錄，全部測試
npx vitest run content    # 只跑 content
npm run typecheck
```

`test/engine.test.ts` 依賴 `@pt/engine`（devDependency）；`test/behavior.test.ts` 刻意不用引擎，當作獨立對照組。新增關卡時，要在 `test/fixtures.ts` 補上骨架正解與天真解的對照列。
