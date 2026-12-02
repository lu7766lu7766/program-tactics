# IT 預檢腳本（preflight）使用說明

開課前請學校 IT 人員或教師使用**真實的學生帳號**（例如網域內的測試學生帳號 `student01@example.edu`）執行本預檢專案，確認學校 Google Workspace 政策是否允許各項課程功能。

## 檢查項目一覽

1. **授權未驗證的指令碼**：確認學生是否能授權試算表綁定的未驗證 GAS 專案。
2. **建立可安裝觸發器**：測試 `ScriptApp.newTrigger(...)` 並在建立後立刻刪除（不殘留觸發器）。
3. **MailApp 寄信給自己**：嚴格只寄信給 `Session.getActiveUser().getEmail()` 本人，並記錄剩餘每日配額。
4. **部署 Web App 的說明與檢查**：確認學生帳號是否可部署 `doGet` Web App 並在同網域開啟。
5. **HtmlService iframe 內 Blob URL Web Worker**：開啟 Web App 頁面後，自動於 iframe 內建立 `blob:` Web Worker，再透過 `google.script.run` 將結果回寫至試算表。

每個項目失敗時，試算表的第 7 欄「被擋時的降級方案」都會自動填入對應替代方案。

## 使用步驟

1. 用教師或測試學生帳號新建一份空白 Google 試算表。
2. 點選試算表上方選單 **擴充功能 → Apps Script**。
3. 在 Apps Script 編輯器中：
   - 打開「專案設定」勾選 **在編輯器中顯示「appsscript.json」資訊清單檔案**，以本目錄的 [appsscript.json](./appsscript.json) 覆蓋。
   - 將預設的 `程式碼.gs` 內容換成 [Preflight.js](./Preflight.js)。
   - 新增一個 HTML 檔案命名為 `WorkerCheck`，貼入 [WorkerCheck.html](./WorkerCheck.html) 內容。
   - （若使用 `clasp`，也可直接在本目錄設定好 `.clasp.json` 後執行 `clasp push`。）
4. **用真實學生帳號**重新整理試算表，點選上方選單 **IT 預檢選單 → 1. 執行完整預檢（項目 1–4）**（或直接在 Apps Script 編輯器執行 `runPreflightChecks`）。
5. 依照畫面引導完成 Google 授權，之後打開試算表中的 **`預檢結果`** 分頁查看項目 1–4 結果。
6. 在 Apps Script 編輯器右上角點選 **部署 → 新增部署作業**：
   - 類型選 **網頁應用程式**
   - 執行身分選 **存取網頁應用程式的使用者**
   - 誰可以存取選 **同網域內的所有使用者**
7. **用同一位學生帳號**開啟部署完成後的 Web App 網址，頁面會自動檢測項目 4（Web App）與項目 5（Blob URL Web Worker），並透過 `google.script.run` 自動把結果更新回試算表的 **`預檢結果`** 分頁。
