/** drawBoard 的缺圖退回：哪一張圖缺，就只有那一張退回印璽棋子／程式繪製的地形；有圖就用圖。 */
import type { BoardSpec, UnitState } from '@pt/contracts';
import { describe, expect, it, vi } from 'vitest';
import { staticFloaters, type UnitVisual } from './board-anim';
import { FOOT_Y, SPRITE_SCALE, badgeRadius, drawBoard, floaterLayout, spriteBox } from './board-canvas';
import { BOARD_HEADROOM } from './board-geometry';
import { grassTileFile, obstacleKindAt, obstacleTileFile, unitSpriteFile, type ArtLookup } from './srpg-art';
import { WATER_FILL_COLOR } from './srpg-terrain';

/** fill：呼叫當下的 fillStyle（看填色用） */
type Call = { fn: string; args: unknown[]; fill?: unknown };

/** 記錄所有 2D context 呼叫的假畫布（測試環境是 node，沒有 canvas） */
function recorder(): { canvas: HTMLCanvasElement; calls: Call[] } {
  const calls: Call[] = [];
  const ctx = new Proxy({ globalAlpha: 1 } as Record<string, unknown>, {
    get(target, key: string) {
      if (key in target) return target[key];
      return (...args: unknown[]) => {
        calls.push({ fn: key, args, fill: target.fillStyle });
      };
    },
    set(target, key: string, value) {
      target[key] = value;
      return true;
    },
  });
  const canvas = { width: 0, height: 0, style: {} as Record<string, string>, getContext: () => ctx } as unknown as HTMLCanvasElement;
  return { canvas, calls };
}

/** 假的美術來源：has(file) 為真就回一個標記物件，否則回 null */
function fakeArt(has: (file: string) => boolean): ArtLookup {
  const imgs = new Map<string, object>();
  return {
    terrainVersion: 1,
    unitVersion: 1,
    get(file) {
      if (!has(file)) return null;
      let i = imgs.get(file);
      if (!i) {
        i = { file };
        imgs.set(file, i);
      }
      return i as unknown as CanvasImageSource;
    },
  };
}

const board: BoardSpec = { width: 4, height: 3, obstacles: [{ x: 2, y: 1 }] };
const unit = (id: string, team: 'player' | 'enemy', x: number, y: number, hp = 8): UnitState => ({ id, name: id, team, hp, maxHp: 8, atk: 3, range: 1, move: 2, x, y, alive: hp > 0 });
const hero = unit('knight-01', 'player', 0, 0);
const units = [hero, unit('archer-01', 'player', 0, 2), unit('slime-01', 'enemy', 3, 1)];
const opts = { board, units, actingUnitId: null, damage: [], cell: 40 };

/** 單格障礙物實際會貼的圖塊（水域單格是遮罩 0 的孤立水塘） */
const obstacleFile = (x: number, y: number): string => (obstacleKindAt(x, y) === 'water' ? 'tile-water-0.webp' : obstacleTileFile(x, y));
/** 只算「棋盤格」上的圖塊（目的 y >= 0）；上方緩衝區延伸的草地（y < 0）另外算 */
const cellTiles = (calls: Call[]): string[] =>
  calls.filter((c) => c.fn === 'drawImage' && (c.args[2] as number) >= 0 && (c.args[0] as { file?: string }).file?.startsWith('tile-')).map((c) => (c.args[0] as { file: string }).file);
const stripTiles = (calls: Call[]): string[] =>
  calls.filter((c) => c.fn === 'drawImage' && (c.args[2] as number) < 0 && (c.args[0] as { file?: string }).file?.startsWith('tile-')).map((c) => (c.args[0] as { file: string }).file);
