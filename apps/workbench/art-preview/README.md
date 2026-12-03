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
