/**
 * 沙盤 Canvas 繪製：沙色底與淡格線、障礙物（山／城牆的簡筆符號）、單位（圓形印璽＋楷書大字＋血條）、
 * 行動者光圈、傷害浮字。顏色全部來自 :root 的色票（theme/palette.ts）。
 */

import type { BoardSpec, UnitState } from '@pt/contracts';
import { ART_FILES, artUrl } from '../theme/art';
import { KAI_FONT, readPalette, type Palette } from '../theme/palette';
import { unitGlyph } from '../theme/units';
import type { DamageEvent } from './replay-model';

export { fitCell, pointToCell } from './board-geometry';

export interface BoardDrawOptions {
  board: BoardSpec;
  units: UnitState[];
  actingUnitId: string | null;
  damage: DamageEvent[];
  /** 單格像素（CSS px） */
  cell: number;
  /** 點選查看中的單位（畫一圈虛線） */
  selectedUnitId?: string | null;
}

export function boardPixelSize(board: BoardSpec, cell: number): { width: number; height: number } {
  return { width: board.width * cell, height: board.height * cell };
}

/** #RRGGBB + 透明度 → rgba()；不是 6 碼十六進位時原樣回傳 */
export function withAlpha(color: string, alpha: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return color;
  const n = parseInt(m[1] as string, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** 決定性的小亂數（沙粒位置、障礙物種類），同一格永遠長一樣，重播時不會閃 */
function cellHash(x: number, y: number, k = 0): number {
  let h = (x * 374761393 + y * 668265263 + k * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** 這一格的障礙物畫成山還是城牆（只影響外觀） */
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
 * 棋盤美術圖（Hydrogen 的印泥質感、山、城牆）。drawBoard 是同步的，所以啟動時先預載；
 * 圖還沒載到（或不存在、或在 Node 測試環境）就照原本用程式畫的版本。
 */
const boardArt: { grain?: HTMLImageElement; mountain?: HTMLImageElement; wall?: HTMLImageElement } = {};
let boardArtRequested = false;
const boardArtListeners = new Set<() => void>();

/**
 * 訂閱「棋盤圖載好了」：每載好一張圖就呼叫一次回呼，讓畫面重繪一次。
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

export function preloadBoardArt(): void {
  if (boardArtRequested || typeof Image === 'undefined') return;
  boardArtRequested = true;
  const load = (file: string, key: keyof typeof boardArt): void => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (img.naturalWidth <= 0) return;
      boardArt[key] = img;
      for (const cb of [...boardArtListeners]) cb();
    };
    img.src = artUrl(file);
  };
  load(ART_FILES.sealGrain, 'grain');
  load(ART_FILES.obstacleMountain, 'mountain');
  load(ART_FILES.obstacleWall, 'wall');
}

function drawObstacle(ctx: CanvasRenderingContext2D, x: number, y: number, cell: number, pal: Palette): void {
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

function drawSeal(ctx: CanvasRenderingContext2D, u: UnitState, cx: number, cy: number, cell: number, pal: Palette): void {
  const r = cell * 0.38;
  const player = u.team === 'player';
  const body = u.alive ? (player ? pal.azurite : pal.ochre) : pal.sandDeep;
  const face = u.alive ? (player ? pal.xuan : pal.ink) : pal.ink;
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
    ctx.globalAlpha = 0.55;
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

export function drawBoard(canvas: HTMLCanvasElement, opts: BoardDrawOptions): void {
  const { board, units, actingUnitId, damage, cell, selectedUnitId } = opts;
  const pal = readPalette();
  const dpr = Math.max(1, Math.min(2, globalThis.devicePixelRatio || 1));
  const { width, height } = boardPixelSize(board, cell);
  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }
  // 繪圖尺寸固定，顯示尺寸交給 CSS（max-width:100% 時會等比縮小；點擊座標用比例換算，見 board-geometry.ts）
  canvas.style.width = `${width}px`;
  canvas.style.aspectRatio = `${board.width} / ${board.height}`;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  // 沙盤底：沙色，格子之間有極淡的明暗，再撒一點沙粒
  ctx.fillStyle = pal.sand;
  ctx.fillRect(0, 0, width, height);
  for (let y = 0; y < board.height; y += 1) {
    for (let x = 0; x < board.width; x += 1) {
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
  }
  // 淡格線
  ctx.strokeStyle = withAlpha(pal.bronze, 0.32);
  ctx.lineWidth = 1;
  for (let x = 0; x <= board.width; x += 1) {
    ctx.beginPath();
    ctx.moveTo(x * cell + 0.5, 0);
    ctx.lineTo(x * cell + 0.5, height);
    ctx.stroke();
  }
  for (let y = 0; y <= board.height; y += 1) {
    ctx.beginPath();
    ctx.moveTo(0, y * cell + 0.5);
    ctx.lineTo(width, y * cell + 0.5);
    ctx.stroke();
  }

  // 座標刻度（幫學生對 moveTo 的座標）
  ctx.fillStyle = withAlpha(pal.ink, 0.62);
  ctx.font = `${Math.max(9, Math.floor(cell * 0.2))}px ${getComputedFontMono()}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  for (let x = 0; x < board.width; x += 1) ctx.fillText(String(x), x * cell + 3, 2);
  for (let y = 1; y < board.height; y += 1) ctx.fillText(String(y), 3, y * cell + 2);

  for (const o of board.obstacles) drawObstacle(ctx, o.x, o.y, cell, pal);

  // 死亡的單位先畫（淡化），活著的後畫
  const ordered = [...units].sort((a, b) => Number(a.alive) - Number(b.alive));
  for (const u of ordered) {
    const cx = u.x * cell + cell / 2;
    const cy = u.y * cell + cell / 2;
    const r = cell * 0.38;
    if (u.id === actingUnitId && u.alive) {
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
    }
    if (u.id === selectedUnitId) {
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = pal.ink;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, r + cell * 0.14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = u.alive ? 1 : 0.5;
    drawSeal(ctx, u, cx, cy, cell, pal);
    if (u.alive) {
      const bw = cell * 0.7;
      const bh = Math.max(3, cell * 0.08);
      const bx = cx - bw / 2;
      const by = u.y * cell + cell - bh - 3;
      const ratio = Math.max(0, Math.min(1, u.hp / u.maxHp));
      const teamColor = u.team === 'player' ? pal.azurite : pal.ochre;
      // 外框（墨）→ 失去的血量是淡底 → 剩餘血量是陣營實色（我方石青、敵方赭黃）；血量剩 40% 以下改朱砂示警
      ctx.fillStyle = withAlpha(pal.ink, 0.6);
      ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
      ctx.fillStyle = withAlpha(pal.xuan, 0.4);
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = ratio > 0.4 ? teamColor : pal.cinnabar;
      ctx.fillRect(bx, by, bw * ratio, bh);
    }
    ctx.globalAlpha = 1;
  }

  // 傷害浮字（朱砂字加淡色描邊，在沙底上也看得清楚）
  for (const d of damage) {
    const u = units.find((x) => x.id === d.unitId);
    if (!u) continue;
    const size = Math.floor(cell * (d.crit ? 0.42 : 0.36));
    ctx.font = `bold ${size}px ${getComputedFontMono()}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const text = `-${d.amount}${d.crit ? '!' : ''}`;
    const tx = u.x * cell + cell / 2;
    const ty = u.y * cell + cell * 0.3;
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = pal.paper;
    ctx.strokeText(text, tx, ty);
    ctx.fillStyle = pal.cinnabar;
    ctx.fillText(text, tx, ty);
  }
}

/** Canvas 的 font 字串要的是實際字型名稱，不能放 var()：JetBrains Mono 載入前先用等寬備援 */
function getComputedFontMono(): string {
  return '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';
}