const imagesOf = (calls: Call[]): string[] => calls.filter((c) => c.fn === 'drawImage').map((c) => (c.args[0] as { file?: string }).file ?? '(canvas)');
const textsOf = (calls: Call[]): string[] => calls.filter((c) => c.fn === 'fillText').map((c) => String(c.args[0]));
const attackVisual = (): Map<string, UnitVisual> =>
  new Map([['knight-01', { x: 0, y: 0, hp: 8, alive: true, alpha: 1, sink: 0, offX: 0.2, offY: 0, hop: 0, flash: 0, pose: 'attack', facing: 1 }]]);

describe('drawBoard：沒有任何美術圖（完整退回）', () => {
  it('不貼任何圖；每個單位畫成印璽棋子（楷書大字：騎、弓、賊）；座標刻度保留；畫面照常完成', () => {
    const { canvas, calls } = recorder();
    drawBoard(canvas, { ...opts, art: fakeArt(() => false) });
    expect(imagesOf(calls)).toEqual([]);
    const g = textsOf(calls);
    for (const ch of ['騎', '弓', '賊']) expect(g).toContain(ch);
    expect(g).toContain('0');
    expect(g).toContain('3');
    expect(canvas.style.width).toBe('160px');
  });
  it('退回的地形有沙盤底與格線', () => {
    const { canvas, calls } = recorder();
    drawBoard(canvas, { ...opts, art: fakeArt(() => false) });
    expect(calls.some((c) => c.fn === 'fillRect')).toBe(true);
    expect(calls.filter((c) => c.fn === 'stroke').length).toBeGreaterThan(board.width);
  });
});

