# 三國軍帳美術素材說明（圖檔在 `apps/workbench/public/art/`；本說明放在 `art-preview/`，不隨網站部署）

本目錄存放高中零基礎程式課戰棋工作台（[program-tactics](https://program-tactics-nu.vercel.app)）「三國軍帳：寫程式就是下軍令」主題之原創美術素材。所有圖片皆配合統一色票製作：

| 色彩 | 色碼 | 用途 |
|---|---|---|
| 宣紙 | `#EDEBE5` | 工作台與總覽底色、印文白文 |
| 沙盤 | `#D8CBB1` | 戰場格線與沙盤地形底色 |
| 墨 | `#1E1B18` | 山水墨韻、障礙物筆觸、深色溝紋 |
| 朱砂 | `#C23B22` | 網站方印、朱批與印泥 |
| 石青 | `#2B5B84` | 單位棋子協調色 |
| 赭黃 | `#C08A2E` | 金虎符暗部與單位協調色 |
| 青銅 | `#7A6243` | 青銅虎符主調、沙盤格線 |
| 金 | `#C9A14A` | 挑戰題金虎符主調 |

---

## 一、素材清冊與規格

| 檔名 | 用途 | 尺寸（px） | 檔案大小 | 透明背景 | 規格上限 |
|---|---|---|---|---|---|
| `tally-left.webp` | 青銅虎符左半（頭部＋前足伏臥＋錯金篆書＋雙凸一凹榫卯） | `140×96` | `5,106 B` (`5.0 KB`) | 是 | `<= 20 KB` |
| `tally-right.webp` | 青銅虎符右半（後軀＋捲尾＋錯金篆書＋一凸雙凹榫卯） | `140×96` | `5,970 B` (`5.8 KB`) | 是 | `<= 20 KB` |
| `tally-left@2x.webp` | 青銅虎符左半 `@2x` | `280×192` | `11,602 B` (`11.3 KB`) | 是 | `<= 20 KB` |
| `tally-right@2x.webp` | 青銅虎符右半 `@2x` | `280×192` | `14,010 B` (`13.7 KB`) | 是 | `<= 20 KB` |
| `tally-gold-left.webp` | 金色虎符左半（挑戰題，深色篆書刻紋＋雙凸一凹榫卯） | `140×96` | `5,540 B` (`5.4 KB`) | 是 | `<= 20 KB` |
| `tally-gold-right.webp` | 金色虎符右半（挑戰題，深色篆書刻紋＋一凸雙凹榫卯） | `140×96` | `6,502 B` (`6.3 KB`) | 是 | `<= 20 KB` |
| `tally-gold-left@2x.webp` | 金色虎符左半 `@2x` | `280×192` | `13,034 B` (`12.7 KB`) | 是 | `<= 20 KB` |
| `tally-gold-right@2x.webp` | 金色虎符右半 `@2x` | `280×192` | `15,348 B` (`15.0 KB`) | 是 | `<= 20 KB` |
| `seal-grain.webp` | 印璽蓋印顆粒疊層（可無縫平鋪） | `256×256` | `9,158 B` (`8.9 KB`) | 是 | `<= 25 KB` |
| `bg-shanshui.webp` | 登入頁淡墨山水＋隱約沙盤格線（約 10% 濃度） | `1600×900` | `50,854 B` (`49.7 KB`) | 是 | `<= 60 KB` |
| `favicon.svg` | 網站書籤向量圖示（朱砂篆刻「令」字方印） | `64×64` (`viewBox`) | `1,499 B` (`1.5 KB`) | 是 | — |
| `icon-192.png` | PWA / Web App 圖示 | `192×192` | `37,496 B` (`36.6 KB`) | 是 | — |
| `icon-512.png` | PWA / 高解析應用程式圖示 | `512×512` | `125,949 B` (`123.0 KB`) | 是 | — |
| `apple-touch-icon.png` | iOS 主畫面圖示（宣紙 `#EDEBE5` 實底） | `180×180` | `24,320 B` (`23.8 KB`) | 否（iOS 實底） | — |
| `obstacle-mountain.webp` | 沙盤障礙物：山嶽（單色墨線簡筆） | `128×128` | `5,476 B` (`5.3 KB`) | 是 | `<= 10 KB` |
| `obstacle-wall.webp` | 沙盤障礙物：城牆關隘（單色墨線簡筆） | `128×128` | `6,404 B` (`6.3 KB`) | 是 | `<= 10 KB` |
| `_preview.png`（與本檔同目錄） | 宣紙底色（`#EDEBE5`）總覽驗收圖（置於 `apps/workbench/art-preview/_preview.png`，不隨網站部署） | `1400×1488` | `664,479 B` (`648.9 KB`) | 否 | — |

---

## 二、虎符左右接合座標與前端組裝規格

虎符採古代青銅器**伏臥低浮雕**側面扁平造型（四肢收伏於腹下貼平底線），並於軀幹中段設有一條乾淨的**直線接合面＋三組凹凸互鎖「榫卯」小齒**（左半「兩凸一凹」、右半「一凸兩凹」）。左右兩半分離時各自完整收邊，合符時將右半向左疊合齒深距離（`1x` 重疊 `10 px`、`@2x` 重疊 `20 px`），即可完全咬合密合為一體：

- **1x 規格**（單半畫布 `140×96 px`，合符總寬 `270 px` × 高 `96 px`，重疊區 `10 px`）：
  - **虎身總範圍（合符座標）**：`x = 10..264 px`，`y = 8..84 px`（伏臥平底基線 `y = 84 px`）。
  - **直線接合面基準線**：合符 `x = 135 px`（即左半畫布 `x = 135`、右半畫布 `x = 5`），剖面垂直區間為 `y = 33.5..83.5 px`。
  - **榫卯小齒座標（齒深 `±5 px`，齒緣帶 `0.75 px` 微導角）**：
    - 上肩平段：`y = 33.5..42.5`（基準 `x_join = 135`｜左半 `135`、右半 `5`）
    - 上齒（**左凸榫／右凹卯**）：`y = 42.5..52.0`（左半凸至 `x = 140`、右半凹至 `x = 10`）
    - 中上平階：`y = 52.0..54.5`（基準 `x_join = 135`｜左半 `135`、右半 `5`）
    - 中齒（**左凹卯／右凸榫**）：`y = 54.5..64.5`（左半凹至 `x = 130`、右半凸至 `x = 0`）
    - 中下平階：`y = 64.5..67.0`（基準 `x_join = 135`｜左半 `135`、右半 `5`）
    - 下齒（**左凸榫／右凹卯**）：`y = 67.0..76.0`（左半凸至 `x = 140`、右半凹至 `x = 10`）
    - 下肩平段：`y = 76.0..83.5`（基準 `x_join = 135`｜左半 `135`、右半 `5`）
  - **前端組裝方式**：將左半置於 `(0, 0)`、右半水平緊接並設定 **`margin-left: -10px`**（若依單半寬度等比例縮放，使用 `margin-left: calc(-10 / 140 * 100%)`，即 `-7.1429%`；兩張圖片保持 `aspect-ratio: 140 / 96` 與相同高度即可精準互鎖對齊）。
- **@2x 規格**（單半畫布 `280×192 px`，合符總寬 `540 px` × 高 `192 px`，重疊區 `20 px`）：
  - **虎身總範圍（合符座標）**：`x = 19..528 px`，`y = 16..169 px`（伏臥平底基線 `y = 169 px`）。
  - **直線接合面基準線**：合符 `x = 270 px`（左半畫布 `x = 270`、右半畫布 `x = 10`），剖面垂直區間為 `y = 67..167 px`。
  - **榫卯小齒座標（齒深 `±10 px`）**：
    - 上齒（左凸榫／右凹卯）：`y = 85..104`（左半凸至 `x = 280`／右半凹至 `x = 20`）
    - 中齒（左凹卯／右凸榫）：`y = 109..129`（左半凹至 `x = 260`／右半凸至 `x = 0`）
    - 下齒（左凸榫／右凹卯）：`y = 134..152`（左半凸至 `x = 280`／右半凹至 `x = 20`）
  - **前端組裝方式**：右半設定 `margin-left: -20px`（等比例縮放同樣為單半寬度之 `-7.1429%`）。
- **銘文安全區與小尺寸辨識度**：
  - 左半錯金／刻紋篆書（四字）位於 `x = 75..124`（`1x`），右半四字位於 `x = 16..64`（`1x`右半畫布），均避開 `±5 px` 榫卯區間，分離與合符時字跡均完整不被切斷。
  - 經 `apps/workbench/art-preview/_preview.png` 實測，縮小至單半 `48 px` 寬或全虎 `48 px` 寬時，立耳、虎首、前伏爪、低矮長身、捲尾與青銅／金色色調仍具清晰辨識度。

---

## 三、生成工具、提示詞與後製流程

### 使用工具
1. **Google Colab GPU（`colab` CLI / `google-colab-cli`，Tesla T4 15GB VRAM）**：
   - 模型：`stabilityai/stable-diffusion-xl-base-1.0` 搭配 `madebyollin/sdxl-vae-fp16-fix`（`EulerDiscreteScheduler`）
   - 去背模型：`rembg`（`bria-rmbg-2.0.onnx`）
2. **本地後製與向量繪製**：
   - Python 3 + Pillow + NumPy（`4×` 超取樣低浮雕斜角與陰刻溝紋計算、錯金／深色小篆銘文鑲嵌、三齒互鎖榫卯剖面切割、各向同性古銅肌理疊合、`256×256` 半平移菱形無縫平鋪、淡墨 Alpha 提取與沙盤格線繪製）
   - Google Chrome Headless / ImageMagick `magick`（向量 SVG 精準算圖與總覽圖輸出）與 `cwebp`（WebP 壓縮與 Alpha 最佳化）

### 生成提示詞（Prompts）
- **虎符側面剪影與低浮雕基準探索（SDXL Text2Img, `1344×576`, seeds `101`/`303`/`505`/`833`）**：
  > `flat 2D archaeological museum line drawing of a Qin dynasty bronze crouching tiger tally facing left, recumbent tiger lying low with tucked paws, long flat body, small ears, coiled tail, subtle archaic bronze relief contour, clean solid silhouette on pure #FFFFFF white background, no border, no shadow`
- **青銅虎符質感化與古銅肌理（SDXL Img2Img `strength=0.35`, seed `401` ＋ Text2Img `tex_bronze`, seed `511`）**：
  > `flat 2D archaic Qin dynasty bronze tiger tally bas-relief plaque facing left, flat matte antique bronze #7A6243 with gold-inlaid seal script characters along torso, subtle low-relief engraved lines, no 3D shadow, pure #FFFFFF background`
  > `flat top-down macro surface texture of ancient Chinese cast bronze #7A6243, subtle antique mineral patina, fine matte metallic grain, uniform even lighting, no objects, no border`
- **金色虎符質感化與後製（SDXL Img2Img `strength=0.38`, seed `403` ＋ 本地低浮雕重繪）**：
  > `flat 2D archaic Chinese gilded gold tiger tally bas-relief plaque facing left, matte burnished antique gold #C9A14A with dark recessed engraved seal script characters along torso, flat low-relief cloud scroll lines, pure #FFFFFF background`
  - 因 SDXL 容易帶入立體陰影或模糊小篆筆畫，最終虎符 8 檔皆以向量伏臥低浮雕輪廓（`1080×384` `4×` 超取樣）為基底，結合古銅／鎏金微粒肌理、`#7A6243`（錯金 `#D9B458` 篆書）與 `#C9A14A`（深色 `#3E2B12` 篆書）定色，並於 `x = 135` 基準線精確切割三齒互鎖榫卯，降採樣至 `@2x`（`280×192`）與 `1x`（`140×96`）。
- **印璽質感疊層（Text2Img, `1024×1024`, seed `601`）**：
  > `flat top-down macro scan of traditional Chinese vermilion seal ink paste texture on smooth xuan paper, uniform fine mottled speckles and organic stone-carved micro-voids, even texture across entire frame, seamless surface grain, no border, no circle, no stamp shape, no characters, no text, high detail macro texture`
- **淡墨山水背景（Text2Img, `1344×768`, seed `702`）**：
  > `minimalist traditional Chinese Song dynasty shanshui ink wash painting on pure white background, faint distant misty mountain peaks along lower half, generous empty white sky negative space in upper and center area, soft diluted charcoal ink wash gradients, atmospheric fog, serene ink brushwork, monochrome black ink on pure #FFFFFF white paper, no seal, no text, no border`
- **障礙物・山（Text2Img, `1024×1024`, seed `803`）**：
  > `single minimalist traditional Chinese sumi ink brush icon of jagged mountain peaks, monochrome black ink line art on pure solid #FFFFFF white background, bold expressive calligraphic brush strokes, clean isolated centered emblem, simple silhouette readable at small icon size, no gray background, no shading, no frame, no text`
- **障礙物・城牆（Text2Img, `1024×1024`, seed `911`）**：
  > `single minimalist flat 2D icon of an ancient Chinese fortress city wall battlement with simple crenels and arched gate, monochrome black sumi ink brush line drawing centered on pure solid white #FFFFFF background, bold clean calligraphic strokes, simple geometric emblem readable at 64px, isolated, no background scene`
- **網站圖示（`favicon.svg` + `icon-*.png`）**：
  - 手工設計篆書白文「令」字朱砂方印（`#C23B22` 印底配 `#EDEBE5` 刻文與微缺口印邊），並將 Colab 生成之 `seal-grain` 印泥肌理疊合至 PNG 點陣圖示表面。

---

## 四、授權與原創性聲明

- **原創性**：全套圖示與戰棋元素均為針對本教學專案原創生成與編修，未臨摹或複製任何現有三國商業遊戲（如光榮《三國志》系列、《三國志曹操傳》、《三國志英傑傳》等）之美術、立繪或 UI，亦無真實人物肖像或第三方商標。
- **授權與教育使用確認**：
  - 本目錄內之向量圖示（`favicon.svg`）與程式化後製衍生圖檔為專案原創，可供本教育網站自由使用與部署。
  - 透過 **Stable Diffusion XL Base 1.0**（CreativeML Open RAIL++-M License）生成之影像產出，於該授權條款下允許商業及非商業、教育網站免費使用、重製與改作（不含限制用途之違規使用）。
  - 去背輔助工具 `rembg`（MIT License）僅作為遮罩擷取處理；`bria-rmbg-2.0` 權重僅用於本地／Colab 去背處理階段，模型本身不隨本儲存庫散布。

---

## 五、SRPG 戰場地形與單位精靈素材（`apps/workbench/public/art/srpg/`）

依 [SRPG 戰場美術規格](../../../docs/srpg-art-spec.md) 製作全套原創 Q 版（約 2.5 頭身）手繪插畫風戰場資產（`64×64` 1x 與 `128×128` @2x WebP），共 **50 檔**、合計 **`122,002 B`（`119.14 KB` ≤ `600 KB` 上限）**。總覽圖置於 [`srpg-preview.png`](./srpg-preview.png)（`1400×1624`，`636,107 B`），包含 7×5 無縫示範戰場、雙陣營 `idle`／`attack` 並排對照與 `32px` 辨識度測試。

### 1. SRPG 素材清冊與規格驗證

- **大小上限**：1x 單檔 ≤ `12 KB`（實測最大 `2.19 KB`）、@2x 單檔 ≤ `30 KB`（實測最大 `4.82 KB`）、全部合計 ≤ `600 KB`（實測 `119.14 KB`）。
- **對位與透明**：所有單位預設**面向右**（敵方由前端水平翻轉面向左），背景全透明，腳底實測對齊畫布底部往上 **`6 px`（1x）／`12 px`（@2x）**；`blue`（石青 `#2B5B84`）與 `ochre`（赭黃 `#C08A2E`）雙陣營透過共用模板定色，經逐像素比對**剪影 100% 一致**。

| 檔名 | 用途 | 尺寸（px） | 檔案大小 | 備註 |
|---|---|---|---|---|
| `tile-grass-a.webp` | 一般草地格 A（依座標雜湊選用） | `64×64` | `244 B` (`0.24 KB`) | 無縫拼接 |
| `tile-grass-a@2x.webp` | 一般草地格 A `@2x` | `128×128` | `438 B` (`0.43 KB`) | 無縫拼接 |
| `tile-grass-b.webp` | 一般草地格 B（碎石與野花點綴） | `64×64` | `246 B` (`0.24 KB`) | 無縫拼接 |
| `tile-grass-b@2x.webp` | 一般草地格 B `@2x` | `128×128` | `520 B` (`0.51 KB`) | 無縫拼接 |
| `tile-grass-c.webp` | 一般草地格 C（草叢變化） | `64×64` | `218 B` (`0.21 KB`) | 無縫拼接 |
| `tile-grass-c@2x.webp` | 一般草地格 C `@2x` | `128×128` | `486 B` (`0.47 KB`) | 無縫拼接 |
| `tile-mountain.webp` | 障礙地形：山嶽（站在同色無縫草地上） | `64×64` | `1,038 B` (`1.01 KB`) | 不可通行 |
| `tile-mountain@2x.webp` | 障礙地形：山嶽 `@2x` | `128×128` | `2,318 B` (`2.26 KB`) | 不可通行 |
| `tile-water.webp` | 障礙地形：河池水域（站在同色無縫草地上） | `64×64` | `1,060 B` (`1.04 KB`) | 不可通行 |
| `tile-water@2x.webp` | 障礙地形：河池水域 `@2x` | `128×128` | `2,448 B` (`2.39 KB`) | 不可通行 |
| `tile-wall.webp` | 障礙地形：城牆關門（站在同色無縫草地上） | `64×64` | `984 B` (`0.96 KB`) | 不可通行 |
| `tile-wall@2x.webp` | 障礙地形：城牆關門 `@2x` | `128×128` | `1,712 B` (`1.67 KB`) | 不可通行 |
| `tile-forest.webp` | 障礙地形：密林（站在同色無縫草地上） | `64×64` | `952 B` (`0.93 KB`) | 不可通行 |
| `tile-forest@2x.webp` | 障礙地形：密林 `@2x` | `128×128` | `2,092 B` (`2.04 KB`) | 不可通行 |
| `unit-cavalry-blue-idle.webp` | 我方騎兵（`knight-`）待命 | `64×64` | `2,068 B` (`2.02 KB`) | 透明底、腳底距底 6px |
| `unit-cavalry-blue-idle@2x.webp` | 我方騎兵待命 `@2x` | `128×128` | `4,488 B` (`4.38 KB`) | 透明底、腳底距底 12px |
| `unit-cavalry-blue-attack.webp` | 我方騎兵衝鋒刺槍攻擊 | `64×64` | `2,132 B` (`2.08 KB`) | 透明底、腳底距底 6px |
| `unit-cavalry-blue-attack@2x.webp` | 我方騎兵攻擊 `@2x` | `128×128` | `4,530 B` (`4.42 KB`) | 透明底、腳底距底 12px |
| `unit-cavalry-ochre-idle.webp` | 敵方騎兵（`knight-`）待命 | `64×64` | `2,128 B` (`2.08 KB`) | 透明底、與我方同剪影 |
| `unit-cavalry-ochre-idle@2x.webp` | 敵方騎兵待命 `@2x` | `128×128` | `4,648 B` (`4.54 KB`) | 透明底、與我方同剪影 |
| `unit-cavalry-ochre-attack.webp` | 敵方騎兵衝鋒刺槍攻擊 | `64×64` | `2,164 B` (`2.11 KB`) | 透明底、與我方同剪影 |
| `unit-cavalry-ochre-attack@2x.webp` | 敵方騎兵攻擊 `@2x` | `128×128` | `4,604 B` (`4.50 KB`) | 透明底、與我方同剪影 |
| `unit-archer-blue-idle.webp` | 我方弓兵（`archer-`）待命 | `64×64` | `1,804 B` (`1.76 KB`) | 透明底、腳底距底 6px |
| `unit-archer-blue-idle@2x.webp` | 我方弓兵待命 `@2x` | `128×128` | `3,882 B` (`3.79 KB`) | 透明底、腳底距底 12px |
| `unit-archer-blue-attack.webp` | 我方弓兵拉弓射箭攻擊 | `64×64` | `2,154 B` (`2.10 KB`) | 透明底、腳底距底 6px |
| `unit-archer-blue-attack@2x.webp` | 我方弓兵攻擊 `@2x` | `128×128` | `4,832 B` (`4.72 KB`) | 透明底、腳底距底 12px |
| `unit-archer-ochre-idle.webp` | 敵方弓兵（`archer-`）待命 | `64×64` | `1,840 B` (`1.80 KB`) | 透明底、與我方同剪影 |
| `unit-archer-ochre-idle@2x.webp` | 敵方弓兵待命 `@2x` | `128×128` | `3,966 B` (`3.87 KB`) | 透明底、與我方同剪影 |
| `unit-archer-ochre-attack.webp` | 敵方弓兵拉弓射箭攻擊 | `64×64` | `2,164 B` (`2.11 KB`) | 透明底、與我方同剪影 |
| `unit-archer-ochre-attack@2x.webp` | 敵方弓兵攻擊 `@2x` | `128×128` | `4,936 B` (`4.82 KB`) | 透明底、與我方同剪影 |
| `unit-infantry-blue-idle.webp` | 我方步兵（`soldier-`）待命 | `64×64` | `1,696 B` (`1.66 KB`) | 透明底、腳底距底 6px |
| `unit-infantry-blue-idle@2x.webp` | 我方步兵待命 `@2x` | `128×128` | `3,578 B` (`3.49 KB`) | 透明底、腳底距底 12px |
| `unit-infantry-blue-attack.webp` | 我方步兵揮戟斬擊 | `64×64` | `2,166 B` (`2.12 KB`) | 透明底、腳底距底 6px |
| `unit-infantry-blue-attack@2x.webp` | 我方步兵攻擊 `@2x` | `128×128` | `4,584 B` (`4.48 KB`) | 透明底、腳底距底 12px |
| `unit-infantry-ochre-idle.webp` | 敵方步兵（`soldier-`）待命 | `64×64` | `1,766 B` (`1.72 KB`) | 透明底、與我方同剪影 |
| `unit-infantry-ochre-idle@2x.webp` | 敵方步兵待命 `@2x` | `128×128` | `3,736 B` (`3.65 KB`) | 透明底、與我方同剪影 |
| `unit-infantry-ochre-attack.webp` | 敵方步兵揮戟斬擊 | `64×64` | `2,242 B` (`2.19 KB`) | 透明底、與我方同剪影 |
| `unit-infantry-ochre-attack@2x.webp` | 敵方步兵攻擊 `@2x` | `128×128` | `4,728 B` (`4.62 KB`) | 透明底、與我方同剪影 |
| `unit-shield-blue-idle.webp` | 我方盾兵（`guard-`）持大盾待命 | `64×64` | `1,356 B` (`1.32 KB`) | 透明底、腳底距底 6px |
| `unit-shield-blue-idle@2x.webp` | 我方盾兵待命 `@2x` | `128×128` | `2,698 B` (`2.63 KB`) | 透明底、腳底距底 12px |
| `unit-shield-blue-attack.webp` | 我方盾兵頂盾刺矛攻擊 | `64×64` | `1,746 B` (`1.71 KB`) | 透明底、腳底距底 6px |
| `unit-shield-blue-attack@2x.webp` | 我方盾兵攻擊 `@2x` | `128×128` | `3,698 B` (`3.61 KB`) | 透明底、腳底距底 12px |
| `unit-shield-ochre-idle.webp` | 敵方盾兵（`guard-`）持大盾待命 | `64×64` | `1,442 B` (`1.41 KB`) | 透明底、與我方同剪影 |
| `unit-shield-ochre-idle@2x.webp` | 敵方盾兵待命 `@2x` | `128×128` | `2,828 B` (`2.76 KB`) | 透明底、與我方同剪影 |
| `unit-shield-ochre-attack.webp` | 敵方盾兵頂盾刺矛攻擊 | `64×64` | `1,780 B` (`1.74 KB`) | 透明底、與我方同剪影 |
| `unit-shield-ochre-attack@2x.webp` | 敵方盾兵攻擊 `@2x` | `128×128` | `3,754 B` (`3.67 KB`) | 透明底、與我方同剪影 |
| `unit-bandit-ochre-idle.webp` | 黃巾賊（`slime-`）待命（頭綁黃巾＋木棒） | `64×64` | `1,484 B` (`1.45 KB`) | 透明底、僅敵方 |
| `unit-bandit-ochre-idle@2x.webp` | 黃巾賊待命 `@2x` | `128×128` | `3,172 B` (`3.10 KB`) | 透明底、僅敵方 |
| `unit-bandit-ochre-attack.webp` | 黃巾賊重擊揮棒攻擊 | `64×64` | `2,046 B` (`2.00 KB`) | 透明底、僅敵方 |
| `unit-bandit-ochre-attack@2x.webp` | 黃巾賊攻擊 `@2x` | `128×128` | `4,406 B` (`4.30 KB`) | 透明底、僅敵方 |

### 2. 工具鏈、生成提示詞與一致性做法

1. **Google Colab T4 GPU（`colab` CLI）探索與紋理生成**：
   - 模型：`stabilityai/stable-diffusion-xl-base-1.0` 搭配 `madebyollin/sdxl-vae-fp16-fix`（`EulerDiscreteScheduler`）。
   - 去背測試：改採商業授權友善之 `rembg` 搭配 **`isnet-general-use`**（Apache-2.0 License；已停用前次 CC-BY-NC 之 `bria-rmbg-2.0`）。
   - **無縫水彩與礦物顆粒紋理**（於 SDXL `Conv2d` 啟用 `padding_mode="circular"`）：
     - `tex_meadow_wash`（seed `3101`）：`seamless soft flat watercolor wash on xuan paper, gentle muted sage green #8FA373 and warm sand #D8CBB1, subtle organic brush mottling, very minimal, no lines, no objects`
     - `tex_mineral_grain`（seed `3102`）：`seamless flat gouache mineral pigment texture on handmade paper, neutral warm off-white #E5E0D5, subtle fine brush grain, uniform flat lighting, no shapes, no borders`
   - **初稿設計探索**（Text2Img seeds `1101`–`1105`、`2101`–`2501`，並以 Img2Img `strength=0.58` 測試 `attack` 姿態變化）：
     - 因 SDXL 直接產圖在 64×64 縮圖下容易出現朝向不穩（偶爾面左）、多視角構圖或 idle/attack 角色服飾漂移，依規格採「**SDXL 產生設計稿與無縫紋理 ＋ 本地 8×/4× 超取樣向量手繪重繪**」雙階段製作。
2. **本地向量重繪與無縫／一致性控制**：
   - **共享角色骨架與共用 SVG 模板**：五兵種共用同一組 2.5 頭身頭部、墨線寬（`14–15px@512` ≈ `2px@64`、`4px@128`）與單層賽璐珞陰影；同兵種之 `idle` 與 `attack` 沿用完全相同頭盔、臉部、護甲與靴子，僅切換四肢與武器揮動／射擊動態；`blue` 與 `ochre` 以相同向量模板套用石青／赭黃色票，確保剪影像素零誤差。
   - **地形無縫拼接**：將 SDXL `tex_meadow_wash` 做週期性高通濾波消除區塊接縫，搭配 `tex_mineral_grain` 紙張紋理與四邊邊緣平滑歸一化，使 3 張草地與 4 張障礙物邊界完全無接縫。
   - **後製與輸出**：Google Chrome Headless `512×512` 算圖 → Python 3 + Pillow + NumPy 疊合礦物顆粒並精準校準腳底至距底 `6px@64`／`12px@128` → `cwebp -q 85/86 -alpha_q 95 -m 6` 壓縮輸出。

### 3. 授權聲明（SRPG 素材）

- **Stable Diffusion XL Base 1.0**（CreativeML Open RAIL++-M License）與 **sdxl-vae-fp16-fix**（Open RAIL++-M）：允許本教學網站之商業／非商業／教育用途免費使用、改作與部署。
- **rembg**（MIT License）與 **isnet-general-use**（DIS / IS-Net，Apache-2.0 License）：允許商業使用，且僅用於 Colab 階段設計稿去背，權重不隨本儲存庫散布。
- 最終 50 檔向量重繪與紋理合成圖檔為專案原創，無臨摹任何既有商業遊戲或真實歷史人物肖像。
