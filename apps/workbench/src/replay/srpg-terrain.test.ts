/** 連續障礙分組、同一塊同一種地形、水域四鄰遮罩、斜角內角、檔名的逐層退回順序，以及「現有關卡的地形選擇不變」。 */
import type { BoardSpec } from '@pt/contracts';
import { describe, expect, it } from 'vitest';
import { rawLevels } from '../test-support/raw-levels';
import { OBSTACLE_KINDS, obstacleKindAt, obstacleTileFile } from './srpg-art';
import { WATER_FILL_COLOR, WATER_FILL_SIZE, cornerFillRect, obstacleGroups, planTerrain, waterInnerCorners, waterMask } from './srpg-terrain';

type P = [number, number];
const board = (w: number, h: number, cells: P[]): BoardSpec => ({ width: w, height: h, obstacles: cells.map(([x, y]) => ({ x, y })) });

/** 把形狀平移到某個位置，讓「座標最小那一格」雜湊出的種類是 kind（單元測試要的就是那一種地形） */
function placeShape(shape: P[], kind: (typeof OBSTACLE_KINDS)[number], w = 40, h = 40): { cells: P[]; board: BoardSpec } {
  for (let oy = 0; oy < 20; oy += 1) {
    for (let ox = 0; ox < 20; ox += 1) {
      const cells = shape.map(([x, y]): P => [x + ox, y + oy]);
      const a = [...cells].sort((p, q) => p[1] - q[1] || p[0] - q[0])[0] as P;
      if (obstacleKindAt(a[0], a[1]) === kind) return { cells, board: board(w, h, cells) };
    }
  }
  throw new Error('找不到位置');
}

const H_RIVER: P[] = [[0, 0], [1, 0], [2, 0]];
const L_RIVER: P[] = [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2]];
const T_RIVER: P[] = [[0, 0], [1, 0], [2, 0], [1, 1], [1, 2]];
const CROSS: P[] = [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2]];
const LAKE: P[] = [0, 1, 2].flatMap((y) => [0, 1, 2].map((x): P => [x, y]));

const maskAt = (b: BoardSpec, p: P): number => planTerrain(b).at(p[0], p[1])?.mask ?? -1;

describe('障礙格分組：上下左右相鄰屬於同一塊', () => {
  it('相鄰的連成一塊；只有斜角相鄰的是兩塊；沒有障礙就沒有塊', () => {
    expect(obstacleGroups(board(5, 5, []))).toEqual([]);
    const g = obstacleGroups(board(6, 6, [[1, 1], [2, 1], [2, 2], [4, 4], [5, 5]]));
    expect(g.map((x) => x.cells.length)).toEqual([3, 1, 1]);
    expect(g[0]?.cells).toEqual([{ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 2, y: 2 }]);
  });
  it('anchor 是座標最小的格子（先比 y 再比 x），與輸入順序無關', () => {
    const cells: P[] = [[3, 2], [2, 3], [3, 3], [3, 4], [4, 3]];
    const a = obstacleGroups(board(8, 8, cells));
    const b = obstacleGroups(board(8, 8, [...cells].reverse()));
    expect(a).toEqual(b);
    expect(a).toHaveLength(1);
    expect(a[0]?.anchor).toEqual({ x: 3, y: 2 });
  });
  it('超出棋盤的障礙座標被忽略；重複座標只算一格', () => {
    const g = obstacleGroups(board(3, 3, [[1, 1], [1, 1], [9, 9], [-1, 0]]));
    expect(g).toHaveLength(1);
    expect(g[0]?.cells).toEqual([{ x: 1, y: 1 }]);
  });
});

describe('同一塊同一種地形；種類由最小那一格的雜湊決定，固定、可重現', () => {
  it('同一塊裡每一格的地形種類相同，等於 anchor 雜湊出的種類', () => {
    for (const shape of [H_RIVER, L_RIVER, T_RIVER, CROSS, LAKE]) {
      for (const kind of OBSTACLE_KINDS) {
        const { board: b, cells } = placeShape(shape, kind);
        const plan = planTerrain(b);
        expect(plan.groups).toHaveLength(1);
        expect(plan.groups[0]?.kind).toBe(kind);
        for (const [x, y] of cells) expect(plan.at(x, y)?.kind).toBe(kind);
      }
    }
  });
  it('重複算結果一樣（可重現）；非障礙格回 null', () => {
    const { board: b } = placeShape(L_RIVER, 'water');
    const a = planTerrain(b);
    const c = planTerrain(b);
    for (let y = 0; y < b.height; y += 1) for (let x = 0; x < b.width; x += 1) expect(a.at(x, y)).toEqual(c.at(x, y));
    expect(a.at(0, 0)).toBeNull();
  });
  it('不同的塊可以是不同種地形（雜湊四種都會出現）', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 40; i += 1) seen.add(obstacleKindAt(i * 3, i));
    expect(seen.size).toBe(4);
  });
  it('單格障礙物（舊版行為）：種類與圖塊跟舊版「每格自己雜湊」完全一樣', () => {
    for (let y = 0; y < 8; y += 1) {
      for (let x = 0; x < 8; x += 1) {
        const t = planTerrain(board(8, 8, [[x, y]])).at(x, y);
        expect(t?.kind).toBe(obstacleKindAt(x, y));
        // 非水域：圖塊檔名就是舊版的 obstacleTileFile；水域單格遮罩是 0（孤立水塘）
        if (t?.kind === 'water') {
          expect(t.mask).toBe(0);
          expect(t.files).toEqual(['tile-water-0.webp', 'tile-water.webp']);
          expect(obstacleTileFile(x, y)).toBe('tile-water.webp');
        } else {
          expect(t?.files).toEqual([obstacleTileFile(x, y)]);
        }
      }
    }
  });
});