describe('drawBoard：全部有圖', () => {
  it('每一格貼圖塊、每個單位貼精靈；角落徽記有楷書兵種字', () => {
    const { canvas, calls } = recorder();
    drawBoard(canvas, { ...opts, art: fakeArt(() => true) });
    const imgs = imagesOf(calls);
    expect(cellTiles(calls)).toHaveLength(12);
    expect(stripTiles(calls)).toHaveLength(board.width); // 上方緩衝區：每欄延伸一張草地
    expect(imgs).toContain(obstacleFile(2, 1));
    expect(imgs).toContain(grassTileFile(0, 0));
    expect(imgs.filter((f) => f.startsWith('unit-')).sort()).toEqual(['unit-archer-blue-idle.webp', 'unit-bandit-ochre-idle.webp', 'unit-cavalry-blue-idle.webp']);
    expect(textsOf(calls)).toEqual(expect.arrayContaining(['騎', '弓', '賊']));
  });
  it('敵方單位面向左（水平翻轉），我方面向右', () => {
    const { canvas, calls } = recorder();
    drawBoard(canvas, { ...opts, art: fakeArt(() => true) });
    expect(calls.filter((c) => c.fn === 'scale' && c.args[0] === -1)).toHaveLength(1);
  });
  it('精靈畫成格高的 1.15 倍、水平置中、腳底（畫布底部往上 6px）落在格子底部附近，往上溢出格子', () => {
    expect(SPRITE_SCALE).toBe(1.15);
    const box = spriteBox(40);
    expect(box.size).toBeCloseTo(46, 6);
    expect(box.dx).toBeCloseTo(-3, 6); // 左右各多出 3px
    expect(box.footY).toBeCloseTo(40 * FOOT_Y, 6);
    expect(box.dy + box.size * (58 / 64)).toBeCloseTo(box.footY, 6); // 圖上腳底（58/64 處）正好在 footY
    expect(box.dy).toBeLessThan(0); // 頭頂溢出格子
    expect(-box.dy).toBeLessThan(BOARD_HEADROOM * 40); // 溢出的高度放得進上方緩衝區

    const { canvas, calls } = recorder();
    drawBoard(canvas, { ...opts, units: [hero], art: fakeArt((f) => f.startsWith('unit-')) });
    const sprite = calls.find((c) => c.fn === 'drawImage' && (c.args[0] as { file: string }).file.startsWith('unit-'));
    // 以格子水平中心為原點畫：x = -size/2
    expect(sprite?.args.slice(1)).toEqual([-box.size / 2, box.dy, box.size, box.size]);
    expect(calls.some((c) => c.fn === 'translate' && c.args[0] === 20 && c.args[1] === 0)).toBe(true); // 第 0 列、格寬 40 的水平中心
  });
  it('第 0 列單位的精靈頂端（含走路彈跳）不會超出 canvas 上緣：溢出高度 + 彈跳 ≤ 上方緩衝', () => {
    for (const cell of [24, 28, 40, 48, 64, 72]) {
      const box = spriteBox(cell);
      expect(-box.dy + 0.09 * cell).toBeLessThanOrEqual(BOARD_HEADROOM * cell);
    }
  });
  it('canvas 比棋盤多出上方 0.3 格的緩衝：高度 (列數 + 0.3) × 格寬，aspect-ratio 跟著變；棋盤整體往下平移', () => {
    const { canvas, calls } = recorder();
    drawBoard(canvas, { ...opts, art: fakeArt(() => false) });
    expect(canvas.width).toBe(160);
    expect(canvas.height).toBe(Math.round(3.3 * 40));
    expect(canvas.style.aspectRatio).toBe('160 / 132');
    expect(calls.some((c) => c.fn === 'translate' && c.args[0] === 0 && Math.abs((c.args[1] as number) - 12) < 1e-9)).toBe(true);
  });
  it('兵種徽記在格子左下角（不在上方，不會蓋到頭盔）', () => {
    const { canvas, calls } = recorder();
    drawBoard(canvas, { ...opts, units: [hero], art: fakeArt(() => true) });
    const r = badgeRadius(40);
    const badge = calls.find((c) => c.fn === 'arc' && Math.abs((c.args[2] as number) - r) < 1e-9);
    expect(badge).toBeDefined();
    expect(badge?.args[0]).toBeCloseTo(r + 1, 6); // 靠左
    expect(badge?.args[1]).toBeCloseTo(40 - r - 1, 6); // 靠下
    // 血條讓出徽記的寬度，向右縮
    const bar = calls.find((c) => c.fn === 'fillRect' && Math.abs((c.args[2] as number) - (40 - (r * 2 + 3) - 4)) < 1e-6);
    expect(bar).toBeDefined();
  });
  it('攻擊姿勢：有 attack 圖就用 attack 圖', () => {
    const { canvas, calls } = recorder();
    drawBoard(canvas, { ...opts, units: [hero], visuals: attackVisual(), art: fakeArt(() => true) });
    expect(imagesOf(calls)).toContain('unit-cavalry-blue-attack.webp');
  });
});

