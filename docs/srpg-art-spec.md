# SRPG 戰場美術規格（Opus 定案，美術與前端共用）

使用者要求：戰場改成「像三國志曹操傳那類」的戰棋（SRPG）表現——地形圖塊＋小人兵將＋走位與攻擊動畫。
**只取類型，不取作品**：所有美術、構圖、介面都必須原創，不得描摹、模仿或接近任何現有遊戲（光榮三國志系列、曹操傳、英傑傳等）的人物、圖塊或 UI。不使用真實歷史人物肖像。

引擎規則不變：棋盤是方格，障礙物不可通行；其他格子都可走。地形只是畫面表現。

## 1. 共同規格

- 視角：**正側略俯視（約 3/4 側面）**，單位面向右；前端以水平翻轉得到面向左。
- 畫風：原創的 Q 版（約 2.5 頭身）手繪插畫風，乾淨的深色外框（墨 `#1E1B18`，約 2px@64），平塗加一層陰影，不要寫實、不要像素風。
- 色票（與全站一致）：宣紙 `#EDEBE5`、沙盤 `#D8CBB1`、墨 `#1E1B18`、朱砂 `#C23B22`、石青 `#2B5B84`（我方主色）、赭黃 `#C08A2E`（敵方／黃巾主色）、青銅 `#7A6243`、金 `#C9A14A`。
- 陣營區分：我方衣甲以**石青**為主色；敵方以**赭黃**為主色（黃巾賊頭戴黃巾）。兩陣營剪影一致、只換主色，讓前端也能在缺圖時辨識。
- 格式：透明背景 WebP（品質 85 左右）；所有檔案放在 `apps/workbench/public/art/srpg/`。

## 2. 地形圖塊（tile）

- 尺寸：**64×64**，另出 `@2x`（128×128）。必須可無縫拼接（草地與草地相鄰不能有明顯接縫）。
- 檔案：
  | 檔名 | 用途 | 可通行 |
  |---|---|---|
  | `tile-grass-a.webp`、`tile-grass-b.webp`、`tile-grass-c.webp` | 一般格子（前端依座標雜湊選一張，避免重複感） | 是 |
  | `tile-mountain.webp` | 障礙：山 | 否 |
  | `tile-water.webp` | 障礙：河／水 | 否 |
  | `tile-wall.webp` | 障礙：城牆 | 否 |
  | `tile-forest.webp` | 障礙：密林 | 否 |
- 障礙物圖塊要「站在草地上」：底色與草地相同，前端直接整格貼上即可。

## 3. 單位精靈（sprite）

- 每格畫布 **64×64**（另出 `@2x` 128×128），角色腳底對齊畫布底部往上 6px 的位置、水平置中，留出頭頂與武器的空間。
- 兵種與檔名前綴（前端依單位 id 前綴對應，與現有規則一致）：
  | 前綴 | 兵種 | 陣營版本 |
  |---|---|---|
  | `knight-` | 騎兵（騎馬持槍） | blue、ochre |
  | `archer-` | 弓兵 | blue、ochre |
  | `soldier-` | 步兵（持刀盾或長戟） | blue、ochre |
  | `guard-` | 盾兵（大盾） | blue、ochre |
  | `slime-` | 黃巾賊（頭綁黃巾、持棍或鋤） | ochre |
- 每個兵種×陣營提供 **2 張**：
  - `unit-<type>-<team>-idle.webp`：待命姿勢
  - `unit-<type>-<team>-attack.webp`：出手瞬間（武器揮出／拉弓放箭）
  - `<type>` ∈ `cavalry`、`archer`、`infantry`、`shield`、`bandit`；`<team>` ∈ `blue`、`ochre`
  - 例：`unit-cavalry-blue-idle.webp`、`unit-bandit-ochre-attack.webp`
- 走路、受傷、倒下由前端用程式做（上下彈跳＋位移、閃白、淡出），美術不必畫。
- 同一兵種的 idle 與 attack 必須是同一個角色（服裝、比例、配色一致）；不同兵種之間畫風一致。
- 縮到 32px 高仍要能分辨兵種。

## 4. 檔案大小上限

- 每張 1x ≤ 12KB、@2x ≤ 30KB；全部 srpg 資產合計 ≤ 600KB。

## 5. 前端對應（給前端）

- 單位 id 前綴 → `<type>`：`knight-`→cavalry、`archer-`→archer、`soldier-`→infantry、`guard-`→shield、`slime-`→bandit；未知前綴 → infantry。
- `team: 'player'` → blue；`'enemy'` → ochre（bandit 只有 ochre）。
- 障礙物格 → 依座標雜湊在 mountain／water／wall／forest 中選一張（固定、可重現）；其他格 → grass a/b/c。
- 圖不存在時退回現有的印璽棋子與程式繪製地形，畫面不能壞。
