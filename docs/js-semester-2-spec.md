# JS 下學期＋引擎 `schemaVersion 2` 凍結規格書（Phase C）

- **狀態**：**已凍結（Opus＋Neon 雙邊共識定案，2026-12-05）**
- **依據**：`docs/CONVENTIONS.md`、`docs/design-variants-toolbox.md`、`docs/levels-u08-u15-u16-spec.md`、`packages/contracts/src/student-api.ts:97`。
- **核心原則**：完全向後相容 v1；上學期既有 16 關（`js-s1-u01`～`js-s1-u16`，`schemaVersion: 1`）的行為、亂數序列與 Trace 產出必須**位元組級完全不變**（由 Trace 金樣本雜湊快照回歸測試保證）。

---

## 1. 契約升級規格（`packages/contracts` → `schemaVersion 2`）

### 1.1 版本常數與型別（R1、R2、R3）
- **`packages/contracts/src/level.ts`**：
  - 新增 `export const LEVEL_SCHEMA_VERSIONS = [1, 2] as const;`
  - 新增 `export type LevelSchemaVersion = (typeof LEVEL_SCHEMA_VERSIONS)[number];`（即 `1 | 2`）
  - 升級 `export const LEVEL_SCHEMA_VERSION = 2;`
  - `Level.schemaVersion: LevelSchemaVersion`（既有 `js-s1-u01..u16` 與 `examples/js-s1-u04.json` 維持 `1` 零改動；下學期 `js-s2-u01..u08` 一律寫 `2`）。
  - **`LevelIndex.schemaVersion` 維持 `1`**（索引格式未變不升版，與 `Level.schemaVersion` 脫鉤）。
- **`packages/contracts/src/trace.ts`**：
  - 新增 `export const TRACE_SCHEMA_VERSIONS = [1, 2] as const;`
  - 新增 `export type TraceSchemaVersion = (typeof TRACE_SCHEMA_VERSIONS)[number];`（即 `1 | 2`）
  - 升級 `export const TRACE_SCHEMA_VERSION = 2;`（代表最新版）
  - `Trace.schemaVersion: TraceSchemaVersion`：**引擎直接沿用關卡的 `level.schemaVersion`**（v1 關卡輸出 `1` 且絕不出現 `event` 步驟；v2 關卡輸出 `2`）。
  - 新增 `TraceStep` 分支：
    ```ts
    | {
        seq: number;
        turn: number;
        kind: 'event';
        event: LifecycleHookName;
        unitId: string;
        detail: string;
      }
    ```
    - 不帶 `line` 欄位；與 `action` 同級，不受 `truncated` 影響。
    - 僅記錄學生單位實際定義且被觸發的生命週期事件；敵方單位不寫 `event`（也不寫 `exec`），避免洩漏對手程式結構。

### 1.2 學生 API 與生命週期回呼（`packages/contracts/src/student-api.ts`）
- 新增型別與常數：
  ```ts
  export type LifecycleHookName = 'onBattleStart' | 'onDamaged' | 'onEnemyDefeated';
  export const STUDENT_LIFECYCLE_HOOKS = ['onBattleStart', 'onDamaged', 'onEnemyDefeated'] as const;

  export interface DamagedEvent {
    attacker: UnitView;
    damage: number;
    crit: boolean;
    hpAfter: number;
  }
  ```
- `StudentApi`（battle 模式）新增查詢函式：
  - `getBoard(): BoardSpec`：回傳深拷貝 `{ width, height, obstacles: obstacles.map(o => ({ ...o })) }`（不分學期注入 battle 環境；學生若自訂 `const getBoard` 僅遮蔽參數不衝突；task 模式不注入，`TASK_MODE_GLOBALS` 維持 `['distance', 'log']`）。
  - 課程說明措辭：「不同關卡或變體的地圖障礙不同，執行時才透過 `getBoard()` 讀取」（引擎戰鬥中障礙物不變）。
- `ActionFailReason` 維持既有枚舉不新增；生命週期回呼內嘗試行動一律回傳 `{ ok: false, reason: 'NO_AP', apSpent: 0, message: '生命週期回呼裡不能行動，請在 onTurn() 行動' }`。

