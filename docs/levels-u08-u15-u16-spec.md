# JS 上學期 U8、U15、U16 暨幽靈對戰規格表（凍結 v1）

狀態：**凍結**（2026-12-04）。Neon 提案 → Opus 提出 9 項條件有條件同意 → Neon 全數接受並定案，雙方一致。
依據：`docs/CONVENTIONS.md`、`docs/design-variants-toolbox.md`、`docs/levels-u05-u14-spec.md`。

---

## 1. 契約與引擎邊界

- **不動 `packages/contracts/` 與 `packages/engine/`**（v1 已有 `opponentCode`、`opponentActionPointsPerTurn`、`BattleSummary.opponentCodeHash`、`Submission(kind:'ai')`、`listGhosts`、`listClassAIs`、`submitBatchResults`）。
- 幽靈關卡清單不新增 `Level` 欄位，由前端在 `apps/workbench/src/ghost/ghost-levels.ts` 定義常數 `GHOST_LEVEL_IDS = ['js-s1-u08', 'js-s1-u15', 'js-s1-u16'] as const`。
- 新增 workbench 自動測試（`apps/workbench/src/ghost/ghost-levels.test.ts`）讀取關卡檔，保證 `GHOST_LEVEL_IDS` 內每一關的 `hard` 戰場都符合 **1v1 鏡像戰場規則**。

---

## 2. 共通內容規則（沿用 U5–U14 並追加條件）

- 檔名 `content/levels/js-s1-uNN.json`，講稿 `content/slides/js-s1-uNN.md`，`index.json` 依 unit 排序插入並設 `published: true`。
- **提示分層**：起始碼與 `hints.concept` 不得給解答程式行；語法示範一律換情境（如糧草、金幣）；完整填空格式只出現在第 18 分鐘的 `hints.fillIn` 與 `skeleton`。
- **學生端不得出現未教語意鍵**；`toolbox.new` 與 `review` 嚴格遵守跨關規則（`toolbox.test.ts`）。三關皆為綜合／實戰關，**`toolbox.new` 一律為 `[]`**，只用先前單元已教過的語意鍵（U8 嚴格只用 U1–U7）。
- `solution` 與 `sampleBug.code` 一律不含 `{{key}}`；變體常數一律由參數傳入，basic 測資用該版 `params`，hard 測資換不同值或邊界條件。
- 每關 ≥ 6 個變體（`v1..v6`），同版測資 `args` 不重複，各版 basic 預期互異，且 `variants.test.ts` 新增 `ANSWER_POSITION_LEVELS` 自動驗證（涵蓋 `js-s1-u12`、`js-s1-u14`、`js-s1-u15`、`js-s1-u16`）：各版（`v0..vN`）basic 的預期答案組合與「正解在輸入陣列中的索引組合」皆兩兩互異。
- `onTurn` 不得把變體常數用在影響勝負的邏輯。
- **1v1 鏡像戰場規則（適用於 U8、U15、U16 的 `hard` 戰場）**：
  1. 恰好 1 個玩家單位（`controlledByStudent: true`）對 1 個敵方單位（`team: 'enemy'`）。
  2. 雙方兵種前綴相同（如 `knight-01` vs `knight-02` 或 `archer-01` vs `archer-02`）、數值（`hp`、`atk`、`range`、`move`）完全相同。
  3. 雙方初始座標點對稱：`u2.x === board.width - 1 - u1.x` 且 `u2.y === board.height - 1 - u1.y`。
  4. 障礙物集合點對稱：每個 `(x, y)` 的對稱點 `(width - 1 - x, height - 1 - y)` 也在 `obstacles` 中。
  5. 保留通暢走廊，不卡死「先 x 後 y」直線尋路（若有例外須明寫並實跑 seed 1–5 驗證）。
  6. 內建 AI 可用 `{ builtin: 'chaser' }`（或對稱規則）搭配 `enemyActionPointsPerTurn: 2` 等數值，且**必須實跑 seed 1–5 全部通過 `engine.test.ts` 平衡測試**（normal：AP 1–4 全勝、AP 1 險勝 ≤ 40% 血、AP 3 比 AP 1 少 ≥ 2 回合且 ≥ 60% 血；hard：AP 1 全敗 0/5 勝、AP ≥ 2 至少 4/5 勝）。做不到就停下回報替代數字，不得自行放寬。
- `normal` 戰場不要求鏡像，照一般 PvE 平衡規則設計。

---

## 3. 三關詳細規格

