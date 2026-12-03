import { describe, expect, it } from 'vitest';
import { BOARD_HEADROOM, boardCanvasSize, fitCell, pointToCell } from './board-geometry';
import { obstacleKind, withAlpha } from './board-canvas';

const board = { width: 7, height: 5 };

describe('pointToCell：點擊座標換算（canvas 上方有緩衝區，棋盤可能被 CSS 等比縮小）', () => {
  // 7×5 棋盤、每格 60px：canvas 寬 420、高 (5 + 0.3) × 60 = 318，第 0 列從 y = 18 開始
  const H = 60 * 0.3;
  const rect = { left: 10, top: 20, width: 420, height: 318 };
  it('緩衝區常數：0.3 格高', () => {
    expect(BOARD_HEADROOM).toBe(0.3);
    const s = boardCanvasSize(board, 60);
    expect(s.width).toBe(420);
    expect(s.height).toBeCloseTo(318, 6);
    expect(s.headroom).toBeCloseTo(18, 6);
  });
  it('沒有縮放：點在格子中間（y 要扣掉上方緩衝）', () => {
    expect(pointToCell(board, rect, 10 + 30, 20 + H + 30)).toEqual({ x: 0, y: 0 });
    expect(pointToCell(board, rect, 10 + 60 * 3 + 5, 20 + H + 60 * 2 + 5)).toEqual({ x: 3, y: 2 });
    expect(pointToCell(board, rect, 10 + 419, 20 + 317)).toEqual({ x: 6, y: 4 });
  });
  it('上方緩衝區（兵將往上溢出的那一段）不屬於任何一格：回 null；緩衝區下緣一過就是第 0 列', () => {
    expect(pointToCell(board, rect, 10 + 30, 20 + 5)).toBeNull();
    expect(pointToCell(board, rect, 10 + 30, 20 + H - 0.5)).toBeNull();
    expect(pointToCell(board, rect, 10 + 30, 20 + H + 0.5)).toEqual({ x: 0, y: 0 });
    // 第 0 列與第 1 列的邊界也是從緩衝區下緣起算
    expect(pointToCell(board, rect, 40, 20 + H + 59)).toEqual({ x: 0, y: 0 });
    expect(pointToCell(board, rect, 40, 20 + H + 61)).toEqual({ x: 0, y: 1 });
  });
  it('縮小到 330px 寬（繪圖尺寸 420px）：換算用顯示矩形的比例，結果和沒縮放一樣', () => {
    const k = 330 / 420;
    const small = { left: 16, top: 400, width: 330, height: 318 * k };
    const cellW = 330 / 7;
    const cellH = 60 * k;
    expect(pointToCell(board, small, 16 + cellW * 3.5, 400 + H * k + cellH * 2.5)).toEqual({ x: 3, y: 2 });
    expect(pointToCell(board, small, 16 + cellW * 6.9, 400 + H * k + cellH * 4.9)).toEqual({ x: 6, y: 4 });
    expect(pointToCell(board, small, 16 + cellW * 3.5, 400 + H * k * 0.5)).toBeNull();
  });
  it('格線邊界：左上角屬於這格，右下邊界（等於寬度、高度）已經在棋盤外', () => {
    const r = { left: 0, top: 0, width: 70, height: 53 }; // 每格 10px：緩衝 3px
    expect(pointToCell(board, r, 0, 3)).toEqual({ x: 0, y: 0 });
    expect(pointToCell(board, r, 10, 13)).toEqual({ x: 1, y: 1 });
    expect(pointToCell(board, r, 70, 13)).toBeNull();
    expect(pointToCell(board, r, 10, 53)).toBeNull();
  });
  it('棋盤外與無效的矩形回 null', () => {
    const r = { left: 100, top: 100, width: 70, height: 53 };
    expect(pointToCell(board, r, 99, 120)).toBeNull();
    expect(pointToCell(board, r, 120, 99)).toBeNull();
    expect(pointToCell(board, { ...r, width: 0 }, 100, 100)).toBeNull();
    expect(pointToCell({ width: 0, height: 5 }, r, 100, 100)).toBeNull();
    expect(pointToCell(board, r, Number.NaN, 120)).toBeNull();
  });
});

describe('fitCell：依容器寬度選單格尺寸（高度要把上方緩衝算進去）', () => {
  it('容器窄就縮小、寬就放大，但不小於 28、不大於 72', () => {
    expect(fitCell(board, 330, 340)).toBe(47);
    expect(fitCell(board, 1000, 340)).toBe(64); // 340 / 5.3
    expect(fitCell(board, 100, 340)).toBe(28);
    expect(fitCell(board, 2000, 2000)).toBe(72);
  });
  it('高度受限時：棋盤 5 列加緩衝 0.3 列，剛好塞進 265px 的容器就是 50px 一格', () => {
    expect(fitCell(board, 2000, 265)).toBe(50);
    expect(fitCell(board, 2000, 264)).toBe(49);
  });
});

describe('沙盤繪圖的小工具', () => {
  it('withAlpha 把 #RRGGBB 轉成 rgba；其他格式原樣回傳', () => {
    expect(withAlpha('#C23B22', 0.5)).toBe('rgba(194, 59, 34, 0.5)');
    expect(withAlpha('var(--ink)', 0.5)).toBe('var(--ink)');
  });
  it('障礙物是山或城牆由座標決定（同一格永遠一樣）', () => {
    expect(obstacleKind(3, 1)).toBe(obstacleKind(3, 1));
    const kinds = new Set<string>();
    for (let x = 0; x < 8; x += 1) for (let y = 0; y < 8; y += 1) kinds.add(obstacleKind(x, y));
    expect(kinds).toEqual(new Set(['mountain', 'wall']));
  });
});
