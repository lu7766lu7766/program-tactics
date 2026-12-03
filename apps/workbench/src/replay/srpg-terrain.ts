/**
 * SRPG 地形規劃（純函式、無 DOM）：規格見 docs/srpg-art-spec.md 第 6 節「連續水域自動接邊」。
 *
 *  1. 障礙格依「上下左右相鄰」分成連通塊；同一塊用同一種地形（mountain／water／wall／forest）。
 *     種類由「該塊座標最小的那一格」（先比 y 再比 x，也就是由上到下、由左到右第一格）的雜湊決定，固定、可重現。
 *     單格的障礙物就是只有一格的塊，種類與舊版「每格自己雜湊」完全相同（現有關卡的地形選擇不變）。
 *  2. 水域依四鄰算遮罩：上 1、右 2、下 4、左 8（鄰格也是水就加上該值），選 `tile-water-<mask>.webp`。
 *     缺圖時先退回 `tile-water.webp`（孤立水塘），再缺就退回程式繪製（呼叫端處理）。
 *  3. 斜角內角：16 張圖只看上下左右，3×3 的湖在四格交會處會留下草地小島。
 *     某個角的兩個相鄰方向都是水、而且斜角那一格也是水，就要在該角用水色填平那個缺口。
 */

import type { BoardSpec } from '@pt/contracts';
import { WATER_FALLBACK_FILE, obstacleKindAt, waterTileFile, type ObstacleKind } from './srpg-art';

export type { ObstacleKind };

export const MASK_UP = 1;
export const MASK_RIGHT = 2;
export const MASK_DOWN = 4;
export const MASK_LEFT = 8;

export type Corner = 'tr' | 'br' | 'bl' | 'tl';

export interface ObstacleGroup {
  /** 這一塊座標最小的格子（先比 y 再比 x） */
  anchor: { x: number; y: number };
  kind: ObstacleKind;
  cells: { x: number; y: number }[];
}

const keyOf = (board: { width: number }, x: number, y: number): number => y * board.width + x;

/** 障礙格依上下左右相鄰分組；結果依 anchor 由上到下、由左到右排序（固定順序，方便測試） */
export function obstacleGroups(board: Pick<BoardSpec, 'width' | 'height' | 'obstacles'>): ObstacleGroup[] {
  const inside = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < board.width && y < board.height;
  const blocked = new Set<number>();
  for (const o of board.obstacles) if (inside(o.x, o.y)) blocked.add(keyOf(board, o.x, o.y));
  const seen = new Set<number>();
  const groups: ObstacleGroup[] = [];
  for (let y = 0; y < board.height; y += 1) {
    for (let x = 0; x < board.width; x += 1) {
      const k = keyOf(board, x, y);
      if (!blocked.has(k) || seen.has(k)) continue;
      // 由上到下、由左到右掃描時，第一次遇到的格子就是這一塊座標最小的格子
      const cells: { x: number; y: number }[] = [];
      const stack = [{ x, y }];
      seen.add(k);
      while (stack.length > 0) {
        const c = stack.pop() as { x: number; y: number };
        cells.push(c);
        for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) {
          const nx = c.x + dx;
          const ny = c.y + dy;
          const nk = keyOf(board, nx, ny);
          if (inside(nx, ny) && blocked.has(nk) && !seen.has(nk)) {
            seen.add(nk);
            stack.push({ x: nx, y: ny });
          }
        }
      }
      cells.sort((a, b) => a.y - b.y || a.x - b.x);
      groups.push({ anchor: { x, y }, kind: obstacleKindAt(x, y), cells });
    }
  }
  return groups;
}

/** 水域四鄰遮罩：isWater(x, y) 回答某格是不是水；上 1、右 2、下 4、左 8 */
export function waterMask(isWater: (x: number, y: number) => boolean, x: number, y: number): number {
  return (isWater(x, y - 1) ? MASK_UP : 0) | (isWater(x + 1, y) ? MASK_RIGHT : 0) | (isWater(x, y + 1) ? MASK_DOWN : 0) | (isWater(x - 1, y) ? MASK_LEFT : 0);
}