### U8：`js-s1-u08`「虎牢演武」（期中幽靈對戰）
- **概念**：期中綜合演武（條件判斷＋回合試算＋先後手策略）
- **兵書**：`new: []`，`review` 僅限 U1–U7 已教條目（**嚴禁使用 `||`、`.length`、`null`、`Math.min`、`Math.max` 等 U9+ 語意鍵**）。
- **任務函式**：`duelForecast(me, enemy, firstStrike)`
  - 規則：
    - `myTurns = Math.ceil(enemy.hp / me.atk)`（我打倒對方要幾下）
    - `enemyTurns = Math.ceil(me.hp / enemy.atk)`（對方打倒我要幾下）
    - 若 `myTurns < enemyTurns` → 回傳 `myTurns`
    - `else if (myTurns === enemyTurns && firstStrike)` → 回傳 `myTurns`
    - 其他情況（打不贏）→ 回傳 `-1`
  - 備註：學生亦可用 `while` 模擬逐回合扣血，測資只驗輸入輸出。
  - **basic 測資（3 題）**：皆用 `firstStrike: true` 且 `myTurns !== enemyTurns`（涵蓋會贏回傳回合數、以及會輸回傳 `-1`），數字由各版 `params` 變化，各版預期互異。
  - **hard 測資（3 題）**：
    - `h1`：回合數相等且 `firstStrike` 為 `false` → `-1`（天真解漏掉 `&& firstStrike` 或把 `<=` 寫死會錯）
    - `h2`：回合數相等且 `firstStrike` 為 `true`（剛好整除）→ `myTurns`
    - `h3`：一擊就倒（`enemy.hp <= me.atk` 且 `me.hp <= enemy.atk`，`firstStrike: true`）→ `1`
  - **天真解（`NAIVE_ANSWERS`）**：把 `myTurns < enemyTurns` 與 `else if (myTurns === enemyTurns && firstStrike)` 簡寫成 `if (myTurns <= enemyTurns)`（未檢查 `firstStrike`）→ basic 全過、卡在 `h1`。
- **`onTurn`（預寫好，無變體常數）**：
  - 呼叫 `duelForecast(me, enemy, false)`（先試算後手能不能贏）並 `log` 結果。
  - 若在射程內就直接 `attack(enemy)`；否則若 `duelForecast(me, enemy, false) === -1` 且距離只差一步進敵方射程時可選擇先不動誘敵搶先手，否則 `moveTo(enemy.x, enemy.y)`（須實跑確保標準解在 normal/hard 都完全通過 `engine.test.ts` 平衡測試，且無執行錯誤）。
- **戰場**：
  - `normal`：PvE 1v1 或 1v2 演武場（依平衡測試調數值）。
  - `hard`：1v1 點對稱鏡像競技場（例：雙方皆為 `knight-01` vs `knight-02` 或同數值兵種，點對稱站位與障礙）。

### U15：`js-s1-u15`「赤壁會戰」（期末全班對戰）
- **概念**：期末總整合（多目標評分 AI＋全班循環對戰）
- **兵書**：`new: []`，`review` 僅限 U1–U14 已教條目（`*`、`-`、`+`、`<=`、`>`、`===`、`null`、`||`、`length`、`distance`、`id`、`hp`、`atk`、`range`、`alive` 等）。
- **任務函式**：`bestTarget(me, enemies, rule)`
  - 參數：`rule = { rangeBonus, finishBonus }`（加分常數由參數傳入，避免寫死 50）。
  - 規則：從 `enemies` 中走訪所有**存活**（`foe.alive`）敵人，計算評分：
    - 基礎分 = `100 - distance(me, foe) * 10`
    - 若在射程內（`distance(me, foe) <= me.range`），加上 `rule.rangeBonus`
    - 若能一擊必殺（`foe.hp <= me.atk`），加上 `rule.finishBonus`
    - 回傳分數最高的存活敵人 `id`（同分取陣列中較前者）；無存活敵人或空陣列回傳 `null`。
  - **變體設計**：
    - `params` 含 `rangeBonus`、`finishBonus` 與題目展示敵人參數；basic 測資用本版 `rule`，hard 測資換不同 `rule` 與陷阱。
    - 納入 `ANSWER_POSITION_LEVELS`：各版（`v0..v6`）basic 的正解 `id` 組合與陣列索引組合皆兩兩互異。
  - **hard 測資陷阱**：
    - 跳過已陣亡敵人（`alive: false`）
    - 剛好 `foe.hp === me.atk`（必須用 `<=`，不能用 `<`）且換不同的 `rule`（防寫死常數）
    - 同分取較前者、空陣列或全陣亡回傳 `null`、射程外不加 `rangeBonus`
  - **天真解（`NAIVE_ANSWERS`）**：寫死本版 `{{rangeBonus}}` 與 `{{finishBonus}}`（或漏跳過陣亡）→ basic 全過、卡在換 rule／陣亡的 hard 測資。
