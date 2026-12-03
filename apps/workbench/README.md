# `@pt/workbench`（WP2 學生工作台，v2）

Vite＋TypeScript 單頁應用，不用框架，部署在 **Vercel（靜態網站）**。任何 Google 帳號都能登入；後端是 GAS Web App 的 `doPost` RPC（WP3，`gas/storage`）。

學生端：Google 登入 → 首頁（我的班級／輸入加入代碼／自由練習）→ 編輯器、測資、對戰重播、中文錯誤轉譯、三層提示、出場單、排行榜。
老師端：開班與加入代碼、封存、每關開放標準解、批次結算、匯出成績。

## 視覺設計與響應式（三國軍帳）

概念：寫程式就是下軍令。程式編輯器是「軍令」（行號欄是竹簡的竹節、右緣編繩），重播時的目前這一行是朱筆「圈點」（行號旁朱砂圓點＋整行淡朱暈染），測資結果是「朱批」（通過 ○、沒過朱砂 ✗＋一句批註），行動點是頁首的 4 枚「虎符」（3 基本＋1 金色挑戰；跑完測資後另外半枚依序滑入合符，約 300ms），戰場是沙盤，單位是印璽棋子（騎、弓、盾、步、賊）。

| 位置 | 說明 |
|---|---|
| `src/styles/tokens.css` | 色票（`:root` 自訂屬性，canvas 也從這裡讀）、字型、字級（12／14／16／20／28／40）、按鈕與表單、焦點樣式 |
| `src/styles/tally.css`、`src/ui/tally-bar.ts`、`src/theme/tally.ts` | 虎符槽（SVG 佔位版；數量邏輯在 `theme/tally.ts`，和引擎的行動點公式一致） |
| `src/styles/workbench.css` | 工作台版面：≥1024px 左右並排；<1024px 頁首 → 編輯器（約 45vh，黏在上方）→ 分頁；<640px 顯示可關閉的手機提示（頁首收緊：頁首＋提示條＋橫幅在 390×844 約占螢幕高度 29%） |
| `src/styles/pages.css` | 登入、首頁（竹簡名冊）、隱私權政策、老師頁；窄螢幕表格改卡片或自己捲動 |
| `src/replay/board-canvas.ts`、`board-geometry.ts` | 沙盤繪圖；點擊座標用「點在畫面矩形上的比例」換算，棋盤被 CSS 縮小也正確 |
| `src/theme/units.ts` | 單位印字：依 id 前綴（knight-、archer-、guard-、soldier-、slime-／其他敵方）；顯示名稱讀關卡單位的 `name` |
| `src/pages/demo-trace.ts`、`login-hero.ts` | 登入頁主視覺：寫死的示範 trace，用同一個棋盤渲染器循環播放 |

