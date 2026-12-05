# 下學期單位 3：軍書密令（7 分鐘示範講稿）

- 關卡：`js-s2-u03`
- 概念：**`try`／`catch` 與 `JSON.parse`**：安全解析軍書裡的 JSON 戰術文字，壞資料退回預設值；並用 **`onBattleStart()`** 在開戰前載入戰術
- 學生任務：寫 `parseTactic(rawJson, fallback)`：把 JSON 文字變成戰術物件 `{ focusHp, retreatHp }`（兩個欄位都必須是整數）。格式壞掉（`JSON.parse` 會當機）、結果不是物件（`null`、數字、陣列…），整份退回 `fallback`；欄位缺少或不是整數（例如 `"5"` 文字、`5.5` 小數），只有那一個欄位退回 `fallback`，另一個照用；回傳的物件只能有這兩個欄位。`onBattleStart` 與 `onTurn` 已經寫好（開戰前載入戰術，每回合照戰術行動）
- 難度：本關新增三個工具：`syntax-try-catch`、`fn-json-parse`、`syntax-onBattleStart`。這是學生第一次接觸「生命週期回呼」與「外來資料不可信」。判斷整數用上學期教過的 `Math.ceil(v) === v`。基本題考「完整格式、壞格式、缺一個欄位」，挑戰題考 `null`、非物件、型別不對、多餘欄位、空字串。骨架只缺一格。
- **每位學生的數字不一樣**：老師帳號預設是示範版 v0；學生看自己的題組。各題組的 JSON 數字、預設值與「壞資料」種類都不同。學生舉手時請他們指給你看測資面板右上角的「題組 vN」。

## 開始前的準備

- 準備兩張「軍書」紙條：一張字跡工整 `{"focusHp": 6, "retreatHp": 3}`，一張被雨淋糊了 `{focusHp: 6`。
- 準備好程式（原始狀態：`parseTactic` 只有一行註解與一個回傳全 0 的物件；`onBattleStart` 與 `onTurn` 已完成）。
- 示範用 v0（範例軍書 `{"focusHp": 6, "retreatHp": 3}`、預設戰術 `{ focusHp: 5, retreatHp: 4 }`）。學生題組的數字不同，抄示範的數字會被測資擋下。

## 7 分鐘示範流程

| 時間 | 做什麼 | 要說的話（白話） |
|---|---|---|
| 0:00–1:30 | **先不寫程式**：兩張軍書紙條給學生看，問「哪一張能照著打仗？壞掉的那張怎麼辦？」 | 「外面傳來的資料，可能是壞的。程式不能因為一張壞軍書就整個停掉，要有備案。」 |
| 1:30–2:30 | 板書 `try { … } catch (err) { … }`（點數卡）：`try` 裡試著 `JSON.parse(text)`，真的出錯就跳到 `catch` 改用備案 | 「`try` 是『先試試看』，`catch` 是『出事了就這樣處理』，電腦不會當機。」 |
| 2:30–4:00 | 寫 `parseTactic`：準備 `data` 先放空物件 `{}`；`try` 內 `data = JSON.parse(rawJson)`，`catch` 內 `data = {}` | 「壞格式的軍書，當作什麼都沒寫，用空物件代替。」 |
| 4:00–5:30 | 準備 `focusHp`、`retreatHp` 兩個盒子，先放 `fallback` 的值；用 `Math.ceil(data.focusHp) === data.focusHp` 判斷「是整數」才換掉預設值；最後回傳兩個欄位 | 「整數的特徵：進位之後還是自己。`"5"` 文字、`5.5` 小數、`undefined` 都不合格，就保留預設值。」 |
| 5:30–6:30 | 執行測資；對戰看重播：開戰前的「載入戰術」紀錄行，與 `onBattleStart` 在第 1 回合之前執行 | 「`onBattleStart` 是開戰前電腦自動叫一次的函式，在這裡載入軍書，之後每回合的 `onTurn` 都照戰術行動。這裡不能移動或攻擊。」 |
| 6:30–7:00 | 預告挑戰題 | 「軍書寫 `null` 呢？寫成陣列呢？欄位是文字呢？多寫了一堆沒用的欄位呢？」 |

## 板書

```
parseTactic(rawJson, fallback)
  data = {}                          ← 預設當作「什麼都沒寫」
  try   data = JSON.parse(rawJson)
  catch data = {}                    ← 格式壞了也當作什麼都沒寫
  focusHp   = fallback.focusHp       ← 先放預設值
  retreatHp = fallback.retreatHp
  data 不是 null：
     focusHp   是整數（取整後還是自己）→ 用 data.focusHp
     retreatHp 是整數                  → 用 data.retreatHp
  return { focusHp, retreatHp }      ← 只有這兩個欄位
```

