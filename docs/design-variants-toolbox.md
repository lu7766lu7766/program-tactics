# 設計定案：每人不同數字（題目變體）＋兵書（工具箱）＋提示補強

狀態：**定案 v2**（2026-12-03）。Opus 草案 → Neon 有條件同意 → Opus 全數接受 Neon 條件，雙方一致。

## 0. 使用者決定（不得推翻）

- 「第 4 關你並沒有告訴我有 distance 方法可用，怎麼用，同學幾乎零基礎；第三關同學也不會知道 Math.ceil 可以無條件進位。檢查所有關卡還有沒有類似提示不足的問題並修正，然後可以完成後面關卡了。」
- 防照抄選 **B：每個人看到的數字不一樣**。
- 「可以完成後面關卡了」→ 不等試教，直接量產 U5 以後。

## 1. U1–U4 缺口盤點（學生端看得到的只有：起始碼註解、三層提示、測資標籤、兵書）

| 關卡 | 缺口 |
|---|---|
| 共通 | 測資面板在按「執行測資」前不顯示任何題目 label → 一進關卡就要列出自己版本的題目清單（未執行狀態） |
| U1 | 起始碼說按「執行」，按鈕實際叫「執行測資」；h1 要求數字 4 不是文字 "4"，沒教引號會把數字變文字；onTurn 的 `const`、`=`、`enemy.x/y`、`//` 註解、getEnemies()[0]、moveTo、attack、log 沒說明；沒說 onTurn 是每回合自動執行、不要刪 |
| U2 | 第 18 分鐘前沒看過 `hp = hp + 數字` 範例（等號左右都有 hp 對零基礎很陌生）；`.` 讀屬性、`+` 沒說明；函式參數 `(unit)` 是測資傳進來的、不用自己宣告，沒說；onTurn 的 `getSelf()`、`me.hp`、物件字面值 `{ hp: …, medicine: 3 }` 沒說明 |
| U3 | 挑戰題要 `Math.ceil`，學生端完全沒出現，連「除不盡要進位」的規則都沒寫；`Math.ceil` 括號規則（`Math.ceil(10 / 4)`，不是 `Math.ceil(hp, atk)`）；首次出現 `const`（與 `let` 差別）、雙參數 `(me, enemy)`、`enemy.name`；講稿第 22／38 行自相矛盾 |
| U4 | `distance(a, b)` 要傳整個單位（`distance(me, enemy)`，不是座標數字）、距離＝橫向差＋直向差（斜對角算 2）；`if` 寫法只在 pseudo/fillIn；`true/false` 不加引號；挑戰題的 `enemy.alive`、`!`、`===`、`&&` 沒出現；沒說「return 會立刻結束函式，所以先檢查陣亡」 |

## 2. 兵書（toolbox）

### 2.1 全域字典 `content/toolbox.json`

```ts
export interface ToolboxEntry {
  id: string;            // 例如 "fn-distance"、"syntax-if"、"op-lte"、"prop-alive"
  name: string;          // 給學生看的標題，例如 "distance(a, b)"、"Math.ceil(數字)"
  kind: 'function' | 'property' | 'syntax' | 'operator' | 'value';
  desc: string;          // 一兩句白話，零基礎看得懂
  example: string;       // < 80 字元；不得含任何一關 solution 的關鍵行；不得含 {{key}}
  result?: string;       // 例如 "→ 3"
  covers: string[];      // 覆蓋測試用的語意鍵（見 2.3）
}
export interface Toolbox { schemaVersion: 1; entries: ToolboxEntry[] }
```

- 階段一就把 JS 上學期 U1–U14 會用到的條目一次建好（核心語法、運算子、StudentApi、UnitState 屬性、Math.ceil/floor/abs/max/min、陣列 length/索引/push、物件字面值等）。
- **兵書禁止 `{{key}}` 佔位符**。

### 2.2 關卡引用

```ts
// Level 新增（必填）：
toolbox: { new: string[]; review: string[] };   // new = 本關新教；review = 本關會用、以前教過
```

- 前端兵書：右側**獨立常駐分頁**（放在「① 測資」旁，不編號、不計入提示），上方展開「本關工具」（new 標「新」＋review），下方摺疊「全部已學」（同課程同學期、unit < 本關的所有 new 去重累加，不受 published 篩選影響）。example 不提供一鍵複製。手機版可用。

### 2.3 覆蓋測試（用 acorn AST，不比對顯示文字）

- 解析每關 `solution`（任務函式＋onTurn）與 starterCode，抽出語意鍵：
  - 語法 `syntax:return|let|const|if|else|else-if|for|for-of|while|function|array-index|object-literal|template?`
  - 運算子 `op:+|-|*|/|%|=|+=|<|<=|>|>=|===|!==|!|&&|\|\||++`
  - 呼叫 `fn:distance|getEnemies|Math.ceil|…`（自動排除區域變數、參數、本關 functionName、onTurn、同檔宣告的輔助函式）
  - 屬性 `prop:hp|atk|range|alive|medicine|length|x|y|name|…`
  - 字面值 `value:boolean|string|number`
- 單關測試：本關抽出的鍵 ⊆ 本關 `new ∪ review` 條目的 covers 聯集。
- 跨關測試：每個 review id 必須在更早單元的 new 出現過；同一 id 不得在兩關的 new 重複；所有 id 都存在於 toolbox.json。
- 另：toolbox 每條 example < 80 字元、不含任何關卡 solution 的關鍵行。