describe('drawBoard：缺哪張就只退回哪一張', () => {
  it('只缺騎兵精靈：騎兵退回印璽，弓兵與黃巾賊照樣貼精靈，地形圖塊不受影響', () => {
    const { canvas, calls } = recorder();
    const missing = unitSpriteFile(hero, 'idle');
    drawBoard(canvas, { ...opts, art: fakeArt((f) => f !== missing) });
    const imgs = imagesOf(calls);
    expect(imgs).not.toContain('unit-cavalry-blue-idle.webp');
    expect(imgs).toContain('unit-archer-blue-idle.webp');
    expect(imgs).toContain('unit-bandit-ochre-idle.webp');
    expect(cellTiles(calls)).toHaveLength(12);
    expect(calls.some((c) => c.fn === 'arc')).toBe(true); // 印璽是圓
    expect(textsOf(calls)).toContain('騎');
  });
  it('attack 圖缺：攻擊姿勢退回同兵種的 idle 圖，不是印璽', () => {
    const { canvas, calls } = recorder();
    drawBoard(canvas, { ...opts, units: [hero], visuals: attackVisual(), art: fakeArt((f) => !f.endsWith('-attack.webp')) });
    expect(imagesOf(calls).filter((f) => f.startsWith('unit-'))).toEqual(['unit-cavalry-blue-idle.webp']);
  });
  it('只缺障礙物那張圖塊：那一格退回程式畫的山／城牆，其他格仍貼圖塊', () => {
    const { canvas, calls } = recorder();
    // 水域單格的退回順序是 tile-water-0 → tile-water：兩張都要缺才會退回程式繪製
    const missing = (f: string): boolean => f === obstacleTileFile(2, 1) || f === 'tile-water-0.webp';
    drawBoard(canvas, { ...opts, units: [], art: fakeArt((f) => !missing(f)) });
    expect(cellTiles(calls)).toHaveLength(11);
    expect(cellTiles(calls)).not.toContain(obstacleFile(2, 1));
    expect(calls.filter((c) => c.fn === 'closePath' || c.fn === 'strokeRect').length).toBeGreaterThan(0);
  });
  it('只缺某一張草地：用到那張草地的格子退回沙盤底，其他格仍貼圖', () => {
    const { canvas, calls } = recorder();
    drawBoard(canvas, { ...opts, units: [], art: fakeArt((f) => f !== 'tile-grass-a.webp') });
    let missing = 0;
    for (let y = 0; y < 3; y += 1) for (let x = 0; x < 4; x += 1) if (!(x === 2 && y === 1) && grassTileFile(x, y) === 'tile-grass-a.webp') missing += 1;
    expect(missing).toBeGreaterThan(0);
    expect(cellTiles(calls).filter((f) => f.startsWith('tile-grass'))).toHaveLength(11 - missing);
  });
  it('我方的黃巾賊沒有精靈版本（bandit 只有 ochre）：直接是印璽，不會出錯', () => {
    const { canvas, calls } = recorder();
    drawBoard(canvas, { ...opts, units: [unit('slime-09', 'player', 1, 1)], art: fakeArt(() => true) });
    expect(imagesOf(calls).filter((f) => f.startsWith('unit-'))).toEqual([]);
    expect(textsOf(calls)).toContain('賊');
  });
});

describe('drawBoard：倒下與浮字', () => {
  it('倒下的單位不畫血條；傷害浮字畫出 -N，暴擊多一個「暴擊」', () => {
    const dead = unit('slime-01', 'enemy', 3, 1, 0);
    const { canvas, calls } = recorder();
    drawBoard(canvas, { ...opts, units: [dead], damage: [{ unitId: 'slime-01', amount: 5, crit: true }], art: fakeArt(() => true) });
    const text = textsOf(calls);
    expect(text).toContain('-5');
    expect(text).toContain('暴擊');
    expect(calls.some((c) => c.fn === 'fillRect' && Math.abs((c.args[2] as number) - 40 * 0.7) < 0.01)).toBe(false);
  });
  it('活著的單位有血條：印璽（缺精靈）是 0.7 格寬；有精靈時左邊讓給兵種徽記，寬度縮短', () => {
    const seal = recorder();
    drawBoard(seal.canvas, { ...opts, units: [hero], art: fakeArt(() => false) });
    expect(seal.calls.some((c) => c.fn === 'fillRect' && Math.abs((c.args[2] as number) - 40 * 0.7) < 0.01)).toBe(true);
    const sprite = recorder();
    drawBoard(sprite.canvas, { ...opts, units: [hero], art: fakeArt(() => true) });
    expect(sprite.calls.some((c) => c.fn === 'fillRect' && Math.abs((c.args[2] as number) - 40 * 0.7) < 0.01)).toBe(false);
    expect(sprite.calls.some((c) => c.fn === 'fillRect' && Math.abs((c.args[2] as number) - (40 - badgeRadius(40) * 2 - 3 - 4)) < 0.01)).toBe(true);
  });
  it('有傳 floaters（動畫中）就以它為準；沒傳就依 damage 畫停在定位的浮字', () => {
    const a = recorder();
    drawBoard(a.canvas, { ...opts, floaters: [], damage: [{ unitId: 'slime-01', amount: 5, crit: false }], art: fakeArt(() => false) });
    expect(textsOf(a.calls)).not.toContain('-5');
    const b = recorder();
    drawBoard(b.canvas, { ...opts, damage: [{ unitId: 'slime-01', amount: 5, crit: false }], art: fakeArt(() => false) });
    expect(textsOf(b.calls)).toContain('-5');
    expect(staticFloaters([{ unitId: 'a', amount: 1, crit: false }])[0]?.progress).toBe(1);
  });
});

