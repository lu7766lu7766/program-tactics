# `@pt/gas-storage`（WP3 儲存層）

Google Apps Script（GAS）Web App 後端與試算表儲存層，實作 `packages/contracts/src/storage.ts` 定義的 `StorageApi` 契約，並透過 `doGet` 提供學生工作台（`Workbench.html`）與老師專用併發壓測工具（`LoadTest.html`）。

## 目錄與檔案

- `src/adapters.ts`：GAS 服務抽象介面（`SpreadsheetApp`、`LockService`、`CacheService`、`Session`、`Utilities`、`HtmlService`）。
- `src/gas-adapter.ts`：真實 GAS 執行期的 adapter 實作（延遲解析試算表與快取服務）。
- `src/storage-service.ts`：核心商業邏輯（`createSyncStorage`、`createStorageApi`、`findTeacherEntry`）。
- `src/webapp.ts`：`doGet` 路由與老師權限檢查（預設回傳 `Workbench`，`?mode=loadtest` 僅限老師）。
- `src/gas-entry.ts`：GAS 全域函式進入點（僅暴露 `doGet` 與 7 個 `StorageApi` 函式）。
- `src/alias.ts`：班級內唯一匿名代號產生器（如「藍色獅鷲 #07」）。
- `src/csv.ts`：出場單三級制初評（`0`／`1`／`2`）、CSV 公式注入防護與 `GRADE_CSV_COLUMNS` CSV 匯出。
- `loadtest/`：瀏覽器併發壓測工具 [LoadTest.html](./loadtest/LoadTest.html) 與[操作說明](./loadtest/README.md)。
- `build.mjs`：以 `esbuild` 打包為 `dist/gas/Code.gs`，複製 `Workbench.html`（無建置檔時產生中文佔位頁並印出警告）、`LoadTest.html` 與 `appsscript.json`。
- `clasp.json.example`：clasp 設定範本（實務部署時複製為 `.clasp.json` 並填入 `scriptId`；`.clasp.json` 已列入 `.gitignore`）。
- `appsscript.json`：GAS Web App manifest（設定為「以部署者／老師身分執行」且「限學校網域存取」）。

---

## 部署步驟（從 `clasp login` 到 Web App 上線）

### 步驟 1：安裝並登入 `clasp`

1. 確認本機已安裝 Node.js（建議 v20+）與 `npm install` 完成。
2. 以**將負責部署與持有試算表的老師 Google Workspace 帳號**（例如 `teacher01@example.edu`）開啟瀏覽器並啟用 Google Apps Script API：
   - 前往 `https://script.google.com/home/usersettings`
   - 將 **Google Apps Script API** 切換為 **開啟**。
3. 在終端機執行 `clasp login` 完成 OAuth 登入（若未全域安裝 `clasp`，可用 `npx @google/clasp`）：
   ```bash
   npx @google/clasp login
   ```
   登入成功後憑證會寫入家目錄或專案 `.clasprc.json`（已列入 `.gitignore`，切勿提交至版本庫）。

### 步驟 2：建立儲存試算表並取得 Script ID

1. 使用**同一位老師帳號**（`teacher01@example.edu`）在 Google 雲端硬碟建立一份新的空白 Google 試算表，命名為例如 `戰棋程式課_儲存資料庫`。
2. （建議）**不要將這份試算表共用給學生**——僅保留給授課老師／助教存取即可。
3. 點選試算表上方選單 **擴充功能 → Apps Script**，開啟綁定的指令碼編輯器。
4. 在左側選單點選 **專案設定（齒輪圖示）**，複製 **指令碼 ID（Script ID）**。
5. （選用）建議將專案名稱改為 `戰棋程式課 Storage`。

### 步驟 3：設定 `.clasp.json`

在 repo 根目錄複製範本並填入剛剛複製的 `scriptId`：

```bash
cp gas/storage/clasp.json.example gas/storage/.clasp.json
```

編輯 `gas/storage/.clasp.json`：

```json
{
  "scriptId": "填入您的_SCRIPT_ID",
  "rootDir": "dist/gas"
}
```

> **注意**：`rootDir` 必須維持 `dist/gas`，這樣 `clasp push` 才會只推播打包後的 `Code.gs`、`Workbench.html`、`LoadTest.html` 與 `appsscript.json`。