- **字型**：標楷體（`DFKai-SB`、`BiauKai`、`Kaiti TC`…）只用在標題、關卡名、印章字、朱批；內文系統黑體；程式碼與數字用自行託管的 **JetBrains Mono**（OFL）Latin 子集 woff2（`public/fonts/`，400／700 各約 21 KB，附 `JetBrainsMono-OFL.txt`），`font-display: swap`，CSP 的 `font-src 'self'` 即可。
- **美術檔**：`public/art/` 放 Hydrogen 的圖（虎符 `tally-*.webp`＋`@2x`、`seal-grain`、`obstacle-*`、`bg-shanshui`、網站圖示）。程式啟動時探測，**圖存在就用圖，不存在就用 SVG／CSS**，缺圖不影響畫面。虎符每半 140×96、兩半合起來重疊 10px（各占槽 51.85%），圖內有留白，虎身主體只占高度約 58%，所以桌機槽是 81×29（1024–1279px 縮成 72×26、手機 60×21）；青銅圖加一圈淡宣紙色外緣才不會融進深色頁首；未合符時是淡色凹框＋提亮的灰階半枚剪影（對底槽 ≥3:1）＋另一半的虛線凹痕；`<img>` 附 `srcset`（`@2x`）。棋盤的山、城牆、印泥圖由 `preloadBoardArt()` 預載，載好時透過 `onBoardArtReady(cb)` 通知重播器與登入頁主視覺補畫一次。
- **SRPG 戰場（地形圖塊＋小人兵將＋動畫）**：規格見 `docs/srpg-art-spec.md`，美術放 `public/art/srpg/`（Hydrogen 的範圍）。
  - 渲染分層：`replay/srpg-art.ts`（檔名規則、前綴→兵種、陣營→配色、座標雜湊選圖塊、載入與缺圖登記）、`replay/srpg-terrain.ts`（障礙連通塊分組、水域遮罩與斜角內角，純函式）、`replay/board-anim.ts`（純函式的動畫時間軸：移動先 x 後 y、每格 180ms；攻擊前衝 1/4 格 300ms；受傷閃白＋浮字＋血條補間；倒下淡出下沉）、`replay/frame-loop.ts`（rAF 迴圈，沒事不排程、`dispose` 會取消）、`replay/board-canvas.ts`（繪圖：地形層快取成離屏畫布，每幀只貼一張圖）。
  - **兵將放大與上方緩衝**：兵將畫成 1.15 倍格高（`SPRITE_SCALE`）、腳底落在格子上緣往下 0.92 格（`FOOT_Y`），頭頂往上溢出格子；所以 canvas 比棋盤多出**上方 0.3 格高的緩衝**（`BOARD_HEADROOM`，`board-geometry.ts`），第 0 列的槍尖與浮字才不會被切掉。canvas 高度 ＝（列數＋0.3）×格寬；`pointToCell`、`fitCell`、座標刻度、hover／選取框、浮字位置都已換算（點在緩衝區回 null）。兵種徽記畫在格子**左下角**（不蓋頭盔），血條在它右邊。傷害浮字的基線有下限（`floaterLayout`），第 0 列的「暴擊」字整段都在 canvas 內。
  - **連續障礙與河道自動接邊**（規格第 6 節）：障礙格依上下左右相鄰分成連通塊，**同一塊用同一種地形**，種類由該塊座標最小那一格（先比 y 再比 x）的雜湊決定（單格障礙的結果與舊版完全相同，U1–U4 的選擇不變）。水域依四鄰算遮罩（上 1、右 2、下 4、左 8）選 `tile-water-<遮罩>.webp`，缺圖依序退回 `tile-water.webp`（孤立水塘）→ 程式繪製。16 張圖只看四個方向，所以 3×3 湖四格交會處會剩草地小島：某格的兩個相鄰方向與斜角那一格都是水時，在該角用水色（固定色碼 `#67A3BC`，取自 `tile-water-15` 水面中心）填一塊 0.4 格見方的方塊；只有真的用了遮罩圖才補。相連的水域之間不畫格線。
  - **地形快取**：地形（圖塊、格線、刻度）快取成離屏畫布，版本號分兩種：地形圖塊（`tile-*`）載好才讓 `terrainVersion` +1、地形才重畫；單位精靈（`unit-*`）載好只讓 `unitVersion` +1，不重畫地形。
  - **缺圖退回是逐張判斷的**：某格圖塊沒有 → 那一格用程式畫的沙盤底與山／城牆符號；某單位精靈沒有 → 那個單位用印璽棋子（attack 圖缺會先用同兵種的 idle 圖）。伺服器對不存在的檔回 `index.html` 時解碼失敗，同樣算缺圖。高 DPR（≥1.5）螢幕另外載 `@2x`，沒有 `@2x` 就用 1x。
  - 動畫只在「播放」「下一步」「下一個行動」時播；拖時間軸、上一步、上一個行動、回到開頭、跳到最後都直接跳到目標狀態。`prefers-reduced-motion` 時全部不補間（自動播放仍會一步一步前進，每步 350ms）。自動播放每步停留：沒有動畫的步驟 350ms，有動畫的步驟「動畫長度＋250ms」。
  - **實測用的測試圖**：`test-fixtures/generate-srpg.py` 產生規格相符的佔位圖塊與精靈（色塊＋輪廓，不是正式美術，不放進 `public/`）。`dev`／`vite preview` 會把 `test-fixtures/` 以 `/__fixtures__/` 提供（`build/serve-test-fixtures.ts`，只掛在 serve、不進 build），網址加 `?srpgArt=/__fixtures__/srpg/` 就改用這些圖（只接受同源的絕對路徑）。**`?srpgArt=` 只在開發環境（`import.meta.env.DEV`，即 `npm run dev`）生效；正式打包一律忽略，bundle 裡連這個參數名稱都沒有**（`vite preview` 跑的是正式打包，所以 preview 下這個參數也無效；`dist-leak.test.ts` 鎖住）。不加參數就是正式資料夾 `/art/srpg/`，那裡沒圖就是退回模式。
  - **開發用測試盤面**：`npm run dev` 後開 `/terrain-sandbox.html`（`?cell=48` 可改格寬），用自訂的 `BoardSpec` 畫河道（橫河、直河、L、T、十字、3×3 湖）、第 0 列暴擊、五種兵種總覽。這頁與 `src/dev/terrain-sandbox.ts` 不會進正式打包，也不讀 `content/`。