---

## 2. 引擎實作規格（`packages/engine`）

### 2.1 v1 / v2 嚴格隔離（R1、R2）
- 僅當 `level.schemaVersion >= 2` 時，引擎才啟用生命週期回呼擷取、開戰前實例化敵方 slot、以及事件觸發。
- 當 `level.schemaVersion === 1` 時，完整維持原 v1 流程（包含敵方程式延遲至首次輪到該單位時才實例化，確保 `seededMath` 亂數序列完全不偏移）。

### 2.2 編譯器擴充（R6：`compile.ts`）
- `CompileOptions` 新增選填欄位 `extraEntries?: readonly string[]`。
- 未提供 `extraEntries` 時回傳值與原版完全一致（`task.ts` 零改動）。
- 提供 `extraEntries` 時，工廠函式回傳：
  ```ts
  {
    entry: typeof entryName === 'function' ? entryName : undefined,
    hooks: {
      onBattleStart: typeof onBattleStart === 'function' ? onBattleStart : undefined,
      onDamaged: typeof onDamaged === 'function' ? onDamaged : undefined,
      onEnemyDefeated: typeof onEnemyDefeated === 'function' ? onEnemyDefeated : undefined,
    }
  }
  ```

### 2.3 回呼觸發時機、順序與防重入（R4、R5、拍板 A／B／C）
1. **`inHook` 旗標（R4）**：每個 `Slot` 維護 `inHook: boolean`。
   - 執行任一回呼期間設為 `true`（`try / finally` 保證還原）。
   - `inHook === true` 時：
     - `getAP()` 直接回傳 `0`（不修改 `slot.ts.ap`，避免外層回合剩餘 AP 被污染或出錯未還原）。
     - 呼叫 `moveTo` / `attack` 直接回傳 `{ ok: false, reason: 'NO_AP', apSpent: 0, message: '生命週期回呼裡不能行動，請在 onTurn() 行動' }`，不進入 `performMove` / `performAttack` / `commit`。
     - 學生在回呼內嘗試行動時記錄一筆失敗的 `action` 步驟（時間軸可顯示中文原因）；敵方回呼內嘗試行動一律不記步驟，避免洩漏對手程式有寫回呼。
2. **步數與錯誤隔離（R5）**：
   - 每次呼叫回呼前保存外層步數與行號狀態並重設步數：`const savedSteps = slot.rt.steps; const savedLastLine = slot.rt.lastLine; const savedCallLine = slot.rt.callLine; slot.rt.resetSteps(); try { ... } finally { slot.rt.steps = savedSteps; slot.rt.lastLine = savedLastLine; slot.rt.callLine = savedCallLine; }`（避免外層同一句在回呼結束後才報錯時行號被回呼覆寫）。
   - 每個 slot 的回呼各自 `try / catch`，錯誤交給 `onProgramError(e, slot, mode, unit)`，絕不讓敵方回呼的例外冒泡到學生 `attack()` 造成誤判。
3. **`onBattleStart()`**：
   - 僅 v2 關卡：載入學生程式後、於第 1 回合（`this.turn = 1`）`studentPhase()` 之前執行。
   - 順序：先學生單位（有定義 `onBattleStart` 則先推 `event` 步驟再執行）；接著敵方頂層程式碼全部依 `id` 字典序建立 slot 完畢後，才依 `id` 字典序執行各自的 `onBattleStart`。
   - 學生 `onBattleStart` 出錯 → `outcome: 'error'`、`turns: 1`；敵方出錯 → 該敵方 `slot.broken = true` 並記錄 `[enemy ...]` 錯誤，戰鬥繼續。
