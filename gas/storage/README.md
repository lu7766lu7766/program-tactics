# `@pt/gas-storage`（WP3 儲存層 v2）

Google Apps Script（GAS）Web App ＋ Google 試算表，實作 `packages/contracts` 的 `StorageApi` 與 RPC 協定（`rpc.ts`）。

前端放在 Vercel（靜態網站），任何 Google 帳號都能登入；後端只提供一個 `doPost` JSON API，不再提供任何網頁。規模設計為數百人以內。

## 架構一覽

```
學生瀏覽器（Vercel）
  │ ① Google Identity Services 取得 ID token
  │ ② fetch POST text/plain → GAS /exec     { v:2, method:'signIn', args:[idToken] }
  ▼
GAS Web App（以站長身分執行、任何人皆可存取）
  ├─ signIn：驗 ID token（JWT 預檢 → tokeninfo）→ 簽發 Session（HMAC-SHA256）
  ├─ 其餘方法：驗 Session（常數時間比對 HMAC、檢查過期與撤銷）→ 依班級授權 → 讀寫試算表
  └─ 標準解：打包時嵌入 Code.gs，只有 getSolution 能取出
```

- 身分一律來自 Session；前端傳來的 email、alias 都不被信任。
- GAS 可被呼叫的頂層函式只有 `doGet`、`doPost`（建置測試鎖住）。
- 學生資料只存在站長的 Google 試算表。

## 目錄與檔案

| 檔案 | 說明 |
|---|---|
| `src/gas-entry.ts` | 打包進入點，只匯出 `doGet`、`doPost`；`__PT_SOLUTIONS__` 由 build 注入 |
| `src/rpc.ts` | `handleRpc`：解析請求、版本檢查、方法白名單、錯誤轉 `RpcResponse`；`doGet` 說明文字 |
| `src/auth.ts` | 指令碼屬性檢查、`signIn`、Session 簽發／驗證／撤銷 |
| `src/storage-service.ts` | 班級、加入代碼、提交、幽靈、排行、標準解、批次結算、成績匯出（全部以呼叫者為範圍） |
| `src/ids.ts`、`src/alias.ts` | 加入代碼／班級 ID／匿名代號產生器 |
| `src/codec.ts` | 純 TS 的 UTF-8、Base64URL、常數時間比較（不依賴 GAS 專屬 API，可在 Node 測試） |
| `src/csv.ts` | 出場單三級制初評、CSV 公式注入防護、成績 CSV |
| `src/adapters.ts` | GAS 服務抽象：Spreadsheet、Lock、Cache、Properties、UrlFetch、Content、Utilities（含 HMAC） |
| `src/gas-adapter.ts` | 真實 GAS 的 adapter 實作 |
| `build.mjs` | esbuild 打包成 `dist/gas/Code.gs`，同時從 `content/levels/*.json` 嵌入標準解 |
| `appsscript.json` | Web App 設定：`USER_DEPLOYING`＋`ANYONE_ANONYMOUS` |
| `test/` | vitest：fake adapters、RPC／登入／班級／授權／標準解測試，以及在 Node VM 執行真正 `Code.gs` 的端對端測試 |

---

## 部署步驟

> 以下以「站長」代稱負責部署並持有試算表的 Google 帳號。**試算表 ID、Script ID、Client ID、SESSION_SECRET 都不要寫進 repo。**

### 步驟 1：建立 Google OAuth Client ID（給前端登入用）

1. 前往 Google Cloud Console →「API 和服務」→「憑證」→「建立憑證」→「OAuth 用戶端 ID」，類型選「網頁應用程式」。
2. 「已授權的 JavaScript 來源」填 Vercel 網域（例如 `https://<your-app>.vercel.app`，以及自訂網域）；本機開發另加 `http://localhost:5173`。
3. 複製「用戶端 ID」：同一個值會用在 **GAS 的 `GOOGLE_CLIENT_ID`** 與 **Vercel 的 `VITE_GOOGLE_CLIENT_ID`**。
4. 「OAuth 同意畫面」只需 `openid`、`email`、`profile` 範圍；若要開放給任何 Google 帳號，發布狀態設為「正式」。

