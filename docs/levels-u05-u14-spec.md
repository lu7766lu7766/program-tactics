# JS 上學期 U5–U14 關卡規格表（凍結 v2）

狀態：**凍結**（2026-12-03）。Opus 草案 → Neon 有條件同意 → Opus 全數接受（U5／U6 採方案 A：規則常數用參數傳入），雙方一致。
依據：計劃書上學期排程、docs/design-variants-toolbox.md（兵書＋變體）。

## 共通規則

- 檔名 `content/levels/js-s1-uNN.json`，講稿 `content/slides/js-s1-uNN.md`，格式同 U1–U4（teacherNotes、hints 三層、skeleton、sampleBug、battles normal/hard、solution、toolbox {new, review}、params、task.variants ≥ 6）。
- **solution 與 sampleBug.code 一律不含 `{{key}}`**（只有 U1 常數型例外）。變體常數一律透過任務函式的參數傳入：basic 測資用該變體 params 的值，hard 測資換不同值。這樣「抄老師示範寫死的數字」會失敗。
- **onTurn 不得把變體常數用在影響勝負的邏輯**；onTurn 呼叫任務函式時傳固定數字。
- 每個變體 params 非空，用於起始碼註解範例與 label；各版 basic 的數字與預期結果都不同；「答案位置」類關卡（U12、U14）各版正解的索引／id 不得相同。
- 引擎 API 不變（行動只有 moveTo、attack；task 模式只有 distance、log）。需要新 API → 停下回報。
- 單位 id 前綴只用 knight-／archer-／soldier-／guard-（玩家可用）、slime-（只能當敵人）。學生控制單位恰好一個，不放友軍。
- winCondition 一律 eliminate。
- 障礙物不可卡死「先 x 後 y」直線尋路，要留通暢走廊。
- onTurn 用到任務函式回傳值時要防起始碼當機：回傳物件／id 的關卡先 `if (!target) { return; }`；U13 只 `log(afterHit(me, 3))`，不讀回傳值屬性。
- 多敵人關卡：敵人初始距離錯開（逐波接敵），以達成平衡規則（一般 AP 1～4 全勝、AP 1 險勝 ≤ 40% 血、AP 3 比 AP 1 少 ≥ 2 回合且 ≥ 60% 血；困難 AP 1 全敗、AP ≥ 2 至少 4/5 勝）。做不到 → 回報並提出替代數字，不自行放寬。
- 暴擊 rules.crit 只在 U5 困難戰場開（雙方都會暴擊，須實跑 seed 1–5 確認）。
- 20 分鐘實作量：基本題 3 題讓「只做前半」的學生穩拿 3 AP，挑戰題 1–3 題放陷阱。
- 兵書：toolbox.new 只能用下方「new 歸屬表」分配給該關的語意鍵；其他用到的一律放 review。任務專屬的資料屬性（例如 medicine、critAt、retreatHp 這類測資物件欄位）由起始碼註解說明，覆蓋測試只要求 UnitState／陣列的通用屬性（hp、atk、range、move、alive、maxHp、x、y、name、id、length）。

## new 歸屬表（語意鍵；U1–U4 由 1b 落實，U5–U14 由階段二落實）

| 單位 | toolbox.new 涵蓋的語意鍵 |
|---|---|
| U1 | syntax:function、syntax:return、syntax:const、op:=、value:number、value:string、fn:log、fn:getEnemies、syntax:array-index、fn:moveTo、fn:attack、prop:x、prop:y、（概念：onTurn 每回合自動執行、註解 //） |
| U2 | syntax:let、op:+、fn:getSelf、prop:hp、syntax:object-literal、（概念：函式參數是測資傳進來的） |
| U3 | op:/、fn:Math.ceil、prop:atk、prop:name |
| U4 | syntax:if、syntax:else、op:<=、op:!、op:===、value:boolean、fn:distance、prop:range、prop:alive、（概念：return 會立刻結束函式） |
| U5 | syntax:else-if、op:*、op:>= |
| U6 | syntax:for、op:+=、op:++、op:<、op:- |
| U7 | syntax:while、op:>、op:-=、op:&& |
| U9 | fn:Math.min、prop:maxHp、（概念：從空白自己寫函式宣告） |
| U10 | （概念：函式呼叫函式、回傳字串；無新語意鍵） |
| U11 | prop:length |
| U12 | value:null、op:\|\| |
| U13 | fn:Math.max |
| U14 | prop:id、op:!== |

- U6 不用 Math.max、U7 不用 Math.min（用 if 處理）。onTurn 判斷射程一律用 `distance(me, t) <= me.range`，不用 inRange。

## 規格表