- **內部說明文件不上線**：美術素材說明（`README.md`）與總覽驗收圖放在 `art-preview/`，不在 `public/`（`public/` 的東西會原封不動進 `dist/`）；建置測試（`dist-leak.test.ts`）鎖住「dist 沒有 `.md`、`public/` 沒有 `.md` 與 `_preview.*`」。
- **網站清單**：`public/manifest.webmanifest`（名稱「戰棋程式課」、圖示 192／512、`theme_color` `#1E1B18`、`background_color` `#EDEBE5`），`index.html` 有連結。CSP 沒有 `manifest-src`，會落回 `default-src 'self'`，同源即可，`vercel.json` 不用改。
- **減少動態**：`prefers-reduced-motion` 時虎符直接顯示合好的樣子，登入頁主視覺只顯示一張靜態畫面、不循環。
- **手機提示**：<640px 的工作台頂端提示，關閉狀態存在依帳號分開的本機儲存（key `pt.mobileTip.dismissed.v1`）。

## 環境變數（Vercel 專案設定，或本機 `.env.local`）

| 變數 | 說明 |
|---|---|
| `VITE_GAS_API_URL` | GAS Web App 的 `/exec` 網址（必須 `https://`）。**有設定** → 用 `RpcStorage` 連後端、Google 登入；**沒設定** → 用本機 `MockStorage`＋假登入 |
| `VITE_GOOGLE_CLIENT_ID` | Google Identity Services 的 OAuth Client ID（Web application）。需和 GAS Script Property `GOOGLE_CLIENT_ID` 相同。設了 `VITE_GAS_API_URL` 卻沒設這個，網站會顯示設定錯誤 |
| `VITE_CONTACT_EMAIL` | 隱私權政策頁「刪除申請」的聯絡信箱。不要寫死在程式碼；沒設定時政策頁會寫「請洽任課老師轉交站長」 |

這三個都是**建置時**注入（`import.meta.env`），改了要重新部署。它們不是機密（會出現在前端 bundle 裡）；真正的機密（`SESSION_SECRET`）只存在 GAS 指令碼屬性。程式碼與 commit 裡不放任何真實帳號、email、Client ID。

## 指令

| 指令 | 說明 |
|---|---|
| `npm run dev -w @pt/workbench` | 本機開發（<http://localhost:5173>）：真引擎＋`MockStorage`＋假登入，列出全部關卡 |
| `npm run build -w @pt/workbench` | 打包到 `apps/workbench/dist/`（`index.html`＋`assets/`） |
| `npm run typecheck`／`npm test`（repo 根目錄） | 型別檢查與單元測試（含「建置後的 dist 不含標準解」） |

### 本機開發：MockStorage＋假登入

不設任何環境變數直接 `npm run dev`：

1. 登入畫面是「假帳號」表單，有「學生甲／學生乙／老師」快速按鈕（假 email 一律是 `example.test`，不連任何外部服務）。
2. 用「老師」登入 → 首頁「老師管理頁」→ 開新班，拿到 6 碼加入代碼。
3. 登出，用「學生甲」登入 → 輸入代碼加入 → 進入班級玩關卡。
4. 假資料庫放在 `sessionStorage`（`pt.mock.db.v1`），重新整理不會掉、關掉分頁就沒了；Mock 完整支援多班、加入代碼（連錯 5 次鎖 10 分鐘 → `RATE_LIMITED`）、封存、標準解開放（標準解只在 dev 由 `storage/mock-solutions.ts` 注入，正式打包不含）。
5. 想測登入過期：在 console 執行 `__pt.storage.expireSessions()`，下一次呼叫會得到 `AUTH_EXPIRED`，畫面蓋上重新登入面板，提交佇列暫停；重新登入同一個帳號後自動續送。

