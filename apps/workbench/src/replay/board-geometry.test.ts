import { describe, expect, it } from 'vitest';
import { fitCell, pointToCell } from './board-geometry';
import { obstacleKind, withAlpha } from './board-canvas';

const board = { width: 7, height: 5 };

describe('pointToCell：點擊座標換算（棋盤可能被 CSS 等比縮小）', () => {
  it('沒有縮放：每格 60px，點在格子中間', () => {
    const rect = { left: 10, top: 20, width: 420, height: 300 };
    expect(pointToCell(board, rect, 10 + 30, 20 + 30)).toEqual({ x: 0, y: 0 });
    expect(pointToCell(board, rect, 10 + 60 * 3 + 5, 20 + 60 * 2 + 5)).toEqual({ x: 3, y: 2 });
    expect(pointToCell(board, rect, 10 + 419, 20 + 299)).toEqual({ x: 6, y: 4 });
  });
  it('縮小到 330px 寬（繪圖尺寸 420px）：換算用顯示矩形的比例，結果和沒縮放一樣', () => {
    const rect = { left: 16, top: 400, width: 330, height: 330 * (300 / 420) };
    const cellW = 330 / 7;
    expect(pointToCell(board, rect, 16 + cellW * 3.5, 400 + (rect.height / 5) * 2.5)).toEqual({ x: 3, y: 2 });
    expect(pointToCell(board, rect, 16 + cellW * 6.9, 400 + (rect.height / 5) * 4.9)).toEqual({ x: 6, y: 4 });
  });
  it('格線邊界：左上角屬於這格，右下邊界（等於寬度）已經在棋盤外', () => {
    const rect = { left: 0, top: 0, width: 70, height: 50 };
    expect(pointToCell(board, rect, 0, 0)).toEqual({ x: 0, y: 0 });
    expect(pointToCell(board, rect, 10, 10)).toEqual({ x: 1, y: 1 });
    expect(pointToCell(board, rect, 70, 10)).toBeNull();
    expect(pointToCell(board, rect, 10, 50)).toBeNull();
  });
  it('棋盤外與無效的矩形回 null', () => {
    const rect = { left: 100, top: 100, width: 70, height: 50 };
    expect(pointToCell(board, rect, 99, 120)).toBeNull();
    expect(pointToCell(board, rect, 120, 99)).toBeNull();
    expect(pointToCell(board, { ...rect, width: 0 }, 100, 100)).toBeNull();
    expect(pointToCell({ width: 0, height: 5 }, rect, 100, 100)).toBeNull();
    expect(pointToCell(board, rect, Number.NaN, 120)).toBeNull();
  });
});

describe('fitCell：依容器寬度選單格尺寸', () => {
  it('容器窄就縮小、寬就放大，但不小於 28、不大於 72', () => {
    expect(fitCell(board, 330, 340)).toBe(47);
    expect(fitCell(board, 1000, 340)).toBe(68);
    expect(fitCell(board, 100, 340)).toBe(28);
    expect(fitCell(board, 2000, 2000)).toBe(72);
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