- **`onTurn`（預寫好，無變體常數）**：呼叫 `bestTarget(me, enemies, { rangeBonus: 50, finishBonus: 40 })`，若回傳 `null` 則 `return`，找到對應敵人物件後射程內 `attack`、否則 `moveTo`。
- **戰場**：
  - `normal`：**多敵人 PvE 戰場**（3–4 個不同血量與距離的敵人，讓評分系統有實戰意義，通過 `engine.test.ts` normal 平衡）。
  - `hard`：**1v1 點對稱鏡像競技場**（給幽靈對戰與老師全班批次結算使用，`bestTarget` 面對 1 名敵人同樣正常運作，且通過 `engine.test.ts` hard 平衡）。

### U16：`js-s1-u16`「八陣圖」（新地圖現場應變）
- **概念**：地形偵查與新地圖應變（座標篩選＋障礙物掃描）
- **兵書**：`new: []`，`review` 僅限 U1–U14 已教條目（`for`、`length`、`===`、`>`、`<`、`&&`、`||`、`null`、`x`、`y`、`log` 等）。
- **任務函式**：`firstWallX(me, obstacles)`
  - 規則：在障礙物陣列 `obstacles`（每個元素為 `{ x, y }`）中，找出**與 `me` 同一列**（`o.y === me.y`）且**在 `me` 右邊**（`o.x > me.x`）的障礙物裡，`x` 最小（最靠近 `me`）的那個，回傳它的 `x`（數字）；如果右邊同一列沒有任何障礙物，回傳 `null`。
  - 結構精簡（約 8–10 行），與 U12 找最小值模式一致，零基礎 27 分鐘內可現場理解與完成。
  - **變體設計**：
    - `params` 控管各版示範與 basic 的 `me.x`、`me.y` 與障礙物座標，各版 basic 預期互異。
    - 納入 `ANSWER_POSITION_LEVELS`：各版（`v0..v6`）basic 的預期 `x` 組合與命中元素在 `obstacles` 陣列的索引組合皆兩兩互異。
  - **hard 測資陷阱**：
    - 別列的障礙物 `x` 更小（抓忘了檢查 `o.y === me.y`）
    - 障礙物在左邊或同一格（抓忘了檢查 `o.x > me.x`）
    - 同列多個障礙物且較遠者排在前面（抓找到第一個就提早 return）
    - 空陣列或右邊無障礙物 → `null`
  - **天真解（`NAIVE_ANSWERS`）**：漏檢查 `o.y === me.y`（basic 測資可讓同一列恰好有最近障礙，hard 放別列更近障礙；或漏檢查 `o.x > me.x`，basic 障礙都在右邊、hard 放左邊障礙）→ basic 全過、卡在 hard。
- **`onTurn`（預寫好，無變體常數）**：
  - 比照 U13：呼叫 `log("右側第一道障壁 x", firstWallX(me, [{ x: 3, y: 2 }, { x: 5, y: 1 }]))`（固定示範資料，不靠它決定勝負）。
  - 內含預寫好的通用繞障邏輯：記錄移動前座標，若 `moveTo(enemy.x, enemy.y)` 後座標未變化（或被擋），改向 `y` 方向偏移一格繞開障礙，再繼續推進攻擊。
- **戰場**：
  - `normal`：有障礙物配置的地圖 A（留通暢走廊，通過 normal 平衡）。
  - `hard`：**新地圖 B（1v1 點對稱鏡像競技場）**，障礙物配置與 `normal` 不同（對稱八陣圖格局，留通暢走廊），通過 hard 平衡，並可供幽靈挑戰與老師現場揭曉。

---

## 4. 學生工作台與老師批次結算 UI／邏輯規格（`apps/workbench`）

1. **幽靈關卡清單**：
   - 新增 `apps/workbench/src/ghost/ghost-levels.ts`：`GHOST_LEVEL_IDS = ['js-s1-u08', 'js-s1-u15', 'js-s1-u16'] as const` 與 `isGhostLevel(levelId)`。
   - 僅在幽靈關卡的「② 對戰」分頁下方顯示「幽靈對戰／提交 AI」區塊，不干擾 U1–U7、U9–U14。