| 單位 | 標題 | 概念 | 任務函式 | 任務內容 | 變體 params | 挑戰題陷阱 | 戰場要點 |
|---|---|---|---|---|---|---|---|
| U5 | 暴擊之刃 | if / else if / else、`*`、`>=` | `calcDamage(atk, roll, rule)` | roll 是 0–99：`roll >= rule.critAt` → `atk * rule.critMul`（整數倍率）；`roll <= rule.missAt` → 0；其他 → atk。`0 < missAt < critAt < 99` | critAt、critMul、missAt（basic 用本版規則，hard 換規則） | roll 剛好等於 critAt／missAt；roll 0／99 | 困難開 rules.crit（一般不開）；onTurn 傳固定 rule 只 log 預估傷害 |
| U6 | 連環弩 | for、累加、`+=`、`++`、`-` | `volleyDamage(atk, shots, drop)` | 連射 shots 箭，第 1 箭 atk，之後每箭少 drop，最少 0（用 `if (dmg < 0) { dmg = 0; }`）；回傳總傷害。起始碼預先宣告 total 與 dmg 盒子；basic 保證不減到負 | drop、示範 atk/shots | 遞減到 0 以下停在 0；shots = 0 → 0 | archer-01 對 2 個黃巾兵（距離錯開）；onTurn 射程內 attack 否則 moveTo |
| U7 | 黃巾再起 | while、迴圈中的條件、`&&`、防無窮迴圈 | `roundsToDefeat(hp, atk, regen)` | 每回合先扣 atk；還活著（hp > 0）就回 regen；回傳幾回合打倒；永遠打不倒（`hp > atk && atk <= regen`）→ -1 | 示範與 basic 的 hp、atk、regen | 打不倒 → -1（含 atk === regen）；**atk ≤ regen 但一下就倒 → 1**；最後一擊打倒後不回血 | 2 個較高血量敵人（距離錯開）；戰場無回血，onTurn 只 log 估算 |
| U9 | 軍師錦囊 | 從空白寫 function 宣告、多參數、Math.min | `healAmount(unit, potion)` | 回傳實際補血量 `Math.min(potion, unit.maxHp - unit.hp)`；陣亡回傳 0。**basic 要含會超過 maxHp 被截斷的案例** | 示範與 basic 的 potion、hp、maxHp | 陣亡 → 0；滿血 → 0；差一點滿 | onTurn 只 log；戰場一般。**起始碼不含 healAmount 宣告**：U9 作者同步放寬 content/test 三處（structure：宣告型關卡起始碼可不含 functionName；behavior：找不到函式視為全錯；engine：起始碼呼叫未宣告函式回 error 可接受），以新增欄位或白名單明確標示「宣告型關卡」，不可整體放寬 |
| U10 | 三策 | 函式呼叫函式、回傳字串、`===` 比字串 | `chooseAction(me, enemy, retreatHp)` | 敵人存活且在射程內 → "attack"；否則 me.hp ≤ retreatHp → "retreat"；否則 → "advance"。起始碼提供空 helper `inAttackRange(me, enemy)`、`isLow(me, retreatHp)` | basic 的 retreatHp 與範例（hard 換 retreatHp） | me.hp === retreatHp 邊界；血低但在射程內 → "attack"（順序）；敵人陣亡且血量健康 → "advance" | 我方 archer（range 2、move 2）對 2 個近戰 chaser，無擋路障礙，寬 6–7 格；onTurn 傳固定門檻；"retreat" 用 `moveTo(0, me.y)` 誘敵進射程 2；困難戰場要撤退才贏（實跑驗證） |
| U11 | 點兵 | 陣列、length、for 走訪 | `totalHp(enemies)` | 回傳所有敵人血量總和。basic 固定 2 個敵人 | basic 2 敵的血量與總和 | 空陣列 → 0；1 個敵人；4 個以上 | 3 個黃巾兵（距離錯開）；onTurn 先 log 總血量再打 getEnemies()[0] |
| U12 | 擒賊先擒王 | 走訪找最小值、回傳物件、null、`\|\|` | `nearestEnemy(me, enemies)` | 回傳最近的存活敵人（同距離取前者）；沒有回 null。標準解用 `best = null` ＋ `best === null \|\| distance(...) < distance(...)`，不用 Infinity／continue。每個敵人物件都帶 alive | 測資座標（各版最近者索引不同） | 空陣列 → null；全陣亡 → null；enemies[0] 已陣亡；同距離取前者 | 多敵分散，slime-01 放最遠；onTurn 先 `if (!target) { return; }` |
| U13 | 戰報 | 物件字面值、回傳新物件、不改原物件、Math.max | `afterHit(unit, damage)` | 回傳 `{ name: unit.name, hp, alive }`：hp = Math.max(0, unit.hp − damage)、alive = hp > 0。**測資傳入完整物件（含 id、maxHp、atk 等），期望只有三欄**，原地修改並回傳 unit 會失敗 | 各版不同兵種名與數字 | 剛好歸零；超過血量（不為負）；damage 0 | onTurn 只 `log("預估戰報", afterHit(me, 3))`；戰場一般 |
| U14 | 運籌帷幄 | 物件陣列＋條件＋走訪（綜合） | `pickTarget(me, enemies)` | 射程內有存活敵人 → 射程內血量最低者的 id；射程內沒有 → 最近存活者的 id；沒有 → null。basic 皆有敵人在射程內 | 敵人座標、血量、id（各版正解 id 與索引不同） | 全在射程外 → 最近；射程內同血量取前者；陣亡跳過／全陣亡／空陣列 → null | 3–4 敵含弓兵（chaser 或 kiter，距離錯開）；onTurn `if (!id) { return; }` 再用 for 從 getEnemies() 找物件決定 attack／moveTo（預寫好） |

## 分工

- Sonnet：U9、U10、U11、U13、U14（含 U9 的 content/test 放寬）。
- Hydrogen：U5、U6、U7、U12。
- 兩人可以在自己分支修改 content/levels/index.json 與 content/test/fixtures.ts，但**只能追加**自己關卡的條目／對照列（各自一個帶單位編號註解的獨立區塊），不得改動既有內容；合併衝突由 Opus 處理。
- 每關 Opus＋Neon 雙方驗收。
