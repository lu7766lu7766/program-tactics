# 下學期單位 8：官渡聯賽（期末綜合，7 分鐘示範講稿）

- 關卡：`js-s2-u08`
- 概念：**期末總複習整合**：把軍書 JSON 戰術（`config`）、被打到的記憶（`memory`）、地圖（`board`）與目標優先級（`filter`／`find`／`sort`）接成一個「這一回合要做什麼」的決策函式，回傳固定 4 欄的決策物件
- 學生任務：寫 `evaluateDuelAction(me, enemies, board, config, memory)`，回傳 `{ action, targetId, x, y }`（**4 個欄位一個都不能少，用不到的一律填 `null`**）：
  - `attack`：`{ action: "attack", targetId: 目標 id, x: null, y: null }`
  - `move`：`{ action: "move", targetId: null, x: 要走的格子 x, y: 要走的格子 y }`
  - `wait`：`{ action: "wait", targetId: null, x: null, y: null }`

  規則（由上往下）：①沒有活敵人 → `wait` ②`healthy`：`me.hp * 100 >= me.maxHp * config.retreatPercent`（剛好等於也算健康）③健康且 `memory.lastAttackerId` 指到的敵人還活著 → 反擊他；否則把活敵人排序（血量 `<= config.focusHp` 的殘兵優先 → 離我近 → id 字典序），第一個是目標 ④目標在射程內 → `attack` ⑤血量不健康 → `wait`（穩守，不前進）⑥用 `stepToward(me, target, board)` 算下一步，回傳 `null` → `wait`，否則 `move`。

  `onBattleStart`（解析 JSON 戰術、清空記憶）、`onDamaged`（把攻擊者 id 記進 `memory`）、`onTurn`、與繞路的 `stepToward` 都已經寫好。
- 難度：**沒有新工具**（兵書 `new` 為空，`review` 是前面學過的全部條目）。基本題考「最近的敵人在射程邊界就攻擊」「最近敵人在射程外且右邊被擋 → 繞路」「殘兵優先」；挑戰題考反擊記憶、血量不健康不理記憶、記憶中的敵人已陣亡、血量低且射程內沒有敵人（穩守）、血量剛好在線上、四面被堵、敵人全陣亡。骨架只缺一格。
- **每位學生的數字不一樣**：老師帳號預設是示範版 v0；學生看自己的題組（戰術參數、血量、敵人與障礙位置都不同）。學生舉手時請他們指給你看測資面板右上角的「題組 vN」。
- **這關是期末「幽靈關」**：基本題全過之後，學生可以挑戰同學的幽靈、提交自己的 AI 參戰，老師在老師頁一鍵批次結算全班對戰。

## 開始前的準備

- 把黑板分成五欄：「軍書（config）」「記憶（memory）」「地圖（board）」「敵人名單」「我（me）」，每欄貼一張卡片，寫上這一關的資料（例如 `focusHp: 6`、`retreatPercent: 30`、`lastAttackerId`）。
- 準備一個和任務無關的固定欄位物件：`{ kind: "buy", itemId: "potion", price: 30, discount: null }`（購物決定）。
- 準備好程式（原始狀態：`evaluateDuelAction` 只有一大段註解與 `return null;`；其餘已完成）。
- 示範用 v0（`focusHp` 6、`retreatPercent` 30、最大血量 20 → 血量 6 剛好在線上，不算低血；5 才算低血）。學生題組的數字不同，抄示範的數字會被測資擋下。

## 7 分鐘示範流程