2. **純邏輯閘門模組**（`apps/workbench/src/ghost/ghost-gate.ts`，與 DOM 分離以利單元測試）：
   - **載入同學幽靈**：須同時滿足（a）處於班級模式（封存班級仍可查）、（b）本關 `basicPassed === basicTotal`。載入後自動排除自己的 `alias`（`cls.alias`）。
   - **提交 AI**：須同時滿足（a）處於**未封存**班級、（b）是幽靈關卡、（c）`basicPassed === basicTotal`、（d）**目前編輯器 `codeHash === 最近一次通過測資的 codeHash`**（防止先過測資再換成未測程式碼）。走既有的 `queue` 送出 `kind: 'ai'`。
   - **不提供任何查看幽靈程式碼的 UI**：`GhostEntry.code` 只保存在記憶體中傳給 `engine.runBattle`。
   - **已知殘餘風險**：瀏覽器 DevTools 網路面板仍可看到 `listGhosts` 回傳的 `code`（既有契約行為，高中課堂情境可接受，由 `pasteEvents` 與現場課堂管理搭配）。
3. **幽靈對戰執行規則**：
   - 固定使用 **`hard` 鏡像戰場**（不顯示難度切換給幽靈對戰），UI 明確標示「鏡像戰場・挑戰者先手」。
   - `opponentActionPointsPerTurn` = 挑戰者目前的 AP（同 AP 公平對決）。
   - `buildBattleSubmission(info, trace, { opponentCodeHash })`：打幽靈時把 `ghost.codeHash` 寫進 `BattleSummary.opponentCodeHash`；打 PvE 時不帶該欄。
   - `buildAiSubmission(info)`：組出 `kind: 'ai'` 提交。
   - 自由練習或已封存班級顯示清楚中文說明，不呼叫 `submit`（自由練習也不呼叫 `listGhosts`）。
4. **老師批次結算修正（`apps/workbench/src/teacher/batch.ts` 與 `teacher-page.ts`）**：
   - `batch.ts` 呼叫 `engine.runBattle` 時補傳 `opponentActionPointsPerTurn: actionPointsPerTurn`，確保雙方 AP 一致；補上 `batch.test.ts` 驗證。
   - `teacher-page.ts` 選到 `isGhostLevel(levelId)` 時，難度預設切為 `'hard'`（仍允許老師手動改選）。

---

## 5. 分工與合併規則

- **Sonnet（worktree A：`apps/workbench` ＋ U15）**：
  1. `apps/workbench/src/ghost/ghost-levels.ts`、`ghost-gate.ts` 及其單元測試（`ghost-levels.test.ts` 驗證鏡像戰場規則，在獨立分支中先驗證已載入的幽靈關卡並要求含 `js-s1-u15`，合併後由主控鎖定 3 關全驗）。
  2. `apps/workbench/src/submit/build.ts`（`buildAiSubmission`、`opponentCodeHash`）＋ `build.test.ts`。
  3. `apps/workbench/src/app.ts`（幽靈對戰／提交 AI 介面）＋ CSS 樣式（延續軍令沙盤風格，響應式可用）。
  4. `apps/workbench/src/teacher/batch.ts`（補 `opponentActionPointsPerTurn`）＋ `teacher-page.ts`（幽靈關預設 `hard`）＋ `batch.test.ts`。
  5. `content/levels/js-s1-u15.json`、`content/slides/js-s1-u15.md`；在 `content/levels/index.json` 與 `content/test/fixtures.ts` 僅以帶單位編號註解的獨立區塊追加 U15。
- **Hydrogen（worktree B：U8 ＋ U16 ＋ `ANSWER_POSITION_LEVELS`）**：
  1. `content/levels/js-s1-u08.json`、`content/slides/js-s1-u08.md`。
  2. `content/levels/js-s1-u16.json`、`content/slides/js-s1-u16.md`。
  3. `content/test/fixtures.ts` 新增 `ANSWER_POSITION_LEVELS`（先含 `js-s1-u12`、`js-s1-u14`、`js-s1-u16`，合併後主控補入 `js-s1-u15`）與 U8／U16 獨立追加區塊；`content/test/variants.test.ts` 新增 `ANSWER_POSITION_LEVELS` 自動驗證測試。
  4. `content/levels/index.json` 僅追加 U8（插於 U7 與 U9 間）與 U16（插於尾端）。
- **主控 Neon 整合收尾**：
  - 合併兩分支到整合分支，補齊 `ghost-levels.test.ts` 全 3 關強制斷言與 `ANSWER_POSITION_LEVELS` 加入 `js-s1-u15`。
  - 執行完整 `npm run typecheck`、`npm test`、`npm run build`，並重建 `gas/storage` 確認輸出「嵌入 16 關標準解」。
  - 經 **Opus 主驗 ＋ Neon 協驗** 雙方通過後合併回 `main`、push 與部署上線。
