# 三國軍帳美術素材說明（`apps/workbench/public/art/`）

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
| `tally-left.webp` | 青銅虎符左半（頭部＋前足） | `140×96` | `5,894 B` (`5.8 KB`) | 是 | `<= 20 KB` |
| `tally-right.webp` | 青銅虎符右半（後軀＋虎尾） | `140×96` | `4,996 B` (`4.9 KB`) | 是 | `<= 20 KB` |
| `tally-left@2x.webp` | 青銅虎符左半 `@2x` | `280×192` | `13,838 B` (`13.5 KB`) | 是 | `<= 20 KB` |
| `tally-right@2x.webp` | 青銅虎符右半 `@2x` | `280×192` | `9,466 B` (`9.2 KB`) | 是 | `<= 20 KB` |
| `tally-gold-left.webp` | 金色虎符左半（挑戰題） | `140×96` | `6,464 B` (`6.3 KB`) | 是 | `<= 20 KB` |
| `tally-gold-right.webp` | 金色虎符右半（挑戰題） | `140×96` | `5,612 B` (`5.5 KB`) | 是 | `<= 20 KB` |
| `tally-gold-left@2x.webp` | 金色虎符左半 `@2x` | `280×192` | `14,506 B` (`14.2 KB`) | 是 | `<= 20 KB` |
| `tally-gold-right@2x.webp` | 金色虎符右半 `@2x` | `280×192` | `10,802 B` (`10.5 KB`) | 是 | `<= 20 KB` |
| `seal-grain.webp` | 印璽蓋印顆粒疊層（可無縫平鋪） | `256×256` | `9,158 B` (`8.9 KB`) | 是 | `<= 25 KB` |
| `bg-shanshui.webp` | 登入頁淡墨山水＋隱約沙盤格線（約 10% 濃度） | `1600×900` | `50,854 B` (`49.7 KB`) | 是 | `<= 60 KB` |
| `favicon.svg` | 網站書籤向量圖示（朱砂篆刻「令」字方印） | `64×64` (`viewBox`) | `1,499 B` (`1.5 KB`) | 是 | — |
| `icon-192.png` | PWA / Web App 圖示 | `192×192` | `37,496 B` (`36.6 KB`) | 是 | — |
| `icon-512.png` | PWA / 高解析應用程式圖示 | `512×512` | `125,949 B` (`123.0 KB`) | 是 | — |
| `apple-touch-icon.png` | iOS 主畫面圖示（宣紙 `#EDEBE5` 實底） | `180×180` | `24,320 B` (`23.8 KB`) | 否（iOS 實底） | — |
| `obstacle-mountain.webp` | 沙盤障礙物：山嶽（單色墨線簡筆） | `128×128` | `5,476 B` (`5.3 KB`) | 是 | `<= 10 KB` |
| `obstacle-wall.webp` | 沙盤障礙物：城牆關隘（單色墨線簡筆） | `128×128` | `6,404 B` (`6.3 KB`) | 是 | `<= 10 KB` |
| `_preview.png` | 宣紙底色（`#EDEBE5`）總覽驗收圖 | `1400×1220` | `516,541 B` (`504.4 KB`) | 否 | — |

---

## 二、虎符左右接合座標與前端組裝規格

左右兩半採用相同畫布尺寸與精準垂直剖面，前端只需水平緊貼（`gap: 0`）即可完全密合為一隻伏臥猛虎：

- **1x 規格**（合符總寬 `280 px` × 高 `96 px`）：
  - 左半（`tally-left.webp` / `tally-gold-left.webp`）：畫布 `140×96 px`，虎身不透明區域 `x: 13..140`（寬 `127 px`），**右接合面在畫布右緣 `x = 140`**（邊緣像素 `x = 139`，剖面垂直區間 `y = 32..67`）。
  - 右半（`tally-right.webp` / `tally-gold-right.webp`）：畫布 `140×96 px`，虎身不透明區域 `x: 0..126`（寬 `126 px`），**左接合面在畫布左緣 `x = 0`**（剖面垂直區間 `y = 32..67`）。
  - **接合方式**：將左半置於 `(0, 0)`、右半置於 `(140, 0)`（CSS `display: flex; gap: 0;`，等比例縮放時維持 `aspect-ratio: 140 / 96` 與相同高度即可無縫吻合）。
- **@2x 規格**（合符總寬 `560 px` × 高 `192 px`）：
  - 左半（`tally-left@2x.webp` / `tally-gold-left@2x.webp`）：畫布 `280×192 px`，虎身 `x: 31..280`，右接合面 `x = 280`（`y = 64..134`）。
  - 右半（`tally-right@2x.webp` / `tally-gold-right@2x.webp`）：畫布 `280×192 px`，虎身 `x: 0..248`，左接合面 `x = 0`（`y = 64..134`）。
- **小尺寸辨識度檢查**：經 `_preview.png` 實測，即使縮小至單半 `48 px` 寬（合符 `96 px`）或全虎 `48 px` 寬，虎耳、張口、前伏爪、弓背與捲尾輪廓仍可清晰辨識，且青銅與金色版本色彩對比明確。

---

## 三、生成工具、提示詞與後製流程

### 使用工具
1. **Google Colab GPU（`colab` CLI / `google-colab-cli`，Tesla T4 15GB VRAM）**：
   - 模型：`stabilityai/stable-diffusion-xl-base-1.0` 搭配 `madebyollin/sdxl-vae-fp16-fix`（`EulerDiscreteScheduler`）
   - 去背模型：`rembg`（`bria-rmbg-2.0.onnx`）
2. **本地後製與向量繪製**：
   - Python 3 + Pillow + NumPy（色票調色、剖面斜角導邊、`256×256` 半平移菱形無縫平鋪、淡墨 Alpha 提取與沙盤格線繪製）
   - ImageMagick `magick`（SVG 轉點陣）與 `cwebp`（WebP 壓縮與無損調色盤優化）

### 生成提示詞（Prompts）
- **青銅虎符（Text2Img, `1344×576`, seed `505` 後水平翻轉朝左）**：
  > `museum artifact photograph on pure solid white background, single ancient Chinese Qin dynasty bronze tiger tally, full side profile view facing left, crouching tiger figurine cast in aged dark patinated bronze, clean bold recognizable silhouette, minimalist archaic bronze relief lines and subtle engraved inscription grooves on flank, alert ears, curved tail, tucked paws, flat studio lighting, centered, isolated on pure #FFFFFF white background, high contrast, sculptural form, no stand, no base`
- **金色虎符（Img2Img from `tiger_bronze_s505_left`, strength `0.45`, seed `1102`）**：
  > `ancient Chinese gilded imperial gold tiger tally artifact on clean light background, warm antique burnished gold metal #C9A14A and ochre #C08A2E patina, crisp archaic engraved inscription grooves, clean flat museum lighting, bold stylized sculptural crouching tiger silhouette, no shadow`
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