4. **`onDamaged(info)` 與 `onEnemyDefeated(enemy)`（拍板 A、B）**：
   - 統一在 `commit()` 中處理（確保內建 AI 與程式敵人攻擊皆會觸發學生 `onDamaged`），嚴格順序：
     1. 扣 AP（`ts.ap -= out.result.apSpent`）
     2. 記錄行動（`recordAction`）
     3. 立即判定勝負（`evaluate()`）
     4. **若戰鬥已結束（`this.over !== null`），不再觸發任何回呼**（拍板 B：最後一擊擊倒最後敵人直接獲勝，不觸發第三次 `onEnemyDefeated`）。
     5. 若為成功 `attack` 且 `level.schemaVersion >= 2`：
        - **目標仍存活（`target.alive === true`）**：對目標單位（若有定義 `onDamaged` 且未 `broken`）觸發 `onDamaged({ attacker: view(actor), damage, crit, hpAfter: target.hp })`（`attacker` 為深拷貝）。
        - **目標陣亡（`target.alive === false`）**：不呼叫目標的 `onDamaged`（拍板 A：兩事件互斥）；改對「攻擊方陣營中仍存活、有程式、未 `broken` 且定義了 `onEnemyDefeated` 的單位（依 id 字典序）」觸發 `onEnemyDefeated(view(target))`（其中 `alive: false, hp: 0`）。
   - 學生事件觸發時，先推 `kind: 'event'` 步驟（`detail` 為中文摘要，如「開戰準備（onBattleStart）」「受到黃巾兵攻擊，扣 4 點傷害（剩餘 14 HP）」「擊倒黃巾兵（onEnemyDefeated）」），再執行回呼（使後續 `exec` 步驟緊跟在 `event` 之後）。
5. **Worker 重新打包**：凡修改 `packages/engine`，必執行 `npm run build:worker -w @pt/engine` 更新 `packages/engine/src/worker/worker-source.generated.ts`。

---

## 3. 工作台、兵書與內容測試規格

### 3.1 兵書字典與語意鍵（`content/toolbox.json`、`content/test/`、`apps/workbench/src/toolbox/`）
- 在 C1 階段先於 `content/toolbox.json`（維持 `schemaVersion: 1`）一次補齊下學期全部 **13 個新條目**：
  1. `syntax-arrow`（`covers: ['syntax:arrow']`）
  2. `syntax-try-catch`（`covers: ['syntax:try']`）
  3. `fn-json-parse`（`covers: ['fn:JSON.parse']`）
  4. `fn-getBoard`（`covers: ['fn:getBoard']`）
  5. `method-filter`（`covers: ['method:filter']`）
  6. `method-map`（`covers: ['method:map']`）
  7. `method-reduce`（`covers: ['method:reduce']`）
  8. `method-find`（`covers: ['method:find']`）
  9. `method-sort`（`covers: ['method:sort']`）
  10. `fn-object-keys`（`covers: ['fn:Object.keys']`）
  11. `syntax-onBattleStart`（`covers: ['syntax:onBattleStart']`）
  12. `syntax-onDamaged`（`covers: ['syntax:onDamaged']`）
  13. `syntax-onEnemyDefeated`（`covers: ['syntax:onEnemyDefeated']`）
- `content/test/semantic-keys.ts`：
  - `TryStatement` → `syntax:try`（`CatchClause` 參數已在 `declaredNames`，確認不漏）。
  - `JSON.xxx` / `Object.xxx` 呼叫比照 `Math.xxx` 抽出 `fn:JSON.parse`、`fn:Object.keys` 等（避免被記為 `method:parse` / `method:keys`）。
  - 宣告名稱屬於 `STUDENT_LIFECYCLE_HOOKS` 的 `FunctionDeclaration` 抽出 `syntax:onBattleStart` / `syntax:onDamaged` / `syntax:onEnemyDefeated`，且將其加入 `local` 排除名單。
- 跨學期兵書規則（`content/test/toolbox.test.ts` 與 `apps/workbench/src/toolbox/toolbox-data.ts` 同步更新）：
  - `review` 合法前置條件：同 `course`，且 `o.semester < level.semester || (o.semester === level.semester && o.unit < level.unit)`。
  - 禁止重複 `new`：改為**同 `course` 跨學期**檢查（下學期不得重複 `new` 上學期已教條目）。
  - 工作台「全部已學」頁籤同上跨學期累加。
