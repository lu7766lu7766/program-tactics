/**
 * 棋盤座標換算（純函式）：棋盤 canvas 會依容器寬度等比縮放（CSS 寬度可能小於繪圖尺寸），
 * 所以點擊座標一律用「點在畫面上的矩形的比例」換成格子，和 canvas 內部像素、devicePixelRatio 都無關。
 */

/**
 * 棋盤上方預留的緩衝（單位：格高）：兵將畫得比格子高（約 1.15 倍、腳底在格子底部附近），往上溢出；
 * 第 0 列的槍尖、頭盔、傷害浮字才不會被畫布上緣切掉。canvas 比棋盤多出這一段，棋盤第 0 列從 `BOARD_HEADROOM * 格寬` 開始。
 */
export const BOARD_HEADROOM = 0.3;

/** canvas 的 CSS 尺寸（含上方緩衝）；棋盤本體從 y = headroom 開始 */
export function boardCanvasSize(board: { width: number; height: number }, cell: number): { width: number; height: number; headroom: number } {
  return { width: board.width * cell, height: (board.height + BOARD_HEADROOM) * cell, headroom: BOARD_HEADROOM * cell };
}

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

/** 螢幕座標 → 格子座標；在棋盤外（含上方緩衝區）回 null。rect 是整個 canvas（含上方緩衝）的顯示矩形 */
export function pointToCell(board: { width: number; height: number }, rect: RectLike, clientX: number, clientY: number): Cell | null {
  if (rect.width <= 0 || rect.height <= 0 || board.width <= 0 || board.height <= 0) return null;
  const fx = (clientX - rect.left) / rect.width;
  // 把 canvas 的比例換成「棋盤的格數」：先乘上總列數（棋盤列數＋緩衝），再扣掉緩衝
  const rowsF = (clientY - rect.top) / rect.height * (board.height + BOARD_HEADROOM) - BOARD_HEADROOM;
  if (!(fx >= 0 && fx < 1 && rowsF >= 0 && rowsF < board.height)) return null;
  return { x: Math.floor(fx * board.width), y: Math.floor(rowsF) };
}

/** 依容器大小選單格尺寸（CSS px）；高度要把上方緩衝算進去 */
export function fitCell(board: { width: number; height: number }, maxW: number, maxH: number, minCell = 28, maxCell = 72): number {
  const c = Math.floor(Math.min(maxW / board.width, maxH / (board.height + BOARD_HEADROOM)));
  return Math.max(minCell, Math.min(maxCell, c));
}