/** 需要用水色填平的斜角內角：兩個相鄰方向與斜角那一格都是水 */
export function waterInnerCorners(isWater: (x: number, y: number) => boolean, x: number, y: number): Corner[] {
  const out: Corner[] = [];
  const up = isWater(x, y - 1);
  const right = isWater(x + 1, y);
  const down = isWater(x, y + 1);
  const left = isWater(x - 1, y);
  if (up && right && isWater(x + 1, y - 1)) out.push('tr');
  if (down && right && isWater(x + 1, y + 1)) out.push('br');
  if (down && left && isWater(x - 1, y + 1)) out.push('bl');
  if (up && left && isWater(x - 1, y - 1)) out.push('tl');
  return out;
}

/** 斜角內角的填色：取自 tile-water-15 的水面中心（#67A3BC，整片水面是平塗，缺口周圍 ≥0.4 格外都是這個顏色） */
export const WATER_FILL_COLOR = '#67A3BC';
/** 填補的方塊邊長（格寬的比例）：蓋住缺口的草地、岸線與岸邊的深色漸層，再往外就是平塗水面 */
export const WATER_FILL_SIZE = 0.4;

export interface CellTerrain {
  kind: ObstacleKind;
  /** 水域遮罩（非水域為 0） */
  mask: number;
  /** 依序嘗試的圖塊檔名（第一個是最貼切的，後面是缺圖時的退回） */
  files: string[];
  /** 水域：只有「用到了 tile-water-<mask>」時才需要補斜角內角（退回孤立水塘時不補） */
  corners: Corner[];
}

export interface TerrainPlan {
  groups: ObstacleGroup[];
  /** 這一格是障礙物就回地形資料，否則 null */
  at(x: number, y: number): CellTerrain | null;
  /** 這兩格是不是同一條水域（相鄰且都是水；畫格線時相連的水域不要切開） */
  joinedWater(x1: number, y1: number, x2: number, y2: number): boolean;
}

export function planTerrain(board: Pick<BoardSpec, 'width' | 'height' | 'obstacles'>): TerrainPlan {
  const groups = obstacleGroups(board);
  const kindAt = new Map<number, ObstacleKind>();
  for (const g of groups) for (const c of g.cells) kindAt.set(keyOf(board, c.x, c.y), g.kind);
  const isWater = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < board.width && y < board.height && kindAt.get(keyOf(board, x, y)) === 'water';
  const cache = new Map<number, CellTerrain>();
  return {
    groups,
    at(x, y) {
      const k = keyOf(board, x, y);
      const hit = cache.get(k);
      if (hit) return hit;
      const kind = kindAt.get(k);
      if (!kind) return null;
      const t: CellTerrain =
        kind === 'water'
          ? (() => {
              const mask = waterMask(isWater, x, y);
              return { kind, mask, files: [waterTileFile(mask), WATER_FALLBACK_FILE], corners: waterInnerCorners(isWater, x, y) };
            })()
          : { kind, mask: 0, files: [`tile-${kind}.webp`], corners: [] };
      cache.set(k, t);
      return t;
    },
    joinedWater: (x1, y1, x2, y2) => Math.abs(x1 - x2) + Math.abs(y1 - y2) === 1 && isWater(x1, y1) && isWater(x2, y2),
  };
}

/** 斜角填補方塊的位置與大小（相對於該格左上角，單位：格寬比例） */
export function cornerFillRect(corner: Corner): { x: number; y: number; size: number } {
  const s = WATER_FILL_SIZE;
  return { x: corner === 'tr' || corner === 'br' ? 1 - s : 0, y: corner === 'bl' || corner === 'br' ? 1 - s : 0, size: s };
}