- `content/test/structure.test.ts` 與 `packages/contracts/test/example-level.test.ts`：
  - `levelIndex.schemaVersion` 斷言 `1`；`level.schemaVersion` 斷言 `LEVEL_SCHEMA_VERSIONS` 包含之，且 `semester === 2` 必為 `2`。

### 3.2 工作台（`apps/workbench`）
1. **學期選單與篩選**：
   - `level-source.ts`：`LevelEntry` 新增 `semester: 1 | 2`；`selectEntries` 接受 `e.course === 'js' && (e.semester === 1 || e.semester === 2) && e.unit >= 1`，排序為 `semester` 升序 → `unit` 升序。
   - 頂列關卡選單（`app.ts`）與老師批次結算選單（`teacher-page.ts`）：當同時存在 S1 與 S2 關卡時，以 `<optgroup label="JS 上學期">` 與 `<optgroup label="JS 下學期">` 分組顯示（只有單一學期時維持扁平清單以相容既有測試）。
   - `previousLevel`（缺課載入上一關標準解）：僅在同 `semester` 內找前一單元，`js-s2-u01` 不顯示 `js-s1-u16`。
2. **重播與事件步驟**：
   - `ReplayModel`：`step.kind === 'event'` 時 `line = null`，且 `logsUpTo()` 收錄 `event`（或同步呈現於紀錄面板）。
   - `describeStep` 補上 `case 'event': return `事件：${step.detail}`;`。
   - `executedLines` 與 `nearestFrameOnLine` 維持只看 `exec` / `action`。
   - 補測試覆蓋「敵方回合內學生觸發 `onDamaged` 時，`event` 與學生 `exec` 步驟穿插在 `enemy` 步驟之間」的重播行為。
3. **錯誤轉譯（`apps/workbench/src/errors/translate.ts`）**：
   - 新增規則：當 `SyntaxError` 原文含 `JSON`（例如 `SyntaxError: Unexpected token … is not valid JSON`），轉譯為中文「JSON 字串格式不正確，請檢查引號與逗號，或用 try/catch 防呆」，不可誤判為 JS 程式語法錯誤。
4. **幽靈對戰與 FakeEngine**：
   - `GHOST_LEVEL_IDS`（C2 階段加入 `js-s2-u04`、`js-s2-u08`，皆為 1v1 點對稱鏡像 `hard` 戰場）。
   - `apps/workbench/src/engine/fake-engine.ts` 的 `Trace.schemaVersion` 沿用 `input.level.schemaVersion`。

---

## 4. JS 下學期 8 單元課綱（`js-s2-u01`～`js-s2-u08`）

共通品質規則：三國「軍令沙盤」世界觀、7 版防照抄變體（`v0..v6`，測資內所有數字必為**整數**）、三層提示（`hints.concept` 第 0 分鐘絕不劇透解答結構）、保底骨架、`sampleBug` 重播可觀察行為必異於 `solution`、對戰平衡符合 `engine.test.ts`（normal AP1 險勝 ≤40%／AP3 至少快 2 回合且剩血 ≥60%；hard AP1 0/5 勝、AP2+ ≥4/5 勝）、`content/slides/js-s2-uXX.md` 7 分鐘講稿、`published: false`（雙簽通過後由使用者決定何時公開）；所有關卡標準解／起始碼的生命週期回呼一律以 `function` 宣告（以利語意鍵正確抽出）。