### 步驟 2：建立儲存用試算表

1. 用站長帳號建立一份空白 Google 試算表（例如 `戰棋程式課_儲存資料庫`），**不要共用給學生**。
2. 從網址 `https://docs.google.com/spreadsheets/d/<SPREADSHEET_ID>/edit` 複製 `<SPREADSHEET_ID>`。
3. 建立分頁 **`teachers`**：第 1 列標題（例如 `email`、`note`），**A 欄**從第 2 列起填老師的 Google 信箱（見下方〈在 `teachers` 分頁加入老師〉）。
4. 其他分頁（`classes`、`memberships`、`solution_release`、`submissions`、`batch_results`）第一次用到時會自動建立，不必手動建。

### 步驟 3：安裝並登入 `clasp`，建立 GAS 專案

```bash
npm install
npx @google/clasp login          # 先到 https://script.google.com/home/usersettings 開啟 Apps Script API
```

建立一個獨立（standalone）的 Apps Script 專案（或在 script.google.com 手動建立），取得 **Script ID**（專案設定 → 指令碼 ID）：

```bash
cp gas/storage/clasp.json.example gas/storage/.clasp.json
# 編輯 gas/storage/.clasp.json，把 REPLACE_WITH_YOUR_SCRIPT_ID 換成你的 Script ID（.clasp.json 已列入 .gitignore）
```

> `rootDir` 必須維持 `dist/gas`，這樣 `clasp push` 只會推 `Code.gs` 與 `appsscript.json`。

### 步驟 4：設定指令碼屬性（Script Properties）

Apps Script 編輯器 → 左側「專案設定」（齒輪）→「指令碼屬性」→「新增指令碼屬性」，加入三筆：

| 屬性 | 值 |
|---|---|
| `GOOGLE_CLIENT_ID` | 步驟 1 的 OAuth 用戶端 ID |
| `SPREADSHEET_ID` | 步驟 2 的試算表 ID（`<SPREADSHEET_ID>`） |
| `SESSION_SECRET` | 隨機長字串，**至少 32 字元**（見下） |

**產生 `SESSION_SECRET`**（在自己的電腦上產生，貼到指令碼屬性，不要存進任何檔案或 commit）：

