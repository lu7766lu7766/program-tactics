/** 棋盤 Canvas 繪製：格線、障礙物、單位（圓形＋名稱第一字＋血條）、行動者光圈、傷害浮字。 */

import type { BoardSpec, UnitState } from '@pt/contracts';
import type { DamageEvent } from './replay-model';

export interface BoardDrawOptions {
  board: BoardSpec;
  units: UnitState[];
  actingUnitId: string | null;
  damage: DamageEvent[];
  /** 單格像素（CSS px） */
  cell: number;
}

const COLORS = {
  grid: '#c9d3e0',
  cellA: '#f6f8fb',
  cellB: '#eef2f8',
  obstacle: '#5b6577',
  player: '#2f6fdb',
  enemy: '#d6453d',
  dead: '#9aa3b2',
  hpBack: '#d9dee7',
  hpFront: '#2e9e5b',
  hpLow: '#e0a21a',
  ring: '#f2b100',
  text: '#16202e',
};

export function boardPixelSize(board: BoardSpec, cell: number): { width: number; height: number } {
  return { width: board.width * cell, height: board.height * cell };
}

/** 依容器大小選單格尺寸 */
export function fitCell(board: BoardSpec, maxW: number, maxH: number, minCell = 24, maxCell = 72): number {
  const c = Math.floor(Math.min(maxW / board.width, maxH / board.height));
  return Math.max(minCell, Math.min(maxCell, c));
}

export function drawBoard(canvas: HTMLCanvasElement, opts: BoardDrawOptions): void {
  const { board, units, actingUnitId, damage, cell } = opts;
  const dpr = Math.max(1, Math.min(2, globalThis.devicePixelRatio || 1));
  const { width, height } = boardPixelSize(board, cell);
  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  for (let y = 0; y < board.height; y += 1) {
    for (let x = 0; x < board.width; x += 1) {
      ctx.fillStyle = (x + y) % 2 === 0 ? COLORS.cellA : COLORS.cellB;
      ctx.fillRect(x * cell, y * cell, cell, cell);
    }
  }
  ctx.strokeStyle = COLORS.grid;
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

  // 座標刻度（小字，幫學生對 moveTo 的座標）
  ctx.fillStyle = '#8a95a8';
  ctx.font = `${Math.max(9, Math.floor(cell * 0.2))}px sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  for (let x = 0; x < board.width; x += 1) ctx.fillText(String(x), x * cell + 3, 2);
  for (let y = 1; y < board.height; y += 1) ctx.fillText(String(y), 3, y * cell + 2);

  ctx.fillStyle = COLORS.obstacle;
  for (const o of board.obstacles) {
    const pad = cell * 0.1;
    ctx.fillRect(o.x * cell + pad, o.y * cell + pad, cell - pad * 2, cell - pad * 2);
  }

  // 死亡的單位先畫（淡化），活著的後畫
  const ordered = [...units].sort((a, b) => Number(a.alive) - Number(b.alive));
  for (const u of ordered) {
    const cx = u.x * cell + cell / 2;
    const cy = u.y * cell + cell / 2;
    const r = cell * 0.34;
    if (u.id === actingUnitId && u.alive) {
      ctx.strokeStyle = COLORS.ring;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = u.alive ? 1 : 0.35;
    ctx.fillStyle = u.alive ? (u.team === 'player' ? COLORS.player : COLORS.enemy) : COLORS.dead;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = `bold ${Math.floor(cell * 0.34)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(u.name.slice(0, 1), cx, cy + 1);
    if (u.alive) {
      const bw = cell * 0.7;
      const bh = Math.max(3, cell * 0.08);
      const bx = cx - bw / 2;
      const by = u.y * cell + cell - bh - 3;
      const ratio = Math.max(0, Math.min(1, u.hp / u.maxHp));
      ctx.fillStyle = COLORS.hpBack;
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = ratio > 0.4 ? COLORS.hpFront : COLORS.hpLow;
      ctx.fillRect(bx, by, bw * ratio, bh);
    }
    ctx.globalAlpha = 1;
  }

  // 傷害浮字
  for (const d of damage) {
    const u = units.find((x) => x.id === d.unitId);
    if (!u) continue;
    ctx.fillStyle = d.crit ? '#b3261e' : COLORS.enemy;
    ctx.font = `bold ${Math.floor(cell * (d.crit ? 0.4 : 0.34))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(`-${d.amount}${d.crit ? '!' : ''}`, u.x * cell + cell / 2, u.y * cell + cell * 0.28);
  }
}