## 示範時的重點提醒

- **新工具三個**：`syntax-try-catch`、`fn-json-parse`、`syntax-onBattleStart`；`Math.ceil` 是上學期 U3 教過的複習，這次只是拿來判斷整數。
- `JSON.parse` 遇到壞格式會**丟出錯誤**（不是回傳壞掉的東西），所以一定要包在 `try` 裡。`catch (err)` 的 `err` 本關用不到，但語法上要有。
- **合法的 JSON 不一定是物件**：`JSON.parse("null")` 成功得到 `null`，`JSON.parse("[1, 2]")` 成功得到陣列，`JSON.parse("42")` 得到數字。對 `null` 讀 `.focusHp` 會當機，所以 `data !== null` 一定要先擋；陣列、數字讀 `.focusHp` 得到 `undefined`，剛好被「整數檢查」擋下。
- 標準解兩個欄位**各自檢查**：缺的、不是整數的欄位退回預設，另一個照用。回傳的物件**只有兩個欄位**，所以 JSON 裡多寫的欄位自然被丟掉。
- `onBattleStart()` 與 `onTurn()` 一樣是電腦自動呼叫的函式：**一律用 `function` 宣告**（不要寫成箭頭函式或變數），且回呼裡不能移動或攻擊，行動請寫在 `onTurn()`。
- 對戰（一般）：預寫的軍書故意只寫了 `{"focusHp": 6}`，漏掉的 `retreatHp` 靠 `fallback` 的 4 補上。`onTurn` 每回合照戰術行動：血量 ≤ `focusHp` 的殘兵優先集火、我方血量 ≤ `retreatHp` 就不再主動前進。騎兵（血量 16）面對血量 8、3、8 的三個黃巾兵：1 AP 要 7 回合，剩 4 點血；3 AP 只要 3 回合。困難戰場三個黃巾兵血量都是 10，1 AP 一定輸，2 AP 以上才贏。

## 預期學生常見錯誤

| 常見狀況 | 原因 | 老師怎麼處理 |
|---|---|---|
| 沒用 `try` 包住 `JSON.parse`，壞格式直接當機 | 不知道它會丟錯誤 | 看測資 t2：軍書格式壞掉 |
| `catch` 裡沒給 `data` 新值，後面讀到舊的或 `undefined` | 以為 `catch` 會自己處理 | 在 `catch` 裡明確把 `data` 換成空物件 |
| 沒擋 `null`，軍書是 `null` 時當機 | 以為合法的 JSON 一定是物件 | 看挑戰題 h1：`null` 讀屬性會當機 |
| 直接 `return data`，多餘的欄位也跟著回傳 | 偷懶 | 看挑戰題 h4：只能有兩個欄位 |
| 欄位是 `"5"` 文字或 `5.5` 小數也照單全收 | 沒檢查型別 | 看挑戰題 h3；用 `Math.ceil(x) === x` 判斷整數 |
| 沒有各欄位分開退回預設，缺一個欄位就整份用預設 | 想一次處理 | 看基本題 t3：缺一個欄位，另一個欄位要照用 |
| `JSON.parse` 寫成 `JSON.parse(rawJson, fallback)` | 搞混參數 | `JSON.parse` 只收文字 |
| `onBattleStart` 裡嘗試移動或攻擊 | 以為它也能行動 | 提醒：開戰前不能行動，行動只寫在 `onTurn()` |

## 判斷學生有沒有跟上

- 問：「`JSON.parse('{focusHp: 5}')` 會發生什麼事？」（格式壞掉，丟出錯誤；有 `try` 才不會當機）
- 問：「`JSON.parse('null')` 會成功還是失敗？成功的話能不能直接讀 `.focusHp`？」（成功，但得到 `null`，讀屬性會當機）
- 問：「`onBattleStart` 和 `onTurn` 有什麼不同？」（前者開戰前只呼叫一次、不能行動；後者每回合呼叫、可以行動）

## 第 18 分鐘之後

- 骨架：`if (Math.ceil(data.retreatHp) === /*__*/) {`，填 `data.retreatHp`（骨架只換 1 AP，其餘完整）。
- 出場單診斷範例：focusHp 有檢查，但 retreatHp 直接照單全收（沒有整數檢查），錯因選「條件寫錯」，點第 14 行。
  - 用示範的重播對照：軍書漏寫了 `retreatHp`，錯誤版直接讀到 `undefined`，紀錄行印出「載入戰術 6 undefined」，而且 `me.hp > undefined` 永遠是 `false`，騎兵完全不前進，只站著等敵人來；正確版紀錄行是「載入戰術 6 4」，騎兵會先走到殘兵（血量 3 的黃巾兵）旁邊集火。老師可以讓學生比對兩場重播的紀錄與第一步行動。