### 步驟 4：建置與 `clasp push`

1. 若前端工作台（`@pt/workbench`）已經可建置，先建置前端單一 HTML 檔：
   ```bash
   npm run build -w @pt/workbench
   ```
   > 若尚未建置前端工作台，可直接跳到下一步；`build.mjs` 會在 console 印出警告並產生中文佔位頁 `dist/gas/Workbench.html`，方便先測試後端與壓測頁。
2. 建置儲存層 GAS 套件：
   ```bash
   npm run build -w @pt/gas-storage
   ```
   確認 `gas/storage/dist/gas/` 目錄下出現以下 4 個檔案：
   - `Code.gs`
   - `Workbench.html`
   - `LoadTest.html`
   - `appsscript.json`
3. 推播至 Google Apps Script：
   ```bash
   cd gas/storage
   npx @google/clasp push
   ```
   若出現覆寫 `appsscript.json` 的確認提示，輸入 `y` 確認即可（本專案需要 `appsscript.json` 內的 `executeAs` 與 `access` 設定）。

### 步驟 5：部署 Web App（`doGet`）

1. 回到試算表綁定的 **Apps Script 編輯器**（重新整理頁面確認檔案已推播）。
2. 點選右上角 **部署 → 新增部署作業**。
3. 左側類型齒輪選擇 **網頁應用程式（Web app）**：
   - **說明**：例如 `2026-fall v1`
   - **執行身分（Execute as）**：選擇 **`我（teacher01@example.edu）`**（對應 `appsscript.json` 的 `USER_DEPLOYING`）
   - **誰可以存取（Who has access）**：選擇 **`<學校網域> 內的任何人`**（對應 `appsscript.json` 的 `DOMAIN`）
4. 點選 **部署**，完成首次 Google OAuth 權限審查與授權後，複製產出的 **網頁應用程式網址（`/exec` 結尾）**。
5. 將該網址提供給學生進入工作台；老師加上 `?mode=loadtest` 即可開啟併發壓測工具（詳見 [loadtest/README.md](./loadtest/README.md)）。

> **日後更新程式**：請點選 **部署 → 管理部署作業 → 編輯（鉛筆圖示）→ 版本選「建立新版本」→ 部署**，即可維持學生書籤或 Classroom 上的同一個 `/exec` 網址不變。

---

## 部署選項設計理由

`gas/storage/appsscript.json` 固定設定如下：

```json
"webapp": {
  "executeAs": "USER_DEPLOYING",
  "access": "DOMAIN"
}
```

1. **為何「執行身分」選「以我（老師）身分執行（`USER_DEPLOYING`）」？**
   - **資料隔離與防竄改**：只有老師帳號擁有底層試算表的寫入權限；學生完全不需要知道試算表網址，也無法自行打開試算表偷看他人程式碼、修改分數或編輯 `teachers` 白名單。
   - **降低學生授權門檻**：若改用「以存取使用者身分執行」，每位學生都必須被加入試算表編輯者並逐一點擊「未經審查的應用程式」授權寫入雲端試算表，不但風險高且容易被學校 IT 政策阻擋。
   - **仍可驗證學生身分**：在同一 Workspace 網域內，`Session.getActiveUser().getEmail()` 仍能取得前端登入學生的真實校內帳號，前端完全不需傳送 email，杜絕偽造身分提交。
2. **為何「誰可以存取」選「學校網域內的所有使用者（`DOMAIN`）」？**
   - **阻擋外部匿名流量**：僅限學校 Google Workspace 網域（例如 `example.edu`）登入的使用者開啟，外部一般 `@gmail.com` 帳號無法存取。
   - **確保 `getEmail()` 有效**：Google Apps Script 規定只有當存取範圍為「網域內」且呼叫者已登入同網域帳號時，`Session.getActiveUser().getEmail()` 才會回傳使用者信箱；若開成「所有人（`ANYONE`）」將會回傳空字串而導致所有學生無法登入。

---

## 如何在 `teachers` 分頁加入老師

後端會依據試算表內 `teachers` 分頁判斷呼叫者角色（`teacher` 或 `student`）。