開發用網址參數：`?srpgArt=/__fixtures__/srpg/`（只有 dev 生效，改用測試用的 SRPG 圖）、`?all=1`（列出全部關卡；dev 預設就是）、`?level=js-s1-u04`、`?engine=fake`（FakeEngine 除錯）、`?busy=N`（Mock 前 N 次 `submit` 回 `BUSY`）、`?speed=`／`?t=`（提示解鎖時間加速）、`?fresh=1`（清掉這個帳號這一關的本機存檔）、`?view=privacy`（隱私權政策）、`?view=teacher`（老師登入後直接進老師頁）。

**正式模式只列 `published=true` 的關卡**（`content/levels/index.json`）；目前都是 `false`，試教前網址加 `?all=1`。

## Vercel 設定

repo 根目錄的 `vercel.json` 已設定好：

- `buildCommand`：`npm run build -w @pt/workbench`；`outputDirectory`：`apps/workbench/dist`；Framework Preset 選 **Other**（`vercel.json` 內 `framework: null`）。
- 在 Vercel 專案 → Settings → Environment Variables 設定上面三個 `VITE_*`，Production 與 Preview 都要。
- **Google Cloud Console** 的 OAuth Client（Web application）→「已授權的 JavaScript 來源」加入你的網址（`https://<你的專案>.vercel.app` 與自訂網域）。GIS 按鈕用彈出視窗模式，不需要設定「已授權的重新導向 URI」。
- 安全標頭（`vercel.json` 的 `headers`）：
  - CSP：`script-src 'self' 'unsafe-eval' https://accounts.google.com/gsi/client`（**不開 `unsafe-inline`**）；`connect-src https://script.google.com https://script.googleusercontent.com https://accounts.google.com`；`worker-src blob:`；`frame-src https://accounts.google.com`；`style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style`；`default-src 'self'`、`object-src 'none'`、`base-uri 'none'`、`frame-ancestors 'none'`。
  - `Cross-Origin-Opener-Policy: same-origin-allow-popups`（GIS 彈出視窗需要）、`X-Content-Type-Options: nosniff`、`X-Frame-Options: DENY`、`Referrer-Policy`、`Permissions-Policy`（不擋 `identity-credentials-get`，FedCM 才能用）。
  - **為什麼有 `'unsafe-eval'`**：引擎（`packages/engine`）用 `new Function` 執行學生程式；Blob Worker 會繼承建立它的頁面的 CSP，沒有 `'unsafe-eval'` 時測資全部 AP 0（已在瀏覽器實測：有→AP 4、沒有→AP 0）。學生程式只在 Worker 裡跑，`connect-src` 只允許 Google 三個網域，Worker 無法對其他地方送資料。
- 沒有 SPA 改寫規則：只有一個 `index.html`，隱私權政策用 `/?view=privacy`。

### 為什麼改成多檔打包（不再是單一 HTML）

原本為了 GAS HtmlService 用 `vite-plugin-singlefile` 把全部 JS 塞進一個 `<script>`；現在部署在 Vercel，CSP 不允許 inline script，單檔就得開 `'unsafe-inline'`，等於放棄 XSS 防線。所以改回一般打包：`dist/index.html`（0.4 KB）＋`assets/index-*.js`（約 930 KB，gzip 約 302 KB，含引擎、Worker 原始碼與 4 關公開內容）＋`assets/index-*.css`（約 32 KB）。產物只引用自己網站的檔案，**不載入 Google 以外的任何外部資源**；GIS 腳本不在 HTML 裡，是登入畫面執行時才動態載入（隱私權政策頁完全不連 Google）。沒有任何追蹤器、字型、圖片外連。

## 登入與 Session

