/**
 * 棋盤座標換算（純函式）：棋盤 canvas 會依容器寬度等比縮放（CSS 寬度可能小於繪圖尺寸），
 * 所以點擊座標一律用「點在畫面上的矩形的比例」換成格子，和 canvas 內部像素、devicePixelRatio 都無關。
 */

export interface RectLike {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Cell {
  x: number;
  y: number;
}

/** 螢幕座標 → 格子座標；在棋盤外回 null */
export function pointToCell(board: { width: number; height: number }, rect: RectLike, clientX: number, clientY: number): Cell | null {
  if (rect.width <= 0 || rect.height <= 0 || board.width <= 0 || board.height <= 0) return null;
  const fx = (clientX - rect.left) / rect.width;
  const fy = (clientY - rect.top) / rect.height;
  if (!(fx >= 0 && fx < 1 && fy >= 0 && fy < 1)) return null;
  return { x: Math.floor(fx * board.width), y: Math.floor(fy * board.height) };
}

/** 依容器大小選單格尺寸（CSS px） */
export function fitCell(board: { width: number; height: number }, maxW: number, maxH: number, minCell = 28, maxCell = 72): number {
  const c = Math.floor(Math.min(maxW / board.width, maxH / board.height));
  return Math.max(minCell, Math.min(maxCell, c));
}