1. 開啟儲存層 Google 試算表，確認已有 **`teachers`** 分頁（若尚未建立，請手動新增分頁並命名為 `teachers`，第 1 列依序填入標題 `email`、`classId`、`name`）。
2. 從第 2 列起填入每位老師／助教的資料：
   | `email` | `classId` | `name` |
   |---|---|---|
   | `teacher01@example.edu` | `class-101` | 王老師 |
   | `ta01@example.edu` | `class-101` | 助教 |
3. **欄位說明**：
   - `email`：老師的學校 Google Workspace 信箱（後端比對時會自動去除空白並轉小寫）。
   - `classId`：選填；當老師自己呼叫 `whoami` 且尚未有班級紀錄時使用的預設班級代號。
   - `name`：選填；僅供老師在試算表內辨識用，**不會**回傳給學生。
4. **重要提醒**：**部署 Web App 的老師本人（例如 `teacher01@example.edu`）也必須加入 `teachers` 分頁**，否則呼叫 `listClassAIs`、`submitBatchResults`、`exportGradesCsv` 或開啟 `?mode=loadtest` 時會被視為 `student` 而遭拒絕。
5. 若某位帳號先前曾以 `student` 身分被寫入 `aliases` 快取，將其加入 `teachers` 後不需清空 `aliases`，`whoami` 每次都會即時檢查 `teachers` 分頁（唯注意 `CacheService` 仍可保留代號，角色會立即變為 `teacher`）。

---

## 學期結束封存流程

1. **匯出並備份各班成績 CSV**：
   - 以老師帳號在工作台（或透過開發者驗證呼叫 `exportGradesCsv(classId)`）匯出各班最終成績 CSV 並另存留底。
2. **清理壓測測試資料（若有執行）**：
   - 若學期中曾使用 `?mode=loadtest` 實測，先篩選 `submissions` 與 `aliases` 中 `classId === 'loadtest'` 的資料列並刪除。
3. **停用舊 Web App 部署**：
   - 進入 Apps Script 編輯器 → **部署 → 管理部署作業** → 將該學期使用的部署點選 **封存部署**，防止學期結束後舊網址仍可被寫入。
4. **複製整份試算表作為學期封存檔**：
   - 在 Google 雲端硬碟對該試算表右鍵 → **建立副本**，命名為例如 `2026-fall_戰棋程式課_儲存資料庫_封存`，移入年度封存資料夾並設為僅供檢視。
5. **準備下一學期環境**：
   - **建議作法**：為新學期建立一份全新的空白試算表，綁定新的 Script ID 重新部署，避免單張試算表長期累積數萬列導致讀寫與鎖等待時間拉長。
   - 若沿用同一份試算表，請保留第 1 列標題與 `teachers` 分頁，清空 `submissions`、`aliases`、`batch_results` 第 2 列以下的資料列後再重新部署新版 Web App。

---

## 常見錯誤排除

| 症狀 / 錯誤訊息 | 可能原因 | 排除步驟 |
|---|---|---|
| **學生看到「無法辨識你的學校帳號…」或後端 `getEmail()` 回空字串** | 1. Web App 部署權限誤設為「所有人（Anyone）」而非「學校網域內」<br>2. 學生瀏覽器同時登入個人 `@gmail.com` 與學校帳號（GAS 多重帳號已知問題）<br>3. 學校 Workspace 網域管理員政策限制 Apps Script 讀取網域內成員 email | 1. 檢查部署設定：`執行身分 = 我`、`誰可以存取 = 學校網域內的所有使用者`。<br>2. 請學生改用**無痕視窗**或獨立 Chrome 設定檔，**只登入學校帳號**後重新整理。<br>3. 用 `gas/course-kit/preflight` 實測該網域政策是否允許 `Session.getActiveUser().getEmail()`；若被管理員政策封鎖，請校方 IT 調整 Apps Script 網域設定。 |
| **Quota exceeded（每日執行時間 / 試算表讀寫 / 快取上限）** | 1. 單日大量讀取全表或無快取重刷<br>2. 單次程式碼超過試算表或快取限制<br>3. 同學反覆刷新工作台 | 1. 本專案已針對 `listGhosts`、`leaderboard`、`listClassAIs` 加上 `CacheService`（TTL 5 分鐘、上限 95 KB），`submit` 去重僅讀取 `submissionId` 單欄，單筆程式碼上限為 20,000 字元。<br>2. 若因資料列過多（超過 10,000 列）造成單次執行逾時或配額耗盡，請依班級或學期拆分試算表封存。 |
| **鎖逾時（Lock timeout）或大量收到 `retryAfterMs`** | 1. 全班同時按下送出，`LockService.getScriptLock().tryLock(5000)` 排隊超過 5 秒<br>2. 試算表列數過多導致鎖內寫入耗時上升 | 1. 本系統遇到拿不到鎖時不會掉資料，而是回傳 `{ ok: false, retryAfterMs: 1500 }`，由前端依 `submissionId` 冪等鍵與指數退避隨機抖動重試（最多 6 次）。<br>2. 課前務必使用 `?mode=loadtest`（[操作說明](./loadtest/README.md)）進行 40 筆併發實測，確認最終遺失數為 `0`。<br>3. 若鎖等待時間明顯變長，檢查 `submissions` 是否累積過多舊資料，進行分班建表或封存。 |
| **老師開啟 `?mode=loadtest` 被擋在「權限不足」** | 目前登入帳號未列在 `teachers` 分頁，或瀏覽器預設登入到個人／學生帳號 | 確認 `teachers` 分頁已有該老師 email，且瀏覽器僅登入該老師帳號後重新整理。 |

