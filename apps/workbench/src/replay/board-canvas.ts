/**
 * 戰場 Canvas 繪製（SRPG 戰棋）：地形圖塊層、單位精靈（腳底血條、角落楷書兵種印）、行動者光圈、傷害浮字。
 * 顏色全部來自 :root 的色票（theme/palette.ts）。
 *
 * 缺圖退回（每一張圖各自判斷，畫面不會壞）：
 *  - 某格的地形圖塊沒有 → 那一格用程式畫的沙盤底（沙色、淡明暗、沙粒）與山／城牆簡筆符號
 *  - 某個單位的精靈沒有 → 那個單位用圓形印璽棋子（楷書大字）
 * 動畫由呼叫端算好每個單位的外觀（`visuals`，見 board-anim.ts）傳進來；沒傳就畫靜態畫面。
 */

import type { BoardSpec, UnitState } from '@pt/contracts';
import { ART_FILES, artUrl } from '../theme/art';
import { KAI_FONT, readPalette, type Palette } from '../theme/palette';
import { unitGlyph } from '../theme/units';
import { easeOut, staticFloaters, staticVisual, type Floater, type UnitVisual } from './board-anim';
import { boardCanvasSize } from './board-geometry';
import type { DamageEvent } from './replay-model';
import { cellHash, grassTileFile, resolveSrpgBase, srpgArt, unitSpriteFile, type ArtLookup } from './srpg-art';
import { WATER_FILL_COLOR, cornerFillRect, planTerrain } from './srpg-terrain';

export { BOARD_HEADROOM, boardCanvasSize, fitCell, pointToCell } from './board-geometry';

export interface BoardDrawOptions {
  board: BoardSpec;
  units: UnitState[];
  actingUnitId: string | null;
  damage: DamageEvent[];
  /** 單格像素（CSS px） */
  cell: number;
  /** 點選查看中的單位（畫一圈虛線） */
  selectedUnitId?: string | null;
  /** 滑鼠停在哪一格（淡淡的金框） */
  hoverCell?: { x: number; y: number } | null;
  /** 動畫中每個單位的外觀（依單位 id）；沒傳就依 units 畫靜態畫面 */
  visuals?: ReadonlyMap<string, UnitVisual>;
  /** 動畫中的傷害浮字；沒傳就依 damage 畫停在定位的浮字 */
  floaters?: readonly Floater[];
  /** 圖塊與精靈來源（預設是整個網站共用的那一份；測試可換成假的） */
  art?: ArtLookup;
}