- `src/auth/gis.ts`：載入 `https://accounts.google.com/gsi/client`，只用「Sign in with Google」**按鈕**（點了才跳出選帳號視窗），不呼叫 One Tap／`prompt()`，`auto_select:false`，登出時 `disableAutoSelect()`。
- 取得的 ID token 交給 `signIn`（`RpcStorage.signIn`），換回 `sessionToken`，存 **sessionStorage**（`pt.session.v1`，關掉分頁就失效），ID token 不保存。
- 頁首顯示 `displayName`（不顯示 email）與「登出」：呼叫 `signOut`（後端撤銷 Session；最多等 5 秒，網路不好也照樣登出）、清掉 Session 與**這個帳號**的本機暫存。還有成績沒送出時，登出前會先問。
- `AUTH_EXPIRED`／`AUTH_REQUIRED`：任何呼叫收到就蓋上「登入已過期」面板；提交佇列**暫停且不消耗重試次數**；編輯中的程式與未送出的成績保留；重新登入**同一個帳號**後佇列自動續送（換成別的帳號則視為換人，回首頁）。

## 本機資料依帳號分開

所有 localStorage key 都是 `pt.u.<sha256(email) 前 16 碼>.<原 key>`（`src/util/account-kv.ts`），不存明文 email；程式存檔、關卡開始時間、提交佇列、最後選的關卡、老師頁設定都在其中。登出時整個前綴清掉。學校電腦有還原卡，但還原前同一台電腦上的帳號也不會互看。

## 班級與自由練習

- 首頁（`src/pages/home-page.ts`）：我的班級（封存的標「已結束」，只能練習、不能提交）、輸入加入代碼（`JoinClassResult` 的 `NOT_FOUND`／`ARCHIVED`／`FULL`／`ALREADY_MEMBER` 與 `RATE_LIMITED`「請等 N 分鐘」都有中文提示，見 `src/ui/join-messages.ts`）、自由練習。選好班級才進入關卡。
- **自由練習**（`src/play-context.ts`）：沒有 `classId`，不呼叫 `submit`、排行榜、幽靈等需要 `classId` 的 API；畫面頂端固定標示「自由練習（不記錄）」，提交佇列顯示「不記錄」，出場單送出時只提示不記錄。封存的班同樣不提交（後端也會回 `FORBIDDEN`）。
- **缺課補看標準解**：「③ 提示」分頁下方「缺課了嗎？第 N 關的標準解」→ 呼叫 `getSolution(classId, 上一關)`；老師未開放顯示「老師尚未開放這關的標準解」；已開放可複製或載入編輯器。自由練習看不到。

## 老師頁（`src/teacher/teacher-page.ts`）

入口：首頁的「老師管理頁」（`whoami().role === 'teacher'`）或 `?view=teacher`。不是老師看到「只有老師可以使用」，不會呼叫任何老師 API。**老師頁不顯示任何學生 email**，只有匿名代號與人數。

1. **我的班級**：開新班（顯示 6 碼加入代碼，可複製）、重設代碼（舊代碼立刻失效）、封存／解除封存。
2. 選一個班後，以下都以這個班為範圍：
   - **標準解開放**：每關一個開關（`setSolutionReleased`／`listReleasedSolutions`），「查看標準解」直接呼叫 `getSolution`。
   - **批次結算**：載入本班 AI（`listClassAIs`）→ 在瀏覽器兩兩對戰 → `submitBatchResults` 回寫（每 300 列一批、`BUSY`／連線失敗退避重試、登入過期時提示重新登入後「重新送出結果」，去重鍵讓重送安全）。配對與 seed 規則同 v1（有序配對、`seed = FNV-1a(baseSeed, levelId, playerAlias, opponentAlias)`，可重現）。
   - **匯出成績 CSV**（`exportGradesCsv`）：下載 `grades-<班名>.csv`（UTF-8 BOM）；頁面不顯示內容（含 email），下載被擋時用「複製 CSV 內容」。
   - **排行榜**。

## 標準解剝除（打包的責任）

