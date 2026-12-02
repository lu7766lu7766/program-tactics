# 併發壓測工具操作說明（學校網域實測）

本目錄提供部署於 GAS 端的瀏覽器併發壓測頁面 [LoadTest.html](./LoadTest.html)，供老師在開課前驗證 `LockService`、`CacheService` 與前端「冪等鍵＋指數退避隨機抖動重試」機制在學校 Google Workspace 網域內的實際承受能力。

---

## 一、事前準備

1. 確認已完成 `gas/storage` 的建置與推播，且 `dist/gas/` 內包含 `Code.gs`、`Workbench.html`、`LoadTest.html`、`appsscript.json`：
   ```bash
   npm run build -w @pt/gas-storage
   cd gas/storage && clasp push
   ```
2. 確認已部署為 Web App，且設定為：
   - **執行身分**：`我`（以老師身分執行，`USER_DEPLOYING`）
   - **誰可以存取**：`學校網域內的所有使用者`（`DOMAIN`）
3. 確認您目前使用的老師帳號 email 已寫入儲存試算表的 **`teachers`** 分頁（欄位：`email`、`classId`、`name`）。
   - `doGet?mode=loadtest` 會檢查使用者是否列在 `teachers` 分頁；學生或未授權帳號開啟時會直接被拒絕，不會載入壓測頁。

---

## 二、開啟與單機 40 筆併發實測

1. 以老師帳號登入瀏覽器，開啟已部署的 Web App 網址並在結尾加上 `?mode=loadtest`：
   ```
   https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec?mode=loadtest
   ```
2. 頁面載入後，確認上方狀態列顯示「**老師身分確認成功**」。
3. 使用預設參數（建議首次測試先不更動）：
   - **同時送出筆數（N）**：`40`（模擬一個班級 40 位學生同時按送出）
   - **最多重試次數**：`6`（對應 `packages/contracts/src/storage.ts` 契約）
   - **失敗預設退避基準**：`1500` ms
   - **測試班級 `classId`**：`loadtest`（方便測試結束後從試算表一次篩選清除）
   - **關卡 `levelId`**：`js-s1-u01`
4. 點擊 **「開始併發壓測（送出 40 筆）」**，靜待所有請求與重試跑完。

---

## 三、結果判讀標準

| 指標 | 預期正常值 | 異常時的意義與處理方向 |
|---|---|---|
| **最終遺失數** | **`0`** | 若 `> 0`，表示部分請求在重試 6 次後仍失敗或遭拒絕；請展開下方逐筆明細檢查錯誤訊息（例如 `submissions` 分頁累積過多列導致鎖逾時，或觸發 Google 單人併發配額）。 |
| **成功數** | **`40`**（與 N 相等） | 代表所有提交都安全落盤，無任何遺失。 |
| **重試次數分布** | `0` 次與 `1~3` 次占多數 | 併發 40 筆時 `LockService`（等待上限 5 秒）會讓部分請求拿到 `retryAfterMs: 1500` 並自動退避重試，此屬正常預期現象。 |
| **duplicate 數** | 首次執行通常為 `0`；偶有 RPC 逾時重試成功時會 `> 0` | 點擊 **「重送已成功項目（驗證 duplicate 去重）」** 後，應看到 `成功數 = 40`、`duplicate 數 = 40`，且試算表 `submissions` 分頁**不會**新增重複列。 |
| **最慢完成時間** | 通常落於 `10 ~ 45 秒` 內 | 若超過 60 秒或大量進入第 5～6 次重試，代表試算表寫入偏慢（常見於舊學期累積上萬列資料未封存）。 |

### 試算表落盤確認

壓測結束後，開啟儲存層試算表的 `submissions` 分頁確認：
1. `classId` 為 `loadtest` 的資料列數 **剛好等於 40 列**（再按一次「重送已成功項目」後，仍維持 40 列，無任何重複 `submissionId`）。
2. 所有測試列都有正確填入 `serverReceivedAt`、`email`、`alias`、`levelId`。

---

## 四、多帳號模擬全班實測（選用）

單一老師帳號在同一個瀏覽器同時送出 40 筆，會額外受限於 Google Apps Script「單一使用者同時執行數（約 30 條）」上限；真實課堂上 40 位不同學生各自送出時，主要瓶頸只有試算表的 `ScriptLock`。

若要更貼近真實課堂情境，可請兩位以上已列入 `teachers` 分頁的教師或助教同時開啟 `?mode=loadtest`（每人設定送出 `20` 筆、共 `40` 筆以上）並倒數一起點擊開始。

---

## 五、測試後清理

實測確認無誤後，建議將試算表中的測試資料清乾淨，以免混入正式成績或佔用列數：
1. 在 `submissions` 分頁篩選 `classId = loadtest`，選取這些資料列並刪除（**切勿刪除第 1 列標題列**）。
2. 若不需要保留老師在 `loadtest` 班級的匿名代號，也可一併清除 `aliases` 分頁中 `classId = loadtest` 的資料列。
3. 若有執行 `ai` 類型壓測並寫入測試資料，亦可清空後從瀏覽器確認 `loadtest` 資料已移除。
