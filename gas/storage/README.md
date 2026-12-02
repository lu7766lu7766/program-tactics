# `@pt/gas-storage`（WP3 儲存層）

Google Apps Script（GAS）Web App 後端與試算表儲存層，實作 `packages/contracts/src/storage.ts` 定義的 `StorageApi` 契約。

## 目錄與檔案

- `src/adapters.ts`：GAS 服務抽象介面（`SpreadsheetApp`、`LockService`、`CacheService`、`Session`、`Utilities`）。
- `src/gas-adapter.ts`：真實 GAS 執行期的 adapter 實作。
- `src/storage-service.ts`：核心商業邏輯（`createSyncStorage`、`createStorageApi`）。
- `src/gas-entry.ts`：GAS 全域函式進入點（供 `google.script.run` 呼叫）。
- `src/alias.ts`：班級內唯一匿名代號產生器（如「藍色獅鷲 #07」）。
- `src/csv.ts`：出場單三級制初評（`0`／`1`／`2`）與 `GRADE_CSV_COLUMNS` CSV 匯出。
- `build.mjs`：以 `esbuild` 打包為單一 GAS 執行檔 `dist/gas/Code.gs`，並複製 `appsscript.json`。
- `clasp.json.example`：clasp 設定範本（實務部署時複製為 `.clasp.json` 並填入 `scriptId`；`.clasp.json` 已列入 `.gitignore`）。
- `appsscript.json`：GAS Web App manifest（設定為「以部署者／老師身分執行」且「限學校網域存取」）。

## 試算表 Schema（4 個分頁）

### 1. `submissions`（append-only）

所有學生提交（測資報告、對戰摘要、出場單、進階課 AI）皆以 append-only 寫入，程式碼上限 **20,000 字元**（超過即拒絕），並以 `submissionId` 作為冪等去重鍵。

| 欄位順序 | 欄名 | 型別／說明 |
|---|---|---|
| 1 | `submissionId` | string，前端產生的 UUID v4（冪等鍵） |
| 2 | `serverReceivedAt` | string，伺服器端 ISO 8601 時間戳 |
| 3 | `email` | string，由 `Session.getActiveUser().getEmail()` 取得並轉小寫 |
| 4 | `alias` | string，對應班級的匿名代號（如「藍色獅鷲 #07」） |
| 5 | `classId` | string，班級代號 |
| 6 | `levelId` | string，關卡代號（如 `js-s1-u04`） |
| 7 | `difficulty` | `'normal' \| 'hard'` |
| 8 | `kind` | `'tests' \| 'battle' \| 'exit-ticket' \| 'ai'` |
| 9 | `codeHash` | string，SHA-256(code) hex |
| 10 | `code` | string，學生程式碼（≤ 20,000 字元） |
| 11 | `pasteEvents` | number，大段貼上事件次數 |
| 12 | `clientCreatedAt` | string，前端建立時間（ISO 8601） |
| 13 | `clientVersion` | string，工作台版本 |
| 14 | `payloadJson` | string，`TestReport`／`BattleSummary`／`ExitTicket` 的 JSON 字串（`kind === 'ai'` 時為空字串） |

### 2. `aliases`

紀錄每位使用者在各班級對應的匿名代號，保證同一班級內 `alias` 不重複，同一學生重複呼叫 `whoami` 取得相同代號。

| 欄位順序 | 欄名 | 型別／說明 |
|---|---|---|
| 1 | `email` | string，使用者 email（小寫） |
| 2 | `classId` | string，班級代號 |
| 3 | `alias` | string，匿名代號（如「藍色獅鷲 #07」） |
| 4 | `createdAt` | string，建立時間（ISO 8601） |

### 3. `batch_results`

老師端批次對戰結算結果。寫入時以 `(batchId, playerAlias, opponentAlias, seed)` 作為複合去重鍵。

| 欄位順序 | 欄名 | 型別／說明 |
|---|---|---|
| 1 | `batchId` | string，批次結算 UUID |
| 2 | `classId` | string，班級代號 |
| 3 | `levelId` | string，關卡代號 |
| 4 | `playerAlias` | string，玩家匿名代號（戰績歸屬對象） |
| 5 | `opponentAlias` | string，對手匿名代號 |
| 6 | `playerCodeHash` | string，玩家 AI codeHash |
| 7 | `opponentCodeHash` | string，對手 AI codeHash |
| 8 | `seed` | number，對戰隨機種子 |
| 9 | `outcome` | `'win' \| 'lose' \| 'draw' \| 'error' \| 'timeout'`（`error` 與 `timeout` 皆計為負） |
| 10 | `turns` | number，對戰回合數 |
| 11 | `recordedAt` | string，伺服器寫入時間（ISO 8601） |

### 4. `teachers`

老師名單白名單；所有老師端 API（`listClassAIs`、`submitBatchResults`、`exportGradesCsv`）皆檢查當前使用者 email 是否在此分頁，否則拒絕存取。

| 欄位順序 | 欄名 | 型別／說明 |
|---|---|---|
| 1 | `email` | string，老師 Google Workspace email（比對時不分大小寫） |
| 2 | `classId` | string，選填；老師預設所屬班級 |
| 3 | `name` | string，選填；老師備註名稱（不對學生公開） |

## 成績匯出彙總規則（`exportGradesCsv`）

- 依 `GRADE_CSV_COLUMNS` 順序輸出 CSV，每位學生每關一列。
- 測資成績（`basicPassed`、`basicTotal`、`hardPassed`、`hardTotal`、`usedSkeleton`）：取該生該關最後一筆 `kind === 'tests'` 提交（無則為 0 / false）。
- 出場單初評（`exitTicketLevel`）：取最後一筆 `kind === 'exit-ticket'` 依契約三級制計算（未交為 `0`；`lineVerified && note.trim().length >= 8 && (!diagnosedSample || reasonMatched === true)` 為 `2`；其餘已交情況含 `diagnosedSample && reasonMatched === false` 為 `1`）。
- `pasteEvents`：取該生該關提交紀錄中的最大值。
- `lastSubmittedAt`：取該生該關最後一次伺服器收件時間（`serverReceivedAt`）。

## 建置與測試

```bash
# 於 gas/storage/ 打包 GAS 單一檔案 dist/gas/Code.gs
npm run build --workspace=@pt/gas-storage

# 於 repo 根目錄執行全專案型別檢查與 Vitest 測試
npm run typecheck
npm test
```

## Clasp 使用範本

```bash
cp gas/storage/clasp.json.example gas/storage/.clasp.json
# 編輯 .clasp.json 填入試算表綁定的 GAS scriptId
npm run build --workspace=@pt/gas-storage
```