| 單元 | 關卡名 | 核心新語法（`toolbox.new`） | 任務函式與回傳規格 | 戰場與特色 |
|---|---|---|---|---|
| **js-s2-u01** | 陣列整軍 | `syntax-arrow`、`method-filter` | `filterTargets(me, enemies, maxDist)` → 回傳存活且 `distance(me, e) <= maxDist` 的敵人陣列 | PvE 多敵清場 |
| **js-s2-u02** | 戰力盤點 | `method-map`、`method-reduce`、`fn-object-keys` | `squadThreat(enemies, weights)` → 依整數權重物件計算存活敵人總威脅值（整數） | PvE 雙路戰場 |
| **js-s2-u03** | 軍書密令 | `syntax-try-catch`、`fn-json-parse`、`syntax-onBattleStart` | `parseTactic(rawJson, fallback)` → 安全解析 JSON 戰術設定（失敗／非物件／缺欄位退回整數預設值） | `onBattleStart()` 載入戰術並驅動 `onTurn()` |
| **js-s2-u04** | 負傷反擊 | `syntax-onDamaged`、`method-find` | `pickRetaliateTarget(me, enemies, lastAttackerId, lowHpPercent)` → 血量比例 `me.hp * 100 >= me.maxHp * lowHpPercent` 時優先鎖定最近攻擊者，低血改保守策略 | `normal` 2 敵 PvE；`hard` 1v1 點對稱鏡像（入 `GHOST_LEVEL_IDS`） |
| **js-s2-u05** | 乘勝追擊 | `syntax-onEnemyDefeated` | `nextStance(currentStance, me, enemiesLeft, defeatedCount)` → 依擊殺數與血量切換 `'opening'` / `'press'` / `'regroup'` | PvE 三敵連戰（講稿註明：3 敵僅中途觸發 2 次 `onEnemyDefeated`） |
| **js-s2-u06** | 奇門遁甲 | `fn-getBoard` | `pickDetourCell(me, target, board)` → 從上下左右四格挑選界內、非障礙且離目標最近的合法步進格（全被堵回 `null`） | `onTurn()` 呼叫 `getBoard()` 執行期讀圖繞障 |
| **js-s2-u07** | 兵分輕重 | `method-sort` | `rankTargets(me, enemies)` → 過濾存活敵人並依「是否在射程內（優先）→ 血量由低到高 → id 字典序」排序，回傳 `id` 陣列 | PvE 多敵混合編隊（不含友軍 AI，友軍協同留待 Phase D） |
| **js-s2-u08** | 官渡聯賽 | `[]`（總複習整合） | `evaluateDuelAction(me, enemies, board, config, memory)` → 回傳固定 4 欄決策物件 `{ action, targetId, x, y }`（無用欄位一律填 `null`，免深度相等歧義） | 整合 JSON 戰術＋`onDamaged`＋`getBoard`＋排序評分；`hard` 1v1 點對稱鏡像（入 `GHOST_LEVEL_IDS`） |

---

## 5. 階段拆包與驗收門檻

1. **Phase C1a（L3，Sonnet）**：`packages/contracts`＋`packages/engine`（含 `build:worker`）＋`content/toolbox.json`（13 條目）＋`content/test/` 基礎設施升級＋**上學期 16 關 Trace 金樣本雜湊快照回歸測試**（第一個 commit 先於 main 狀態錄製快照，實作完成後驗證 100% 零變動）。
   - 驗收：Neon 協驗＋**Opus 主驗（`effort: "high"`）**雙簽通過並凍結契約後合併 `main`。
2. **Phase C1b（L3，Sonnet／Hydrogen 依額度）**：`apps/workbench`（學期切換 `<optgroup>`、跨學期兵書累加、`event` 步驟重播與穿插測試、`JSON.parse` 中文錯譯、`fake-engine` 版本對齊）。
   - 驗收：Neon 協驗＋**Opus 主驗（`effort: "high"`）**雙簽通過後合併 `main`。
3. **Phase C2a（L2，U1–U4＋講稿）**與 **Phase C2b（L2，U5–U8＋講稿）**：
   - C2a 先完成並雙簽合併 `main`（含 `index.json`、`fixtures.ts`、`ghost-levels.ts` 的 U4 註冊），再由 C2b 接續（含 U8 註冊），避免共用檔合併衝突；每批走 Neon 協驗＋**Opus 主驗（`effort: "medium"`）**雙簽通過後合併 `main`。
4. **最終部署**：重建 `@pt/workbench` 與 `@pt/gas-storage`（嵌入全部 S1+S2 標準解）→ 部署 GAS Web App → 部署 Vercel Production。