---

## 試算表 Schema（4 個分頁）

### 1. `submissions`（append-only）

所有學生提交（測資報告、對戰摘要、出場單、進階課 AI）皆以 append-only 寫入，程式碼上限 **20,000 字元**（超過即拒絕），並以 `submissionId` 作為冪等去重鍵。寫入時強制設定儲存格格式為純文字（`@`），防止 `=` / `+` / `-` / `@` 開頭的內容被試算表當成公式執行。

| 欄位順序 | 欄名 | 型別／說明 |
|---|---|---|
| 1 | `submissionId` | string，前端產生的 UUID v4（冪等鍵） |
| 2 | `serverReceivedAt` | string，伺服器端 ISO 8601 時間戳 |
| 3 | `email` | string，由 `Session.getActiveUser().getEmail()` 取得並轉小寫 |
| 4 | `alias` | string，對應班級的匿名代號（如「藍色獅鷲 #07」） |
| 5 | `classId` | string，班級代號 |
| 6 | `levelId` | string，關卡代號（須符合 `/^(js\|gas)-s[12]-u\d{2}$/`，如 `js-s1-u04`） |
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

老師名單白名單；所有老師端 API（`listClassAIs`、`submitBatchResults`、`exportGradesCsv`）與 `?mode=loadtest` 皆檢查當前使用者 email 是否在此分頁，否則拒絕存取。

| 欄位順序 | 欄名 | 型別／說明 |
|---|---|---|
| 1 | `email` | string，老師 Google Workspace email（比對時不分大小寫） |
| 2 | `classId` | string，選填；老師預設所屬班級 |
| 3 | `name` | string，選填；老師備註名稱（不對學生公開） |

---

## 成績匯出彙總規則（`exportGradesCsv`）

- 依 `GRADE_CSV_COLUMNS` 順序輸出 CSV，每位學生每關一列（含 CSV 公式注入防護，文字欄位若以 `=`、`+`、`-`、`@`、`Tab`、`CR` 開頭會加上單引號前綴）。
- 測資成績（`basicPassed`、`basicTotal`、`hardPassed`、`hardTotal`、`usedSkeleton`）：取該生該關最後一筆 `kind === 'tests'` 提交（無則為 0 / false）。
- 出場單初評（`exitTicketLevel`）：取最後一筆 `kind === 'exit-ticket'` 依契約三級制計算（未交為 `0`；`lineVerified && note.trim().length >= 8 && (!diagnosedSample || reasonMatched === true)` 為 `2`；其餘已交情況含 `diagnosedSample && reasonMatched === false` 為 `1`）。
- `pasteEvents`：取該生該關提交紀錄中的最大值。
- `lastSubmittedAt`：取該生該關最後一次伺服器收件時間（`serverReceivedAt`）。

---

## 本機建置與測試

```bash
# 打包 GAS 輸出至 gas/storage/dist/gas/
npm run build -w @pt/gas-storage

# 於 repo 根目錄執行全專案型別檢查與 Vitest 測試
npm run typecheck
npm test
```