describe('浮字：第 0 列的暴擊字不會被畫到 canvas 外', () => {
  const headroom = (cell: number): number => BOARD_HEADROOM * cell;
  it('floaterLayout：任何格寬、任何進度，第 0 列的暴擊字最上緣（含彈出時放大）都 ≥ 0', () => {
    for (const cell of [24, 28, 40, 48, 64, 72]) {
      for (const progress of [0, 0.05, 0.1, 0.2, 0.33, 0.5, 0.8, 1]) {
        for (const crit of [true, false]) {
          const L = floaterLayout(cell, headroom(cell), 0, progress, crit);
          const extent = crit ? L.size * 0.95 + L.critSize * 0.9 : L.size * 0.9;
          expect(L.ty - L.pop * extent, `cell=${cell} progress=${progress} crit=${crit}`).toBeGreaterThanOrEqual(0);
          expect(L.ty).toBeGreaterThanOrEqual(L.minTy);
        }
      }
    }
  });
  it('沒有夾限的話第 0 列的暴擊字確實會出界（證明夾限有作用）', () => {
    const cell = 48;
    const L = floaterLayout(cell, headroom(cell), 0, 1, true);
    const natural = headroom(cell) + 0 * cell + cell * 0.3; // 定位後的自然基線
    const extent = L.size * 0.95 + L.critSize * 0.9;
    expect(natural - extent).toBeLessThan(0);
    expect(L.ty).toBeGreaterThan(natural);
  });
  it('下面的列有空間時不夾限：基線就是格子上方 0.3 格的位置，並隨動畫往上浮', () => {
    const cell = 48;
    const settled = floaterLayout(cell, headroom(cell), 3, 1, true);
    expect(settled.ty).toBeCloseTo(headroom(cell) + 3 * cell + cell * 0.3, 6);
    const rising = floaterLayout(cell, headroom(cell), 3, 0.2, false);
    expect(rising.ty).toBeGreaterThan(floaterLayout(cell, headroom(cell), 3, 1, false).ty);
  });
  it('drawBoard 真的畫出第 0 列的暴擊字：文字基線座標不小於 minTy，「暴擊」位在主數字上方且仍在 canvas 內', () => {
    const cell = 40;
    const { canvas, calls } = recorder();
    const front = unit('knight-01', 'player', 1, 0);
    drawBoard(canvas, { ...opts, units: [front], damage: [{ unitId: 'knight-01', amount: 7, crit: true }], art: fakeArt(() => true) });
    const L = floaterLayout(cell, headroom(cell), 0, 1, true);
    const translate = calls.filter((c) => c.fn === 'translate').at(-1);
    expect(translate?.args[0]).toBe(1 * cell + cell / 2);
    expect(translate?.args[1]).toBeCloseTo(L.ty, 6);
    const crit = calls.find((c) => c.fn === 'fillText' && c.args[0] === '暴擊');
    expect(crit?.args[2]).toBeCloseTo(-L.size * 0.95, 6);
    // 暴擊字的最上緣（基線往上一個字高，再乘上最大放大倍率）還在 canvas 內
    expect(L.ty - L.pop * (L.size * 0.95 + L.critSize)).toBeGreaterThanOrEqual(-1);
  });
});