| 時間 | 做什麼 | 要說的話（白話） |
|---|---|---|
| 0:00–1:30 | **先不寫程式**：指著黑板五欄卡片，問：「這一回合我要打誰？要不要前進？要往哪一格走？」逐欄回答，最後畫成一棵決策樹 | 「這一關沒有新東西：軍書、記憶、地圖、目標排序，你全部都學過了，現在把它們接起來。」 |
| 1:30–2:30 | 看預寫好的部分：`onBattleStart` 用 `try／catch` 解析 JSON 軍書，`onDamaged` 把攻擊者 id 記進 `memory`，`onTurn` 呼叫 `getBoard()` 與 `evaluateDuelAction`，再依回傳的決策行動；`stepToward` 是上一單元的繞路 | 「這些都寫好了。你只需要回答一件事：這一回合，做什麼決定？」 |
| 2:30–3:30 | 板書決策物件：**4 個欄位固定**，用不到的填 `null`。三種範例：`attack`、`move`、`wait` | 「不管哪種決定，都有 `action`、`targetId`、`x`、`y` 四格。沒有用到的就寫 `null`，不要少寫。」 |
| 3:30–5:30 | 從上往下寫：①`filter` 活敵人，沒人就 `wait` ②`healthy` ③健康就用 `find` 找記憶中的攻擊者，找不到再 `sort`（殘兵 → 近 → id）取第一個 ④射程內 `attack` ⑤不健康 `wait` ⑥`stepToward` 算下一步 | 「每一步都像上學期學過的小積木，這裡只是把它們疊起來。」 |
| 5:30–6:30 | 執行測資；對戰看重播：看紀錄行「決策 …」，每個回合的決定一目了然 | 「紀錄行就是你的決策：move、attack、wait，什麼時候該打、什麼時候該走，看紀錄就知道。」 |
| 6:30–7:00 | 預告聯賽 | 「通過之後，把你的 AI 交出來：軍書的兩個數字 `focusHp` 與 `retreatPercent`，可能就是勝負關鍵。」 |

## 板書

```
evaluateDuelAction(me, enemies, board, config, memory) → { action, targetId, x, y }
  alive = enemies.filter( 活著 )         沒人 → wait
  healthy = me.hp * 100 >= me.maxHp * config.retreatPercent
  target：
     健康 → alive.find( id 等於 memory.lastAttackerId )   找得到 → 反擊
     否則 → alive.sort( 殘兵(hp <= focusHp) 先 → 離我近 → id )[0]
  射程內          → attack  { action:"attack", targetId:id, x:null, y:null }
  不健康          → wait    { action:"wait",   targetId:null, x:null, y:null }
  stepToward 有路 → move    { action:"move",   targetId:null, x:格x, y:格y }
  stepToward null → wait
```

## 示範時的重點提醒

- **沒有新工具**：`filter`、`find`、`sort`、箭頭函式、`JSON.parse`／`try`／`catch`、`getBoard`、`onBattleStart`、`onDamaged`、物件字面值、`null` 都是前面教過的複習，全部放在兵書的「複習」裡。
- 回傳物件**必須 4 欄齊全**：`attack` 要寫 `x: null, y: null`；`move` 要寫 `targetId: null`；`wait` 三個都是 `null`。缺欄位或填 `undefined` 會被測資的深度相等擋下。
- 生命週期回呼（`onBattleStart`、`onDamaged`）**一律用 `function` 宣告**；回呼裡不能行動，只能更新資料。`onDamaged` 用 `memory = { lastAttackerId: info.attacker.id }` 重新記一份，本課沒有教物件屬性賦值。
- 血量判斷全程整數：`me.hp * 100 >= me.maxHp * config.retreatPercent`（最大血量 20、`retreatPercent` 30 → 血量 6 以上算健康）。
- **一般戰場**（複合敵軍 PvE，有障礙物）：棋盤 10×5，石牆在 (2,2)、(5,1)、(5,3)，騎兵（血量 26、攻擊 4、移動 2）從 (0,2) 出發；黃巾兵 slime-01（血量 5）、黃巾兵 slime-02（血量 8）、黃巾弓手（血量 4、射程 2）、黃巾槍兵（血量 8、射程 2），攻擊力都是 2，敵方每回合 1 AP；軍書 `focusHp` 6，所以 slime-01 與黃巾弓手是殘兵。標準解 1 AP 要 15 回合、剩 6 點血；3 AP 只要 6 回合、剩 18 點血。
- 示範重播（一般、3 AP、種子 2801）：第 1、2 回合騎兵一格一格繞過 (2,2) 的石牆；第 3 回合走到 (6,2) 後，紀錄行「決策 attack archer-01 null null」，一擊擊倒殘兵黃巾弓手；敵人反擊後，`memory` 記著黃巾槍兵，第 4 回合先反擊黃巾槍兵（連打兩次擊倒），再打殘兵 slime-01；第 6 回合擊倒 slime-02 獲勝，剩 18 點血。
- **困難戰場是 1 對 1 點對稱鏡像競技場**：棋盤 9×5，石牆在 (2,2)、(6,2)、(4,1)、(4,3)（對稱於中心 (4,2)），雙方同樣的騎兵（血量 26、攻擊 4、移動 1）站在 (0,2) 與 (8,2)，敵方每回合 1 AP：1 AP 一定輸、2 AP 以上才贏。電腦敵軍照「先 x 後 y」直走會卡在石牆旁，學生的騎兵要自己繞過去。