/** #RRGGBB + 透明度 → rgba()；不是 6 碼十六進位時原樣回傳 */
export function withAlpha(color: string, alpha: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return color;
  const n = parseInt(m[1] as string, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** 這一格的障礙物畫成山還是城牆（缺 SRPG 圖塊時的退回外觀） */
export function obstacleKind(x: number, y: number): 'mountain' | 'wall' {
  return cellHash(x, y, 7) < 0.5 ? 'mountain' : 'wall';
}

function drawMountain(ctx: CanvasRenderingContext2D, px: number, py: number, cell: number, pal: Palette): void {
  const baseY = py + cell * 0.8;
  ctx.fillStyle = pal.bronze;
  ctx.beginPath();
  ctx.moveTo(px + cell * 0.1, baseY);
  ctx.lineTo(px + cell * 0.38, py + cell * 0.2);
  ctx.lineTo(px + cell * 0.58, baseY - cell * 0.28);
  ctx.lineTo(px + cell * 0.72, py + cell * 0.36);
  ctx.lineTo(px + cell * 0.92, baseY);
  ctx.closePath();
  ctx.fill();
  // 受光面與山頂積雪（淡）
  ctx.fillStyle = withAlpha(pal.xuan, 0.35);
  ctx.beginPath();
  ctx.moveTo(px + cell * 0.38, py + cell * 0.2);
  ctx.lineTo(px + cell * 0.5, py + cell * 0.46);
  ctx.lineTo(px + cell * 0.3, py + cell * 0.38);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = Math.max(1, cell * 0.04);
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(px + cell * 0.1, baseY);
  ctx.lineTo(px + cell * 0.38, py + cell * 0.2);
  ctx.lineTo(px + cell * 0.58, baseY - cell * 0.28);
  ctx.lineTo(px + cell * 0.72, py + cell * 0.36);
  ctx.lineTo(px + cell * 0.92, baseY);
  ctx.stroke();
}

function drawWall(ctx: CanvasRenderingContext2D, px: number, py: number, cell: number, pal: Palette): void {
  const x0 = px + cell * 0.1;
  const y0 = py + cell * 0.22;
  const w = cell * 0.8;
  const h = cell * 0.58;
  ctx.fillStyle = pal.bronze;
  ctx.fillRect(x0, y0, w, h);
  // 城垛
  const merlon = w / 5;
  for (let i = 0; i < 3; i += 1) ctx.fillRect(x0 + merlon * (i * 2), y0 - cell * 0.1, merlon, cell * 0.12);
  // 磚縫
  ctx.strokeStyle = withAlpha(pal.ink, 0.55);
  ctx.lineWidth = Math.max(1, cell * 0.03);
  for (let r = 1; r < 3; r += 1) {
    const yy = y0 + (h / 3) * r;
    ctx.beginPath();
    ctx.moveTo(x0, yy);
    ctx.lineTo(x0 + w, yy);
    ctx.stroke();
    const off = r % 2 === 0 ? w / 6 : 0;
    for (let c = 1; c < 3; c += 1) {
      ctx.beginPath();
      ctx.moveTo(x0 + off + (w / 3) * c, yy - h / 3);
      ctx.lineTo(x0 + off + (w / 3) * c, yy);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = Math.max(1, cell * 0.04);
  ctx.strokeRect(x0, y0, w, h);
}

/**
 * 舊版棋盤美術圖（印泥質感、山、城牆）。drawBoard 是同步的，所以啟動時先預載；
 * 圖還沒載到（或不存在、或在 Node 測試環境）就照原本用程式畫的版本。
 */
const boardArt: { grain?: HTMLImageElement; mountain?: HTMLImageElement; wall?: HTMLImageElement } = {};
let boardArtRequested = false;
/** 舊版「山、城牆」圖（程式退回地形時才用）每載好一張就 +1（地形快取依此失效；印泥圖只給單位退回印璽，不算） */
let legacyArtVersion = 0;
const boardArtListeners = new Set<() => void>();

/**
 * 訂閱「棋盤圖載好了」（舊版美術與 SRPG 圖塊／精靈都算）：每載好一張圖就呼叫一次回呼，讓畫面重繪一次。
 * 沒有循環動畫的畫面（reduced-motion 的登入頁、還沒按播放的重播器）不訂閱的話，會一直停在程式畫的佔位版。
 * 回傳取消訂閱的函式。
 */
export function onBoardArtReady(cb: () => void): () => void {
  boardArtListeners.add(cb);
  return () => {
    boardArtListeners.delete(cb);
  };
}

/** 目前還在訂閱「美術圖載好」的數量（測試用，確認沒有洩漏） */
export function boardArtListenerCount(): number {
  return boardArtListeners.size;
}

function emitBoardArtReady(): void {
  for (const cb of [...boardArtListeners]) cb();
}

/**
 * SRPG 美術資料夾。`?srpgArt=` 只在開發環境（`import.meta.env.DEV`）生效；
 * 正式打包時 DEV 是常數 false，整段（含參數名稱）都會被打包器剔除，網址帶什麼都一律用預設資料夾。
 */
export function srpgBaseUrl(): string {
  const def = artUrl('srpg/');
  return import.meta.env.DEV && typeof location !== 'undefined' ? resolveSrpgBase(location.search, def, true) : def;
}

export function preloadBoardArt(): void {
  if (boardArtRequested || typeof Image === 'undefined') return;
  boardArtRequested = true;
  const load = (file: string, key: keyof typeof boardArt): void => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (img.naturalWidth <= 0) return;
      boardArt[key] = img;
      if (key !== 'grain') legacyArtVersion += 1;
      emitBoardArtReady();
    };
    img.src = artUrl(file);
  };
  load(ART_FILES.sealGrain, 'grain');
  load(ART_FILES.obstacleMountain, 'mountain');
  load(ART_FILES.obstacleWall, 'wall');

  // SRPG 圖塊與單位精靈（每張各自載入、各自退回）；高 DPR 螢幕另外載 @2x
  srpgArt.onChange(emitBoardArtReady);
  srpgArt.preload({
    baseUrl: srpgBaseUrl(),
    hiDpi: (globalThis.devicePixelRatio || 1) >= 1.5,
    createImage: () => new Image(),
  });
}

function drawLegacyObstacle(ctx: CanvasRenderingContext2D, x: number, y: number, cell: number, pal: Palette): void {
  const kind = obstacleKind(x, y);
  const img = kind === 'mountain' ? boardArt.mountain : boardArt.wall;
  if (img) {
    const pad = cell * 0.08;
    ctx.drawImage(img, x * cell + pad, y * cell + pad, cell - pad * 2, cell - pad * 2);
    return;
  }
  if (kind === 'mountain') drawMountain(ctx, x * cell, y * cell, cell, pal);
  else drawWall(ctx, x * cell, y * cell, cell, pal);
}

/** Canvas 的 font 字串要的是實際字型名稱，不能放 var()：JetBrains Mono 載入前先用等寬備援 */
function getComputedFontMono(): string {
  return '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';
}

// ───────────────────────── 地形層 ─────────────────────────

/** 程式畫的沙盤底（缺圖塊時用）：棋盤格的淡明暗、幾粒沙（沙色底已先鋪滿） */
function drawSandCell(ctx: CanvasRenderingContext2D, x: number, y: number, cell: number, pal: Palette): void {
  if ((x + y) % 2 === 0) {
    ctx.fillStyle = withAlpha(pal.xuan, 0.18);
    ctx.fillRect(x * cell, y * cell, cell, cell);
  }
  ctx.fillStyle = withAlpha(pal.bronze, 0.22);
  for (let k = 0; k < 3; k += 1) {
    const sx = x * cell + cellHash(x, y, k * 2 + 1) * cell;
    const sy = y * cell + cellHash(x, y, k * 2 + 2) * cell;
    ctx.fillRect(sx, sy, 1.2, 1.2);
  }
}

/** 畫整個地形層（圖塊或退回的沙盤、格線、座標刻度）。回傳是否有用到任何 SRPG 圖塊 */
function drawTerrain(ctx: CanvasRenderingContext2D, board: BoardSpec, cell: number, pal: Palette, art: ArtLookup): boolean {
  const { width, height, headroom } = boardCanvasSize(board, cell);
  const plan = planTerrain(board);
  ctx.fillStyle = pal.sand;
  ctx.fillRect(0, 0, width, height);
  // 以下全部用「棋盤座標」（第 0 列從 y = 0 開始）；上方緩衝區是 y < 0
  ctx.save();
  ctx.translate(0, headroom);

  // 上方緩衝：把第 0 列的草地往上延伸（只露出圖塊靠下的那一段），兵將溢出格子時背景是草地而不是留白
  for (let x = 0; x < board.width; x += 1) {
    const strip = art.get(grassTileFile(x, -1));
    if (!strip) continue;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x * cell, -headroom, cell + 0.5, headroom + 0.5);
    ctx.clip();
    ctx.drawImage(strip, x * cell, -cell, cell + 0.5, cell + 0.5);
    ctx.restore();
  }

  const tiled = new Uint8Array(board.width * board.height);
  let usedArt = false;
  for (let y = 0; y < board.height; y += 1) {
    for (let x = 0; x < board.width; x += 1) {
      const terrain = plan.at(x, y);
      // 障礙物：依序嘗試（水域是 tile-water-<遮罩> → tile-water → 程式繪製）；一般格是草地
      const files = terrain ? terrain.files : [grassTileFile(x, y)];
      let tile: CanvasImageSource | null = null;
      let usedFile = '';
      for (const f of files) {
        tile = art.get(f);
        if (tile) {
          usedFile = f;
          break;
        }
      }
      if (tile) {
        // 多蓋 0.5px，避免縮放後格與格之間透出縫
        ctx.drawImage(tile, x * cell, y * cell, cell + 0.5, cell + 0.5);
        tiled[y * board.width + x] = 1;
        usedArt = true;
        // 斜角內角：只有真的用了「有遮罩的那張圖」才補（退回孤立水塘時四周沒有相連的水）
        if (terrain && terrain.kind === 'water' && usedFile === terrain.files[0]) {
          for (const corner of terrain.corners) {
            const r = cornerFillRect(corner);
            ctx.fillStyle = WATER_FILL_COLOR;
            ctx.fillRect(x * cell + r.x * cell, y * cell + r.y * cell, r.size * cell + 0.5, r.size * cell + 0.5);
          }
        }
      } else {
        drawSandCell(ctx, x, y, cell, pal);
        if (terrain) drawLegacyObstacle(ctx, x, y, cell, pal);
      }
    }
  }

  // 格線：整張都沒有圖塊時維持舊版的沙盤淡格線；有圖塊的格子只留很淡的描線（相連的水域不切開）
  ctx.lineWidth = 1;
  if (!usedArt) {
    ctx.strokeStyle = withAlpha(pal.bronze, 0.32);
    for (let x = 0; x <= board.width; x += 1) {
      ctx.beginPath();
      ctx.moveTo(x * cell + 0.5, 0);
      ctx.lineTo(x * cell + 0.5, board.height * cell);
      ctx.stroke();
    }
    for (let y = 0; y <= board.height; y += 1) {
      ctx.beginPath();
      ctx.moveTo(0, y * cell + 0.5);
      ctx.lineTo(width, y * cell + 0.5);
      ctx.stroke();
    }
  } else {
    for (const withArt of [true, false]) {
      ctx.strokeStyle = withArt ? withAlpha(pal.ink, 0.12) : withAlpha(pal.bronze, 0.32);
      ctx.beginPath();
      for (let y = 0; y < board.height; y += 1) {
        for (let x = 0; x < board.width; x += 1) {
          if ((tiled[y * board.width + x] === 1) !== withArt) continue;
          const x0 = x * cell + 0.5;
          const y0 = y * cell + 0.5;
          if (!plan.joinedWater(x, y, x, y - 1)) {
            ctx.moveTo(x0, y0);
            ctx.lineTo(x0 + cell, y0);
          }
          if (!plan.joinedWater(x, y, x + 1, y)) {
            ctx.moveTo(x0 + cell, y0);
            ctx.lineTo(x0 + cell, y0 + cell);
          }
          if (!plan.joinedWater(x, y, x, y + 1)) {
            ctx.moveTo(x0 + cell, y0 + cell);
            ctx.lineTo(x0, y0 + cell);
          }
          if (!plan.joinedWater(x, y, x - 1, y)) {
            ctx.moveTo(x0, y0 + cell);
            ctx.lineTo(x0, y0);
          }
        }
      }
      ctx.stroke();
    }
  }

  // 座標刻度（幫學生對 moveTo 的座標）；壓在圖塊上時加一圈淡色描邊才讀得清楚
  ctx.font = `${Math.max(9, Math.floor(cell * 0.2))}px ${getComputedFontMono()}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.lineJoin = 'round';
  const tick = (text: string, tx: number, ty: number): void => {
    if (usedArt) {
      ctx.lineWidth = 3;
      ctx.strokeStyle = withAlpha(pal.paper, 0.85);
      ctx.strokeText(text, tx, ty);
    }
    ctx.fillStyle = withAlpha(pal.ink, usedArt ? 0.85 : 0.62);
    ctx.fillText(text, tx, ty);
  };
  for (let x = 0; x < board.width; x += 1) tick(String(x), x * cell + 3, 2);
  for (let y = 1; y < board.height; y += 1) tick(String(y), 3, y * cell + 2);
  ctx.restore();
  return usedArt;
}

interface TerrainLayer {
  canvas: HTMLCanvasElement;
  board: BoardSpec;
  cell: number;
  dpr: number;
  /** 只有「地形圖塊（tile-*）」載好才會變；單位精靈載入不影響地形快取 */
  terrainVersion: number;
  legacyVersion: number;
  pal: Palette;
  art: ArtLookup;
}
const terrainLayers = new WeakMap<object, TerrainLayer>();

/**
 * 地形（圖塊＋格線＋刻度）每一幀都一樣：畫到離屏畫布快取起來，每幀只貼一張圖。
 * 棋盤、格寬、DPR、色票、任何一張地形圖塊載好（地形版本號）改變時才重畫；單位精靈載好不會重畫地形。沒有 document（Node 測試）就直接畫。
 */
function paintTerrain(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, board: BoardSpec, cell: number, dpr: number, pal: Palette, art: ArtLookup): void {
  if (typeof document === 'undefined') {
    drawTerrain(ctx, board, cell, pal, art);
    return;
  }
  let layer = terrainLayers.get(canvas);
  const stale =
    !layer ||
    layer.board !== board ||
    layer.cell !== cell ||
    layer.dpr !== dpr ||
    layer.terrainVersion !== art.terrainVersion ||
    layer.legacyVersion !== legacyArtVersion ||
    layer.pal !== pal ||
    layer.art !== art ||
    layer.canvas.width !== canvas.width ||
    layer.canvas.height !== canvas.height;
  if (stale) {
    const off = layer?.canvas ?? document.createElement('canvas');
    off.width = canvas.width;
    off.height = canvas.height;
    const octx = off.getContext('2d');
    if (!octx) {
      drawTerrain(ctx, board, cell, pal, art);
      return;
    }
    octx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawTerrain(octx, board, cell, pal, art);
    layer = { canvas: off, board, cell, dpr, terrainVersion: art.terrainVersion, legacyVersion: legacyArtVersion, pal, art };
    terrainLayers.set(canvas, layer);
  }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage((layer as TerrainLayer).canvas, 0, 0);
  ctx.restore();
}

// ───────────────────────── 單位層 ─────────────────────────

function drawSeal(ctx: CanvasRenderingContext2D, u: UnitState, alive: boolean, cx: number, cy: number, cell: number, pal: Palette): void {
  const r = cell * 0.38;
  const player = u.team === 'player';
  const body = alive ? (player ? pal.azurite : pal.ochre) : pal.sandDeep;
  const face = alive ? (player ? pal.xuan : pal.ink) : pal.ink;
  // 落影
  ctx.fillStyle = withAlpha(pal.ink, 0.22);
  ctx.beginPath();
  ctx.ellipse(cx + cell * 0.03, cy + cell * 0.07, r, r * 0.94, 0, 0, Math.PI * 2);
  ctx.fill();
  // 印身
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  // 印泥顆粒（有美術圖時疊上，做出蓋印的不均勻感）
  if (boardArt.grain) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.globalAlpha *= 0.55;
    ctx.drawImage(boardArt.grain, cx - r, cy - r, r * 2, r * 2);
    ctx.restore();
  }
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = Math.max(1.5, cell * 0.05);
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  // 內圈（印章的邊）
  ctx.strokeStyle = withAlpha(face, 0.85);
  ctx.lineWidth = Math.max(1, cell * 0.03);
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.82, 0, Math.PI * 2);
  ctx.stroke();
  // 楷書大字
  ctx.fillStyle = face;
  ctx.font = `bold ${Math.round(cell * 0.46)}px ${KAI_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(unitGlyph(u), cx, cy + cell * 0.02);
}

/** 血條：外框（墨）→ 失去的血量是淡底 → 剩餘血量是陣營實色（我方石青、敵方赭黃）；剩 40% 以下改朱砂示警 */
function drawHpBar(ctx: CanvasRenderingContext2D, left: number, top: number, cell: number, ratio: number, team: 'player' | 'enemy', pal: Palette, bottomGap: number, inset = 0): void {
  // inset：左邊讓給兵種徽記的寬度；血條在剩下的寬度裡置中（沒有徽記時 inset 為 0，血條就是 0.7 格寬、置中）
  const avail = cell - inset;
  const bw = Math.min(cell * 0.7, avail - 4);
  const bh = Math.max(3, cell * 0.08);
  const bx = left + inset + (avail - bw) / 2;
  const by = top + cell - bh - bottomGap;
  const r = Math.max(0, Math.min(1, ratio));
  const teamColor = team === 'player' ? pal.azurite : pal.ochre;
  ctx.fillStyle = withAlpha(pal.ink, 0.6);
  ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
  ctx.fillStyle = withAlpha(pal.xuan, 0.4);
  ctx.fillRect(bx, by, bw, bh);
  ctx.fillStyle = r > 0.4 ? teamColor : pal.cinnabar;
  ctx.fillRect(bx, by, bw * r, bh);
}

/** 兵種徽記的半徑（格寬的 14%，至少 6px）；畫在格子左下角（頭盔在上方，不會被蓋到） */
export function badgeRadius(cell: number): number {
  return Math.max(6, cell * 0.14);
}

/** 角落的小印章徽記：寫楷書的兵種字（騎、弓、步、盾、賊）；缺精靈時不畫（印璽本身就有字）。位置：格子左下角，和血條同一排 */
function drawBadge(ctx: CanvasRenderingContext2D, u: UnitState, left: number, top: number, cell: number, pal: Palette): void {
  const r = badgeRadius(cell);
  const cx = left + r + 1;
  const cy = top + cell - r - 1;
  const player = u.team === 'player';
  ctx.fillStyle = player ? pal.azurite : pal.ochre;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = Math.max(1, cell * 0.03);
  ctx.stroke();
  ctx.fillStyle = player ? pal.xuan : pal.ink;
  ctx.font = `bold ${Math.round(r * 1.3)}px ${KAI_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(unitGlyph(u), cx, cy + r * 0.06);
}

let scratch: HTMLCanvasElement | null = null;
/** 受擊閃白用：把精靈的輪廓填成白色（只填有像素的地方）。沒有 document 時回 null（不閃） */
function whiteSilhouette(img: CanvasImageSource, size: number): CanvasImageSource | null {
  if (typeof document === 'undefined') return null;
  scratch ??= document.createElement('canvas');
  if (scratch.width !== size || scratch.height !== size) {
    scratch.width = size;
    scratch.height = size;
  }
  const c = scratch.getContext('2d');
  if (!c) return null;
  c.globalCompositeOperation = 'source-over';
  c.clearRect(0, 0, size, size);
  c.drawImage(img, 0, 0, size, size);
  c.globalCompositeOperation = 'source-atop';
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, size, size);
  c.globalCompositeOperation = 'source-over';
  return scratch;
}

interface UnitDrawEnv {
  cell: number;
  dpr: number;
  pal: Palette;
  art: ArtLookup;
  acting: boolean;
  selected: boolean;
}

/** 腳底在畫布底部往上 6px（規格：64px 畫布 → 58/64） */
const FOOT_RATIO = 58 / 64;
/** 精靈畫成格高的 1.15 倍（比格子大，往上溢出；上方緩衝見 BOARD_HEADROOM） */
export const SPRITE_SCALE = 1.15;
/** 腳底落在格子上緣往下多少（格高比例）：貼近格子底部，留一點空間給血條 */
export const FOOT_Y = 0.92;

/** 精靈的繪製範圍（相對於格子左上角）：水平置中、腳底落在 FOOT_Y；size 是邊長 */
export function spriteBox(cell: number): { size: number; dx: number; dy: number; footY: number } {
  const size = cell * SPRITE_SCALE;
  return { size, dx: (cell - size) / 2, dy: cell * FOOT_Y - size * FOOT_RATIO, footY: cell * FOOT_Y };
}

function drawUnit(ctx: CanvasRenderingContext2D, u: UnitState, v: UnitVisual, env: UnitDrawEnv): void {
  const { cell, pal, art } = env;
  const left = (v.x + v.offX) * cell;
  const top = (v.y + v.offY + v.sink) * cell;
  const hop = v.hop * cell;
  const idleFile = unitSpriteFile(u, 'idle');
  const attackFile = v.pose === 'attack' ? unitSpriteFile(u, 'attack') : null;
  // 缺哪張退哪張：attack 圖缺就用 idle，兩張都缺（或這個兵種沒有這個陣營的版本）才退回印璽
  const sprite = (attackFile ? art.get(attackFile) : null) ?? (idleFile ? art.get(idleFile) : null);

  ctx.save();
  ctx.globalAlpha = v.alpha;
  if (sprite) {
    const box = spriteBox(cell);
    const footY = top + box.footY;
    const cx = left + cell / 2;
    // 行動者光圈／選取圈：踩在腳下的橢圓
    if ((env.acting && v.alive) || env.selected) {
      ctx.save();
      ctx.globalAlpha = 1;
      if (env.acting && v.alive) {
        ctx.strokeStyle = pal.gold;
        ctx.lineWidth = Math.max(2.5, cell * 0.06);
        ctx.beginPath();
        ctx.ellipse(cx, footY, cell * 0.36, cell * 0.12, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = pal.ink;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(cx, footY, cell * 0.36 + Math.max(1.5, cell * 0.035), cell * 0.12 + Math.max(1.5, cell * 0.035), 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (env.selected) {
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = pal.ink;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(cx, footY, cell * 0.42, cell * 0.16, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
    // 落影（跳起時留在地上）
    ctx.fillStyle = withAlpha(pal.ink, 0.25);
    ctx.beginPath();
    ctx.ellipse(cx, footY, cell * (0.24 - v.hop * 0.4), cell * 0.07, 0, 0, Math.PI * 2);
    ctx.fill();
    // 精靈：以格子水平中心為軸，面向左就水平翻轉
    ctx.save();
    ctx.translate(cx, top - hop);
    if (v.facing < 0) ctx.scale(-1, 1);
    ctx.drawImage(sprite, -box.size / 2, box.dy, box.size, box.size);
    if (v.flash > 0) {
      const white = whiteSilhouette(sprite, Math.max(8, Math.round(box.size * env.dpr)));
      if (white) {
        ctx.globalAlpha = v.alpha * Math.min(1, v.flash) * 0.9;
        ctx.drawImage(white, -box.size / 2, box.dy, box.size, box.size);
      }
    }
    ctx.restore();
    drawBadge(ctx, u, left, top, cell, pal);
  } else {
    const cx = left + cell / 2;
    const cy = top + cell / 2 - hop;
    const r = cell * 0.38;
    if (env.acting && v.alive) {
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = pal.gold;
      ctx.lineWidth = Math.max(2.5, cell * 0.07);
      ctx.beginPath();
      ctx.arc(cx, cy, r + cell * 0.1, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = pal.ink;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, r + cell * 0.1 + Math.max(1.5, cell * 0.035), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (env.selected) {
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = pal.ink;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, r + cell * 0.14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    drawSeal(ctx, u, v.alive, cx, cy, cell, pal);
    if (v.flash > 0) {
      ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(1, v.flash) * 0.75})`;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (v.alive) drawHpBar(ctx, left, top, cell, u.maxHp > 0 ? v.hp / u.maxHp : 0, u.team, pal, sprite ? 1 : 3, sprite ? badgeRadius(cell) * 2 + 3 : 0);
  ctx.restore();
}

export interface FloaterLayout {
  /** 主數字字級 */
  size: number;
  /** 「暴擊」字級（沒暴擊時 0） */
  critSize: number;
  /** 彈出時的放大倍率（1.35 → 1） */
  pop: number;
  /** 文字基線的 y（canvas 座標，含上方緩衝）；已夾住下限，整段字（含暴擊字樣與放大）都在 canvas 內 */
  ty: number;
  /** 基線不能比這個更小（再往上字就會超出 canvas 上緣） */
  minTy: number;
}

/**
 * 浮字的位置（純函式）：從單位頭上彈出、往上浮到定位。第 0 列的單位頭上沒有空間時，
 * 基線會被夾在 minTy 以下，整段字（暴擊更高，還有彈出時的放大）都留在 canvas 內，不會被切掉。
 * unitY 是單位所在列（棋盤座標）、headroom 是上方緩衝的像素高度。
 */
export function floaterLayout(cell: number, headroom: number, unitY: number, progress: number, crit: boolean): FloaterLayout {
  const rise = easeOut(Math.min(1, Math.max(0, progress)));
  const pop = 1 + 0.35 * (1 - Math.min(1, progress * 3));
  const size = Math.floor(cell * (crit ? 0.46 : 0.38));
  const critSize = crit ? Math.max(10, Math.floor(size * 0.55)) : 0;
  // 字頭到基線的距離：主數字約 0.9 個字級；暴擊字樣在基線上方 0.95 個字級，再加它自己的字高；外加描邊的一半
  const extent = (crit ? size * 0.95 + critSize * 0.9 : size * 0.9) + 2;
  const minTy = pop * extent;
  const wanted = headroom + unitY * cell + cell * 0.3 + cell * 0.28 * (1 - rise);
  return { size, critSize, pop, ty: Math.max(wanted, minTy), minTy };
}

/** 傷害浮字（朱砂楷書加淡色描邊，在草地上也看得清楚）：從頭上彈出、往上浮到定位後停住；暴擊更大並加「暴擊」字樣 */
function drawFloaters(ctx: CanvasRenderingContext2D, units: readonly UnitState[], floaters: readonly Floater[], cell: number, headroom: number, pal: Palette): void {
  for (const f of floaters) {
    const u = units.find((x) => x.id === f.unitId);
    if (!u) continue;
    const L = floaterLayout(cell, headroom, u.y, f.progress, f.crit);
    const tx = u.x * cell + cell / 2;
    ctx.save();
    ctx.translate(tx, L.ty);
    ctx.scale(L.pop, L.pop);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = pal.paper;
    ctx.fillStyle = pal.cinnabar;
    ctx.font = `bold ${L.size}px ${KAI_FONT}`;
    const text = `-${f.amount}`;
    ctx.strokeText(text, 0, 0);
    ctx.fillText(text, 0, 0);
    if (f.crit) {
      ctx.font = `bold ${L.critSize}px ${KAI_FONT}`;
      ctx.strokeText('暴擊', 0, -L.size * 0.95);
      ctx.fillText('暴擊', 0, -L.size * 0.95);
    }
    ctx.restore();
  }
}

export function drawBoard(canvas: HTMLCanvasElement, opts: BoardDrawOptions): void {
  const { board, units, actingUnitId, damage, cell, selectedUnitId, hoverCell, visuals, floaters } = opts;
  const art = opts.art ?? srpgArt;
  const pal = readPalette();
  const dpr = Math.max(1, Math.min(2, globalThis.devicePixelRatio || 1));
  // canvas 比棋盤多出上方一段緩衝（兵將往上溢出、浮字用）；棋盤第 0 列從 headroom 開始
  const { width, height, headroom } = boardCanvasSize(board, cell);
  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }
  // 繪圖尺寸固定，顯示尺寸交給 CSS（max-width:100% 時會等比縮小；點擊座標用比例換算，見 board-geometry.ts）
  const cssW = `${width}px`;
  if (canvas.style.width !== cssW) canvas.style.width = cssW;
  const ratio = `${width} / ${height}`;
  if (canvas.style.aspectRatio !== ratio) canvas.style.aspectRatio = ratio;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  paintTerrain(canvas, ctx, board, cell, dpr, pal, art);

  // 以下用棋盤座標（第 0 列從 y = 0 開始），整體往下平移 headroom
  ctx.save();
  ctx.translate(0, headroom);
  if (hoverCell && hoverCell.x >= 0 && hoverCell.y >= 0 && hoverCell.x < board.width && hoverCell.y < board.height) {
    ctx.fillStyle = withAlpha(pal.gold, 0.14);
    ctx.fillRect(hoverCell.x * cell, hoverCell.y * cell, cell, cell);
    ctx.strokeStyle = withAlpha(pal.gold, 0.9);
    ctx.lineWidth = 2;
    ctx.strokeRect(hoverCell.x * cell + 1, hoverCell.y * cell + 1, cell - 2, cell - 2);
  }

  // 倒下的單位先畫（淡化殘影），活著的後畫；同一類由上往下畫，下面的人蓋住上面的人
  const drawn = units.map((u) => ({ u, v: visuals?.get(u.id) ?? staticVisual(u, units) }));
  drawn.sort((a, b) => Number(a.v.alive) - Number(b.v.alive) || a.v.y - b.v.y);
  for (const { u, v } of drawn) {
    drawUnit(ctx, u, v, { cell, dpr, pal, art, acting: u.id === actingUnitId && u.alive, selected: u.id === selectedUnitId });
  }
  ctx.restore();

  drawFloaters(ctx, units, floaters ?? staticFloaters(damage), cell, headroom, pal);
}