describe('drawBoard：座標刻度、hover 框跟著棋盤一起往下平移（棋盤座標）', () => {
  it('刻度與 hover 都在 translate(0, headroom) 之內畫，刻度仍從格子左上角起算', () => {
    const { canvas, calls } = recorder();
    drawBoard(canvas, { ...opts, units: [], hoverCell: { x: 1, y: 1 }, art: fakeArt(() => true) });
    const idx = (pred: (c: Call) => boolean): number => calls.findIndex(pred);
    const shift = idx((c) => c.fn === 'translate' && c.args[0] === 0 && c.args[1] === 12);
    expect(shift).toBeGreaterThanOrEqual(0);
    // 地形離屏畫布在 document 不存在時直接畫在主畫布：地形內的位移先於刻度文字；x 刻度 y=2、y 刻度 x=3
    const tickX = calls.find((c) => c.fn === 'fillText' && c.args[0] === '2' && c.args[2] === 2);
    expect(tickX?.args[1]).toBe(2 * 40 + 3);
    const tickY = calls.find((c) => c.fn === 'fillText' && c.args[0] === '2' && c.args[1] === 3);
    expect(tickY?.args[2]).toBe(2 * 40 + 2);
    // hover：棋盤座標 (1,1) → 40,40；平移由外層 translate 負責
    const hover = calls.find((c) => c.fn === 'strokeRect');
    expect(hover?.args).toEqual([41, 41, 38, 38]);
  });
});

describe('drawBoard：連續河道自動接邊（tile-water-<遮罩>）與斜角內角填補', () => {
  /** 找一個位置放 3×3 湖，讓座標最小那一格雜湊出「水」 */
  const lakeAt = (): { board: BoardSpec; cells: { x: number; y: number }[] } => {
    for (let oy = 0; oy < 8; oy += 1) {
      for (let ox = 0; ox < 8; ox += 1) {
        if (obstacleKindAt(ox, oy) !== 'water') continue;
        const cells = [0, 1, 2].flatMap((y) => [0, 1, 2].map((x) => ({ x: x + ox, y: y + oy })));
        return { board: { width: ox + 4, height: oy + 4, obstacles: cells }, cells };
      }
    }
    throw new Error('找不到位置');
  };
  const MASKS = [6, 14, 12, 7, 15, 13, 3, 11, 9];
  const fills = (calls: Call[]): Call[] => calls.filter((c) => c.fn === 'fillRect' && c.fill === WATER_FILL_COLOR);

  it('3×3 湖：每格貼對應遮罩的圖塊，並補上 16 個斜角內角（中心 4＋邊中 4×2＋角落 4×1）', () => {
    const { board: b, cells } = lakeAt();
    const { canvas, calls } = recorder();
    drawBoard(canvas, { board: b, units: [], actingUnitId: null, damage: [], cell: 40, art: fakeArt(() => true) });
    const files = cellTiles(calls).filter((f) => f.startsWith('tile-water'));
    expect(files.sort()).toEqual(MASKS.map((m) => `tile-water-${m}.webp`).sort());
    expect(cells).toHaveLength(9);
    const f = fills(calls);
    expect(f).toHaveLength(16);
    // 每個填補方塊都是格寬的 0.4（外加 0.5px 防縫）
    for (const c of f) expect(c.args[2]).toBeCloseTo(40 * 0.4 + 0.5, 6);
  });
  it('缺 tile-water-<遮罩> 但有 tile-water.webp：全部退回孤立水塘，不補斜角（四周沒有相連的水）', () => {
    const { board: b } = lakeAt();
    const { canvas, calls } = recorder();
    drawBoard(canvas, { board: b, units: [], actingUnitId: null, damage: [], cell: 40, art: fakeArt((f) => !/^tile-water-\d+\.webp$/.test(f)) });
    const files = cellTiles(calls).filter((f) => f.startsWith('tile-water'));
    expect(files).toEqual(Array(9).fill('tile-water.webp'));
    expect(fills(calls)).toHaveLength(0);
  });
  it('兩種水域圖都缺：那 9 格退回程式繪製的沙盤與山／城牆，其他格仍貼草地', () => {
    const { board: b } = lakeAt();
    const { canvas, calls } = recorder();
    drawBoard(canvas, { board: b, units: [], actingUnitId: null, damage: [], cell: 40, art: fakeArt((f) => !f.startsWith('tile-water')) });
    expect(cellTiles(calls).filter((f) => f.startsWith('tile-water'))).toEqual([]);
    expect(cellTiles(calls)).toHaveLength(b.width * b.height - 9);
    expect(fills(calls)).toHaveLength(0);
    expect(calls.filter((c) => c.fn === 'closePath' || c.fn === 'strokeRect').length).toBeGreaterThan(0);
  });
  it('只缺中心那張 tile-water-15：中心退回水塘（不補它的 4 個角），其他 8 格照常（12 個角）', () => {
    const { board: b } = lakeAt();
    const { canvas, calls } = recorder();
    drawBoard(canvas, { board: b, units: [], actingUnitId: null, damage: [], cell: 40, art: fakeArt((f) => f !== 'tile-water-15.webp') });
    const files = cellTiles(calls).filter((f) => f.startsWith('tile-water'));
    expect(files.filter((f) => f === 'tile-water.webp')).toHaveLength(1);
    expect(fills(calls)).toHaveLength(12);
  });
  it('相連的水域之間不畫格線（兩格交界處沒有線段），其他邊照畫', () => {
    const { board: b } = lakeAt();
    const { canvas, calls } = recorder();
    drawBoard(canvas, { board: b, units: [], actingUnitId: null, damage: [], cell: 40, art: fakeArt(() => true) });
    // 淡墨描線的 lineTo 數量：湖（3×3）內部相鄰邊 12 條各少畫（每條共用邊兩個格各少 1 次），總線段少 24 條
    const segments = calls.filter((c) => c.fn === 'lineTo').length;
    const full = recorder();
    drawBoard(full.canvas, { board: { ...b, obstacles: [] }, units: [], actingUnitId: null, damage: [], cell: 40, art: fakeArt(() => true) });
    // 全是草地的盤面：每格 4 條邊；有湖的盤面少了 24 條
    expect(full.calls.filter((c) => c.fn === 'lineTo').length - segments).toBe(24);
  });
});