## 預期學生常見錯誤

| 常見狀況 | 原因 | 老師怎麼處理 |
|---|---|---|
| `wait` 決策忘了寫 `x: null, y: null`（或寫成 `undefined`） | 以為用不到的欄位可以省略 | 看測資預期值：4 個欄位固定；缺欄位深度相等不會通過 |
| 射程判斷寫成 `<` | 以為「貼身不算射程」 | 這是範例錯誤的設計；看基本題 t1（最近的敵人剛好在射程邊界）與重播的紀錄行 |
| 血量不健康還繼續前進 | 漏了「不健康 → `wait`」 | 看挑戰題 h4、h8：血量不健康、射程內沒有敵人，要穩守 |
| 血量不健康還反擊記憶中的攻擊者 | 沒有把「健康」當成反擊的前提 | 看挑戰題 h2 |
| 記憶中的敵人已陣亡還鎖定他 | `find` 沒有在活敵人陣列裡找 | 看挑戰題 h3：先 `filter` 活敵人，再用 `find` |
| 血量剛好等於 `retreatPercent` 線被當成低血 | 用 `>` 而不是 `>=` | 看挑戰題 h5 |
| 排序時殘兵（`hp <= focusHp`）沒有放在最前面 | 比較函式的順序弄反 | 看基本題 t3：遠的殘兵要排在近的普通敵人前面 |
| 四面被堵時回傳 `move` 到 `null` 的格子 | 忘了 `stepToward` 可能回傳 `null` | 看挑戰題 h6：回傳 `null` → `wait` |
| `onDamaged` 裡嘗試 `attack`／`moveTo` | 以為回呼可以行動 | 提醒：回呼裡不能行動，只能記資料 |

## 判斷學生有沒有跟上

- 問：「最大血量 20、`retreatPercent` 30，血量 6 算健康嗎？5 呢？」（6 算：6 × 100 = 600 ≥ 20 × 30 = 600；5 不算）
- 問：「`wait` 決策要寫幾個欄位？」（4 個：`action`、`targetId`、`x`、`y`；後三個填 `null`）
- 問：「`memory.lastAttackerId` 指到的敵人已經陣亡，要怎麼辦？」（`filter` 掉陣亡的敵人，`find` 就找不到他，落回排序）

## 第 18 分鐘之後

- 骨架：`const healthy = me.hp * 100 >= /*__*/;`，填 `me.maxHp * config.retreatPercent`（骨架只換 1 AP，其餘完整）。
- 出場單診斷範例：射程判斷把 `<=` 寫成 `<`（`distance(me, target) < me.range`），錯因選「條件寫錯」，點第 37 行。
  - 用示範的重播對照（一般、3 AP、種子 2801）：正確版走到 (6,2) 後，紀錄行是「決策 attack archer-01 null null」，一擊擊倒黃巾弓手，6 回合獲勝、剩 18 點血；寫錯之後，同一個位置的紀錄行變成「決策 move null 7 2」，moveTo(7,2) 失敗（那格站著黃巾弓手，無法前進），騎兵一次都沒出手，三名敵人輪流打他，第 7 回合敗北。老師可以讓學生比對兩場重播的紀錄行，找出「為什麼貼身的敵人不打」。

## 期末全班對戰（幽靈關）

- 學生基本題全部通過後，在「② 對戰」分頁下方會出現「幽靈對戰／提交 AI」區塊：
  - **載入同學幽靈**：看得到同學的匿名代號，**看不到程式碼**；**挑戰**時固定使用 1 對 1 鏡像戰場（雙方同樣的騎兵、點對稱站位與石牆），挑戰者先手，對手每回合行動點與你相同。
  - **提交我的 AI 參戰**：必須是「目前通過測資的那一份程式」才能提交；過了測資又改程式，要重新執行測資。
- 全班批次結算：老師進老師頁，選這一關，按「載入全班 AI」再「開始批次結算」。難度預設為困難（1 對 1 鏡像），雙方行動點一致；結果會寫回儲存層，可匯出成績與排行榜。
- 提醒學生：AI 是自己的程式，錯誤（執行當機、無窮迴圈）會直接算輸；提交前先自己多打幾場。可以調整的地方：`RAW_TACTIC` 的 `focusHp` 與 `retreatPercent`（軍書）、目標排序規則、什麼時候穩守。