describe('現有關卡（U1–U4）的地形選擇不變', () => {
  const boards: BoardSpec[] = [];
  const walk = (o: unknown): void => {
    if (Array.isArray(o)) o.forEach(walk);
    else if (o && typeof o === 'object') {
      const r = o as Record<string, unknown>;
      if (Array.isArray(r.obstacles) && typeof r.width === 'number') boards.push(r as unknown as BoardSpec);
      Object.values(r).forEach(walk);
    }
  };
  walk(rawLevels.map((l) => ({ ...l, solution: undefined, teacherNotes: undefined })));

  it('找得到 U1–U4 的盤面，而且障礙物全部是單格（沒有相連的）', () => {
    expect(boards.length).toBeGreaterThanOrEqual(8);
    expect(boards.some((b) => b.obstacles.length > 0)).toBe(true);
    for (const b of boards) for (const g of obstacleGroups(b)) expect(g.cells).toHaveLength(1);
  });
  it('每個障礙格的種類、圖塊與舊版逐格雜湊一致；水域遮罩一律是 0（畫面維持水塘）', () => {
    for (const b of boards) {
      const plan = planTerrain(b);
      for (const o of b.obstacles) {
        const t = plan.at(o.x, o.y);
        expect(t?.kind).toBe(obstacleKindAt(o.x, o.y));
        expect(t?.mask).toBe(0);
        expect(t?.corners).toEqual([]);
        expect(t?.files[0]).toBe(t?.kind === 'water' ? 'tile-water-0.webp' : obstacleTileFile(o.x, o.y));
      }
    }
  });
});

describe('水域四鄰遮罩（上 1、右 2、下 4、左 8）', () => {
  it('waterMask：逐方向加總；棋盤外不算水', () => {
    const water = new Set(['1,0', '2,1', '1,2', '0,1']);
    const is = (x: number, y: number): boolean => water.has(`${x},${y}`);
    expect(waterMask(is, 1, 1)).toBe(15);
    expect(waterMask(is, 0, 0)).toBe(2 | 4); // 右 (1,0)、下 (0,1)
    expect(waterMask(() => false, 5, 5)).toBe(0);
  });
  it('單格孤立水塘：0', () => {
    const { board: b, cells } = placeShape([[0, 0]], 'water');
    expect(maskAt(b, cells[0] as P)).toBe(0);
  });
  it('直線（橫河）：左端 2、中間 10、右端 8；直河：上端 4、中間 5、下端 1', () => {
    const h = placeShape(H_RIVER, 'water');
    expect(h.cells.map((c) => maskAt(h.board, c))).toEqual([2, 10, 8]);
    const v = placeShape([[0, 0], [0, 1], [0, 2]], 'water');
    expect(v.cells.map((c) => maskAt(v.board, c))).toEqual([4, 5, 1]);
  });
  it('L 轉角：轉角那格是 上＋右 = 3', () => {
    const { board: b, cells } = placeShape(L_RIVER, 'water');
    expect(cells.map((c) => maskAt(b, c))).toEqual([4, 5, 3, 10, 8]);
  });
  it('T 字：交會那格是 左＋右＋下 = 14', () => {
    const { board: b, cells } = placeShape(T_RIVER, 'water');
    expect(cells.map((c) => maskAt(b, c))).toEqual([2, 14, 8, 5, 1]);
  });
  it('十字：中心是 15，四個端點各 1 個方向', () => {
    const { board: b, cells } = placeShape(CROSS, 'water');
    expect(cells.map((c) => maskAt(b, c))).toEqual([4, 2, 15, 8, 1]);
  });
  it('3×3 湖：6 14 12 / 7 15 13 / 3 11 9', () => {
    const { board: b, cells } = placeShape(LAKE, 'water');
    expect(cells.map((c) => maskAt(b, c))).toEqual([6, 14, 12, 7, 15, 13, 3, 11, 9]);
  });
  it('貼著棋盤邊的水：棋盤外那一邊不算相連', () => {
    const b = board(3, 1, [[0, 0], [1, 0], [2, 0]]);
    // 這個盤面的種類由 (0,0) 雜湊決定；水域才有遮罩，其他種類遮罩固定 0
    const t = planTerrain(b);
    if (obstacleKindAt(0, 0) === 'water') expect([0, 1, 2].map((x) => t.at(x, 0)?.mask)).toEqual([2, 10, 8]);
    else expect([0, 1, 2].map((x) => t.at(x, 0)?.mask)).toEqual([0, 0, 0]);
  });
  it('不是水的連續障礙（山、城牆、密林）沒有遮罩，圖塊就是 tile-<種類>.webp', () => {
    for (const kind of ['mountain', 'wall', 'forest'] as const) {
      const { board: b, cells } = placeShape(L_RIVER, kind);
      for (const [x, y] of cells) {
        const t = planTerrain(b).at(x, y);
        expect(t?.mask).toBe(0);
        expect(t?.files).toEqual([`tile-${kind}.webp`]);
        expect(t?.corners).toEqual([]);
      }
    }
  });
});