describe('drawBoard：地形快取只依地形圖塊的版本失效，單位圖載入不重畫地形', () => {
  it('單位版本 +1 → 不重畫；地形版本 +1 → 重畫；棋盤或格寬變了也重畫', () => {
    const canvases: { canvas: HTMLCanvasElement; calls: Call[] }[] = [];
    vi.stubGlobal('document', {
      createElement: () => {
        const r = recorder();
        canvases.push(r);
        return r.canvas;
      },
    });
    try {
      let terrainVersion = 1;
      let unitVersion = 1;
      const base = fakeArt(() => true);
      const art: ArtLookup = { get: (f) => base.get(f), get terrainVersion() { return terrainVersion; }, get unitVersion() { return unitVersion; } };
      const main = recorder();
      const tilesDrawnOffscreen = (): number => canvases.reduce((n, c) => n + cellTiles(c.calls).length, 0);
      const draw = (o: Partial<Parameters<typeof drawBoard>[1]> = {}): void => drawBoard(main.canvas, { ...opts, art, ...o });

      draw();
      const first = tilesDrawnOffscreen();
      expect(first).toBe(12);
      draw(); // 什麼都沒變：快取命中
      expect(tilesDrawnOffscreen()).toBe(first);
      unitVersion += 1; // 單位精靈載好了
      draw();
      draw({ hoverCell: { x: 1, y: 0 } });
      expect(tilesDrawnOffscreen()).toBe(first);
      terrainVersion += 1; // 一張圖塊載好了
      draw();
      expect(tilesDrawnOffscreen()).toBe(first * 2);
      draw({ cell: 44 }); // 格寬改變
      expect(tilesDrawnOffscreen()).toBe(first * 3);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