```bash
openssl rand -base64 48
# 或
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

> 更換 `SESSION_SECRET` 會讓所有人的 Session 立刻失效（大家需重新登入），可用於疑似外洩時的緊急處置。缺少任何一筆屬性，所有 API 都會回 `INTERNAL` 並在訊息中指出缺哪一個。

### 步驟 5：建置並推送

```bash
npm run build -w @pt/gas-storage     # 產生 gas/storage/dist/gas/Code.gs 與 appsscript.json，並嵌入 content/levels/*.json 的標準解
cd gas/storage
npx @google/clasp push               # 若詢問是否覆寫 appsscript.json，輸入 y
```

> 標準解來自打包當下的 `content/levels/*.json`。**關卡內容更新後必須重新 build、push、並建立新版本部署**，後端才拿得到新的標準解。

### 步驟 6：部署成 Web App（「以我身分執行」、「任何人皆可存取」）

1. 在 Apps Script 編輯器開啟 `Code.gs`，上方函式下拉選 `doGet` 按「執行」一次，完成首次授權（試算表、外部連線權限）。
2. 右上「部署」→「新增部署作業」→ 類型選「網頁應用程式」：
   - **執行身分**：**我**（站長）
   - **誰可以存取**：**任何人**（`ANYONE_ANONYMOUS`；前端以 `credentials: 'omit'` 呼叫，必須是匿名可存取）
3. 按「部署」，複製「網頁應用程式網址」（`https://script.google.com/macros/s/…/exec`）。
4. 用瀏覽器開這個網址，應該看到一段中文說明「這個網址是『戰棋程式課』的後端 API 位址…」，代表部署成功。

> **日後更新程式**：「部署 → 管理部署作業 → 編輯（鉛筆）→ 版本選『建立新版本』→ 部署」，網址不變。**不要用「新增部署作業」**，那會產生新網址，前端要跟著改。

### 步驟 7：把網址交給 Vercel

在 Vercel 專案的環境變數設定：

| 變數 | 值 |
|---|---|
| `VITE_GAS_API_URL` | 步驟 6 的 `/exec` 網址 |
| `VITE_GOOGLE_CLIENT_ID` | 步驟 1 的 OAuth 用戶端 ID |

重新部署前端後即可登入。`vercel.json` 的 CSP 須允許 `script.google.com`、`script.googleusercontent.com`、`accounts.google.com`（見 `docs/CONVENTIONS.md`）。

---

## 在 `teachers` 分頁加入老師

後端依 `teachers` 分頁判斷誰是老師（可開班）。**只讀 A 欄**，第 1 列是標題：

| A（email） | B（備註，後端不讀） |
|---|---|
| `teacher01@example.com` | 王老師 |
| `ta01@example.com` | 助教 |

- email 比對不分大小寫、會去除前後空白；必須是該老師登入工作台時使用的 Google 帳號。
- **立即生效**：每次呼叫都會即時查這一欄。把某人從 A 欄刪除，他當下就失去開班與老師端操作權限（已開的班資料保留，但他不能再管理）。
- 老師開班後取得 6 碼加入代碼（`classes` 分頁的 `joinCode`），學生在工作台輸入代碼加入；老師可在工作台重設代碼、封存班級、逐關開放標準解。
- 站長自己若也要開班，同樣要列在 `teachers`。

## 學期結束封存

1. **匯出成績**：老師在工作台對每個班匯出成績 CSV（`exportGradesCsv`，已排除老師本人）並另存。
2. **封存各班**：老師在工作台把每個班設為「封存」（`setClassArchived`）。封存後：學生不能再提交、也不能用代碼加入；排行榜、幽靈、成績匯出、標準解仍可查詢。
3. **備份試算表**：在 Google 雲端硬碟對該試算表「建立副本」（例如 `2026-fall_戰棋程式課_儲存資料庫_封存`），移入封存資料夾並設為僅供檢視。
4. **準備下學期**（建議擇一）：
   - **新建一份試算表**：建立空白試算表、建立 `teachers` 分頁，把指令碼屬性 `SPREADSHEET_ID` 改成新的 ID。程式與網址都不用動。
   - **沿用同一份**：保留所有分頁的第 1 列標題與 `teachers`，清空 `submissions`、`batch_results`、`classes`、`memberships`、`solution_release` 第 2 列以下。
5. （選用）更換 `SESSION_SECRET`，讓上學期的 Session 全部失效。
6. 若要完全停用舊學期的 API：「部署 → 管理部署作業」封存該部署（前端的 `VITE_GAS_API_URL` 也要同步更新）。

## 常見錯誤排除

| 症狀／訊息 | 可能原因 | 處理 |
|---|---|---|
| 前端顯示網路錯誤／CORS 錯誤，瀏覽器 Network 看到 `script.google.com` 回 HTML | 部署的「誰可以存取」不是「任何人」；或網址不是 `/exec`（用了 `/dev`）；或 GAS 配額用完時 Google 回錯誤頁 | 重新檢查部署設定；用瀏覽器直接開 `/exec`，應看到中文說明文字；到「執行作業」頁看是否有配額錯誤 |
| 所有 API 回 `INTERNAL`，訊息「缺少指令碼屬性 …」 | 指令碼屬性沒設或名稱拼錯 | 步驟 4 補齊 `GOOGLE_CLIENT_ID`、`SESSION_SECRET`、`SPREADSHEET_ID` |
| 訊息「SESSION_SECRET 太短」 | 少於 32 字元 | 重新產生較長的隨機字串 |
| 訊息「後端無法開啟儲存用的試算表」 | `SPREADSHEET_ID` 錯誤，或部署帳號對該試算表沒有編輯權限 | 檢查 ID（不是整段網址）；用部署帳號開一次該試算表確認可編輯 |
| 登入一直失敗 `TOKEN_INVALID` | 前後端的 Client ID 不一致；Vercel 網域沒加進「已授權的 JavaScript 來源」；電腦時間不準 | 比對 `GOOGLE_CLIENT_ID` 與 `VITE_GOOGLE_CLIENT_ID`；補上授權來源；校正系統時間 |
| 登入偶爾回 `INTERNAL`「暫時無法連線到 Google 驗證服務」 | tokeninfo 暫時失敗（5xx／逾時） | 前端會自動重試；持續發生時檢查 UrlFetch 配額 |
| 老師看不到開班功能，或呼叫老師 API 得 `FORBIDDEN` | 登入的帳號不在 `teachers` 的 A 欄（或與工作台登入的 Google 帳號不同） | 在 A 欄加入正確的 email（不分大小寫） |
| 學生輸入代碼得「請約 N 分鐘後再試」（`RATE_LIMITED`） | 同一帳號累積 5 次錯誤代碼，鎖 10 分鐘 | 等候；老師確認學生拿到的是最新代碼（重設代碼後舊代碼立即失效） |
| 加入回「班級已滿」 | 該班學生數達上限（預設 60，不含老師） | 在 `classes` 分頁調高該班 `capacity` 欄 |
| 大量 `BUSY`（訊息「目前同時送出的人較多」） | 全班同時送出，`LockService` 排隊超過 5 秒 | 前端會依 `retryAfterMs` 加抖動退避重試（最多 6 次），資料不會遺失（`submissionId` 冪等） |
| 登出後 Session 仍可用 | `CacheService` 屬盡力而為，撤銷名單可能被提早清掉（極少見） | 緊急時更換 `SESSION_SECRET` |
| `Exception: Service invoked too many times` 或 `Quota exceeded` | 超過 GAS 每日配額（UrlFetch、試算表讀寫、執行時間） | 見下方〈已知限制〉；課前避免全班同時重新登入 |
| 修改程式後線上行為沒變 | 只 push 沒有建立新版本部署 | 步驟 6 的「建立新版本」 |

## 已知限制與風險

- **302 轉址與 CORS**：GAS Web App 對 POST 會先回 302 到 `script.googleusercontent.com`，由後者回 JSON。前端必須 `Content-Type: text/plain`（simple request，不觸發 preflight）、`redirect: 'follow'`、`credentials: 'omit'`。`ContentService` 無法自訂回應標頭，所以 CORS 完全依賴 Google 的轉址端點。出現 Google 自己的 HTML 錯誤頁（配額、部署失效）時沒有 CORS 標頭，前端只會看到網路錯誤，無法讀到訊息。
- **`ContentService` 限制**：不能設定狀態碼與標頭，所有錯誤都是 HTTP 200 加 `{ ok:false, error }` 本文；doGet 的說明頁為純文字（不用 `HtmlService`，避免 Google 的橫幅與 iframe 沙箱）。
- **UrlFetch 配額**：只有 `signIn` 會外連 tokeninfo（每次 1 次）。一般帳號每日約 2 萬次、Workspace 約 10 萬次，數百人完全足夠；Session 6 小時，不要設太短以免重複登入。
- **其他 GAS 配額**：每次執行最長約 6 分鐘、`LockService` 與 `CacheService`（單值 ≤ 100 KB、保存 ≤ 6 小時）為盡力而為。`CacheService` 只用於快取與撤銷名單／猜碼次數，不是權威資料；快取被清掉時：撤銷的 Session 可能復活至到期（≤ 6 小時）、猜碼計數歸零。
- **隨機性**：`jti`、加入代碼、班級 ID 以 `Utilities.getUuid()`（UUID v4）取得隨機位元，不使用 `Math.random()`。
- **猜碼防護**：6 碼、31 個字元（約 8.9 億種）＋每帳號 5 次／10 分鐘；攻擊者需大量 Google 帳號才有意義，以國高中情境足夠。
- **同時拿鎖的寫入**：提交前的授權檢查在鎖外進行（讀取較快），封存與提交同一瞬間競爭時，可能多收一筆剛好在封存前送出的提交，屬可接受範圍。
- **ID token 檢查**：不限制網域（任何 Google 帳號都能登入），身分只認 tokeninfo 驗證過的 `email`（要求 `email_verified === 'true'`）。

## 試算表 Schema

所有寫入列都先把儲存格設為純文字（`@`），防止以 `=`、`+`、`-`、`@` 開頭的內容被當成公式。布林值以 `'true'`／`'false'` 字串存放。

### `teachers`（站長手動維護）

| A | 說明 |
|---|---|
| `email` | 老師的 Google 信箱；只讀這一欄，第 1 列是標題 |

### `classes`

| 欄 | 說明 |
|---|---|
| `classId` | 後端產生的不可猜 ID（`c-` 加 12 碼） |
| `name` | 班名（1–50 字） |
| `teacherEmail` | 開班老師 |
| `joinCode` | 6 碼加入代碼（大寫；全域唯一，比對時忽略大小寫） |
| `capacity` | 學生人數上限（預設 60，不含老師） |
| `archived` | `true`／`false` |
| `createdAt` | ISO 8601 |

### `memberships`

| 欄 | 說明 |
|---|---|
| `classId`、`email` | 成員（email 小寫，來自 Session） |
| `displayName` | 加入時的 Google 顯示名稱（只供老師對照） |
| `alias` | 該班內唯一的匿名代號（如「藍色獅鷲 #07」）；同一人在不同班有不同 alias |
| `role` | `student`／`teacher`（開班老師本人也有一列） |
| `joinedAt` | ISO 8601 |

### `solution_release`

| 欄 | 說明 |
|---|---|
| `classId`、`levelId` | 每個（班級, 關卡）只有一列，開關時更新同一列 |
| `released` | `true`／`false` |
| `updatedAt` | ISO 8601 |

### `submissions`（append-only）

`submissionId`（冪等鍵）、`serverReceivedAt`、`email`（來自 Session）、`alias`（來自 memberships）、`classId`、`levelId`（須符合 `/^(js|gas)-s[12]-u\d{2}$/`）、`difficulty`、`kind`（`tests`／`battle`／`exit-ticket`／`ai`）、`codeHash`、`code`（≤ 20,000 字元）、`pasteEvents`、`clientCreatedAt`、`clientVersion`、`payloadJson`。

### `batch_results`

`batchId`、`classId`、`levelId`、`playerAlias`、`opponentAlias`、`playerCodeHash`、`opponentCodeHash`、`seed`、`outcome`（`win`／`lose`／`draw`／`error`／`timeout`，`error` 與 `timeout` 計為負）、`turns`、`recordedAt`。去重鍵 `(batchId, playerAlias, opponentAlias, seed)`。

> 舊版的 `aliases` 分頁不再使用，可保留作為紀錄或自行刪除。猜碼次數只存在 `CacheService`（`joinfail:<email>`），沒有 `join_failures` 分頁。

## 授權規則摘要

| 方法 | 誰能呼叫 |
|---|---|
| `signIn` | 任何持有效 Google ID token 的人 |
| `whoami`、`joinClass`、`signOut` | 已登入者 |
| `submit` | 該班成員；班級已封存 → `FORBIDDEN` |
| `listGhosts`、`leaderboard`、`listReleasedSolutions` | 該班成員（含開班老師） |
| `getSolution` | 該班成員且該關已開放；**開班老師**（同時仍在 `teachers`）一律可取 |
| `createClass` | `teachers` 內的人 |
| `setClassArchived`、`resetJoinCode`、`setSolutionReleased`、`listClassAIs`、`exportGradesCsv`、`submitBatchResults` | 該班的開班老師。`submitBatchResults` 逐列驗證 classId 與雙方 alias 屬於該班，全部通過才寫入 |

不是成員、或班級不存在，一律回 `FORBIDDEN`（不透露班級是否存在）；錯誤碼與訊息見 `packages/contracts/src/rpc.ts`，給使用者看的訊息皆為繁體中文。

## 本機建置與測試

```bash
npm run build -w @pt/gas-storage     # → gas/storage/dist/gas/Code.gs、appsscript.json
npm run typecheck                    # 全專案型別檢查
npm test                             # vitest（含在 Node VM 內執行真正 Code.gs 的端對端測試）
```