describe('水域圖塊的逐層退回順序', () => {
  it('依序是 tile-water-<遮罩> → tile-water.webp（孤立水塘）；再缺就由繪圖層用程式畫', () => {
    const { board: b, cells } = placeShape(L_RIVER, 'water');
    const t = planTerrain(b).at(...(cells[2] as P));
    expect(t?.files).toEqual(['tile-water-3.webp', 'tile-water.webp']);
  });
});

describe('斜角內角：兩個相鄰方向與斜角那一格都是水才補', () => {
  const corners = (shape: P[]): string[][] => {
    const { board: b, cells } = placeShape(shape, 'water');
    return cells.map(([x, y]) => planTerrain(b).at(x, y)?.corners.slice().sort() ?? []);
  };
  it('3×3 湖：中心四個角都補；四邊的中間格補靠湖心的兩個角；四個角落格補靠湖心的一個角', () => {
    expect(corners(LAKE)).toEqual([
      ['br'], ['bl', 'br'], ['bl'],
      ['br', 'tr'], ['bl', 'br', 'tl', 'tr'], ['bl', 'tl'],
      ['tr'], ['tl', 'tr'], ['tl'],
    ]);
  });
  it('2×2 的水塘：每格只補靠中心的那一個角', () => {
    expect(corners([[0, 0], [1, 0], [0, 1], [1, 1]])).toEqual([['br'], ['bl'], ['tr'], ['tl']]);
  });
  it('河道（直線、L、T、十字）沒有斜角相連的水，一個角都不補', () => {
    for (const shape of [H_RIVER, L_RIVER, T_RIVER, CROSS]) for (const c of corners(shape)) expect(c).toEqual([]);
  });
  it('waterInnerCorners：缺斜角那一格就不補（上和右是水、右上不是）', () => {
    const water = new Set(['1,0', '2,1', '1,1']); // (1,1) 的上 (1,0)、右 (2,1)；右上 (2,0) 不是水
    const is = (x: number, y: number): boolean => water.has(`${x},${y}`);
    expect(waterInnerCorners(is, 1, 1)).toEqual([]);
    water.add('2,0');
    expect(waterInnerCorners(is, 1, 1)).toEqual(['tr']);
  });
  it('填補的位置：緊貼該角、邊長是格寬的 0.4；填色是 tile-water-15 水面中心的顏色', () => {
    expect(WATER_FILL_SIZE).toBe(0.4);
    expect(WATER_FILL_COLOR).toBe('#67A3BC');
    expect(cornerFillRect('tl')).toEqual({ x: 0, y: 0, size: 0.4 });
    expect(cornerFillRect('tr')).toEqual({ x: 0.6, y: 0, size: 0.4 });
    expect(cornerFillRect('bl')).toEqual({ x: 0, y: 0.6, size: 0.4 });
    expect(cornerFillRect('br')).toEqual({ x: 0.6, y: 0.6, size: 0.4 });
  });
});

describe('joinedWater：相連的水域畫格線時不切開', () => {
  it('兩格相鄰且都是水才算；斜角、不相鄰、不是水都不算', () => {
    const { board: b, cells } = placeShape(H_RIVER, 'water');
    const plan = planTerrain(b);
    const [a, m, z] = cells as [P, P, P];
    expect(plan.joinedWater(a[0], a[1], m[0], m[1])).toBe(true);
    expect(plan.joinedWater(m[0], m[1], z[0], z[1])).toBe(true);
    expect(plan.joinedWater(a[0], a[1], z[0], z[1])).toBe(false);
    expect(plan.joinedWater(a[0], a[1], a[0] - 1, a[1])).toBe(false);
    expect(plan.joinedWater(a[0], a[1], a[0] + 1, a[1] + 1)).toBe(false);
  });
});