- `build/strip-levels.ts`（vite 外掛）：`content/levels/js-*.json` 進入 bundle 前刪掉 `solution` 與 `teacherNotes`（帶 `?raw` 的匯入不處理，那是只給 dev 的 Mock 用）；`generateBundle` 再把產物對照原始標準解掃一遍，**有任何一行洩漏就讓建置失敗**。
- `src/level-source.ts` 的 `toPublicLevel` 在執行時再剝一次（vitest 沒套外掛也不會漏）；前端型別只有 `PublicLevel`。
- `src/dist-leak.test.ts`：真的跑一次 production 打包，掃描 `dist/index.html` 與所有產物檔，確認不含任何一關 solution 的程式行（長度 ≥ 15 的非空行）、整份標準解與老師講義。比對時略過「公開欄位（起始程式、骨架…）本來就有的行」，否則 `function onTurn() {` 之類的行會誤判；標準解每一行都和公開欄位重複的關卡（U1）靠整段比對。偵測邏輯在 `src/solution-leak.ts`，測試內有正向對照組確認掃描不是空轉。
- Mock 的標準解（`storage/mock-solutions.ts`）只在 `import.meta.env.DEV` 時動態載入，正式打包不含。

## 儲存層與 RPC（`src/storage/`）

- `rpc-storage.ts`（`RpcStorage`）：`fetch` POST，`Content-Type: text/plain;charset=utf-8`、`credentials:'omit'`、`redirect:'follow'`，body 是 `RpcRequest`（帶 `session`、`clientVersion`）；解析 `RpcResponse`，失敗丟 `RpcError`（`code`、`retryAfterMs`）。連不上／逾時／回應格式不對分別是 `NETWORK`／`TIMEOUT`／`BAD_RESPONSE`（可重試）。學生端逾時 60 秒、老師端 180 秒。
- `mock-storage.ts`：同一個 `StorageApi` 的記憶體實作，行為照 `storage.ts` 的行為規則，錯誤同樣丟 `RpcError`。
- `auth-watch.ts`：包住儲存層，遇到 `AUTH_*` 通知畫面。
- 提交佇列（`src/submit/queue.ts`）：先寫帳號專屬的 localStorage 再送；`BUSY`／`INTERNAL`／連線錯誤以 `retryAfterMs × 2^(n-1) × (1+0～0.5 抖動)` 退避、最多重試 6 次；`AUTH_*` 暫停、不扣次數、`resume()` 續送；`RATE_LIMITED`、`FORBIDDEN`（班級已封存）、`INVALID` 等重試沒用，直接標失敗並附說明。

## 引擎、重播、錯誤轉譯、出場單

與 v1 相同（`src/engine/workbench-engine.ts` 包 `@pt/engine`：Blob Worker，壞掉自動退回 inline 並提示；頁尾小字顯示「引擎模式：worker｜inline｜fake」）。關卡只拿 `PublicLevel`（引擎輸入也是）。特殊值顯示、錯誤轉譯（`src/errors/translate.ts`）、truncated／timeout 提示、出場單 `lineVerified`、診斷範例（`sampleBug`）的行為見各檔註解與測試。

## 已知限制與風險

- **共用電腦＋Google 帳號**：Google 自己的登入 cookie 留在瀏覽器；登出本網站不會登出 Google。學生用完要關閉分頁／登出 Google，或使用無痕視窗；IT 可在還原卡環境讓瀏覽器每次還原。
- **FedCM**：Chrome 正逐步改用 FedCM 處理 GIS；本站只用按鈕（彈出視窗）流程，且 `Permissions-Policy` 沒有擋 `identity-credentials-get`。學校若用管制式 Chrome 政策擋第三方登入或彈出視窗，按鈕會無法使用（畫面會顯示載入失敗與「重新載入」）。
- **CSP**：需要 `'unsafe-eval'`（見上）；`style-src 'unsafe-inline'` 是 CodeMirror 在執行時插入 `<style>` 所需。學校網路若擋 `accounts.google.com` 或 `script.google.com`，登入與提交都會失敗。
- 本機沒有 jsdom，畫面層（`app.ts`、`shell.ts`、各頁）沒有自動化測試，靠手動驗收；邏輯（RPC、佇列、帳號分開、加入班級提示、提交閘門、洩漏掃描）都有單元測試。
- 打包時 Vite 會印出 vite.config 載入時「import 沒有副檔名」的警告（`configLoader: 'native'` 的提示），無害。