## 3. 題目變體（每人不同數字）

### 3.1 契約

```ts
export interface TaskVariant {
  id: string;                               // "v1"…；"v0" 保留給 task.tests（老師示範版）
  params: Record<string, number | string>;  // 字串值不得含換行
  tests: TestCase[];                        // 與 task.tests 相同 id 集合、相同 tier 分布
}
// LevelTask 新增：
variants: TaskVariant[];   // 至少 6 個（v1..vN）
// Level 新增：
params: Record<string, number | string>;   // v0（老師示範版）的佔位符值
```

- 佔位符 `{{key}}` 可出現在：starterCode、hints.*、TestCase.label、skeleton.code；**sampleBug.code 不得含佔位符**（跨變體固定，老師抽查零歧義）。`solution` 只有「常數型關卡」（例如 U1）可含佔位符，U2 起的 solution 不得含。
- 替換後驗證 skeleton.blankLine 所在行仍是空格行。
- 內容規則：onTurn 不得把變體常數用在影響勝負的邏輯（只能給 log），確保幽靈／PvP 公平。戰場（battles）不變體。

### 3.2 選版本

- 學生：`index = parseInt(sha256Hex(levelId + ':' + accountHash(email)).slice(0, 8), 16) % variants.length` → `variants[index]`（沿用 apps/workbench/src/util/sha256.ts 與 account-kv.ts）。
- 老師（`role === 'teacher'`）：預設 v0；工作台（測資面板或頁首）有老師專用版本下拉選單 v0、v1…vN；dev 可用 `?variant=v3`（學生端忽略）。
- 規則一律看 role，正式、自由練習、本機 Mock 都一樣。**不做重新抽版本。**
- 學生測資面板角落小字標示「題組 v3」。

### 3.3 引擎與提交

- `RunTestsInput` 加選填 `variantId?: string`（預設 'v0'）；packages/engine/src/task.ts（含 timeout 報告）依它選 tests，寫入 `TestReport.variantId`；fake-engine 同步。改完必須 `npm run build:worker -w @pt/engine`。
- `TestReport.variantId?: string`（選填，向後相容離線佇列）；GAS validateTestReport：有值才驗證（字串、長度 ≤ 32）。
- 成績 CSV：`variantId` 欄加在 GRADE_CSV_COLUMNS **尾端**；沒有測資報告 → 空字串；有報告但缺欄位 → 'v0'。contracts、gas/storage/src/csv.ts、mock-storage 同步。
- 本機草稿 key 帶入 variantId（或存 variantId，未修改過的草稿自動換成新版本 starterCode），避免舊數字殘留與老師切版互蓋。
- demo-data.ts 改用替換過 v0 的 starterCode。
- 契約範例 packages/contracts/examples/js-s1-u04.json 同步。
- toPublicLevel／strip-levels 黑名單維持；TaskVariant 不得有任何答案欄位。

### 3.4 expected 維護

- JSON 明寫 expected；content 測試用 solution（常數型關卡先替換 params）跑 v0 與每個 vN 驗證一致。
- 可另附手動執行的輔助腳本 `content/scripts/check-variants.mjs`（列出不一致，不自動改檔），不進 build。
- 骨架：填正解在每個版本都通過全部 basic；sampleBug：每個版本至少一題 basic 不過；starterCode：每個版本 AP = 0；天真解（fixtures）可依 params 替換。
- 變體設計：所有 vN 的關鍵數字與 v0 不同；整數、以 ≤ 2 位數為主；每個版本都要有挑戰題的陷阱類型。

## 4. 其他前置（階段一）

- level-source.ts 的 `MAX_UNIT = 4` 與寫死 4 關的測試（level-source.test、dist-leak.test、solution-leak.test、e2e-smoke.test）改成依 index.json 與 published 篩選，不寫死數量。
- winCondition 規則（structure.test 鎖 eliminate）在階段二規格表決定是否放寬。
- translate.ts 的已知識別字加入 `Math`（`math.ceil` → 提示「是不是想寫 Math？」）。
- GAS：新增或修改關卡 solution 後要重新 build＋推送＋更新部署（Opus 負責）。

## 5. 階段與分工

- **1a**（Sonnet，worktree）：契約、engine、workbench（兵書分頁、題目清單預覽、變體選擇／替換／老師下拉、草稿 key、variantId、CSV）、GAS 欄位、MAX_UNIT 鬆綁、覆蓋測試框架、toolbox.json（U1–U14 條目）。U1–U4 先填最小可過測試的 toolbox 引用與 1 個變體，供管線測試。→ Opus＋Neon 驗收。
- **1b**（Sonnet，接續）：U1–U4 內容全面修正（第 1 節缺口）、各 ≥ 6 變體、U1 敘事改成不與戰場 atk 衝突、講稿同步。→ Opus＋Neon 驗收。
- **2**（1b 通過後並行）：Opus 先凍結 U5–U14 規格表（Neon 同意）。Sonnet：U9、U10、U11、U13、U14；Hydrogen：U5、U6、U7、U12。各自只新增自己的關卡檔與講稿；index.json、fixtures.ts 由 Opus 合併。每關 Opus＋Neon 驗收。
- 不在本輪：U8、U15、U16、GAS 課 U5 以後、JS 下學期。
