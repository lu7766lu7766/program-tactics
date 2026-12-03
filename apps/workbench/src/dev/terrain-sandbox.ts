/**
 * 開發專用的戰場測試盤面（網址 `/terrain-sandbox.html`）：用自訂的 BoardSpec 與單位畫出
 *  1. 河道測試：橫河、直河、L 轉角、T 字、十字、3×3 湖（看接縫與湖中間有沒有小島）
 *  2. 第 0 列暴擊：第 0 列的單位被暴擊，浮字要完整留在 canvas 內
 *  3. 兵種總覽：五種兵種×兩陣營，看放大後的兵將與徽記位置
 * 這不是正式功能：`vite build` 只打包 index.html，這一頁與這個檔案都不會進 dist；這裡不讀也不改 `content/`。
 * `?cell=48` 可指定單格像素。
 */
import type { BoardSpec, UnitState } from '@pt/contracts';
import '../styles.css';
import { drawBoard, onBoardArtReady, preloadBoardArt } from '../replay/board-canvas';
import { obstacleKindAt } from '../replay/srpg-art';

if (!import.meta.env.DEV) throw new Error('terrain-sandbox 只在開發環境使用');

type P = [number, number];

const SHAPES: { name: string; cells: P[] }[] = [
  { name: '橫河', cells: [[0, 0], [1, 0], [2, 0], [3, 0]] },
  { name: '直河', cells: [[0, 0], [0, 1], [0, 2]] },
  { name: 'L 轉角', cells: [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2]] },
  { name: 'T 字', cells: [[0, 0], [1, 0], [2, 0], [1, 1], [1, 2]] },
  { name: '十字', cells: [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2]] },
  { name: '3×3 湖', cells: [0, 1, 2].flatMap((y) => [0, 1, 2].map((x): P => [x, y])) },
];

/** 在 slot（固定 7×6 的空間）裡找一個偏移，讓「座標最小那一格」雜湊出水（河道才會是水） */
function placeWater(shape: P[], slotX: number, slotY: number, slotW: number, slotH: number): P[] {
  const maxX = Math.max(...shape.map((p) => p[0]));
  const maxY = Math.max(...shape.map((p) => p[1]));
  for (let oy = 0; oy + maxY < slotH; oy += 1) {
    for (let ox = 0; ox + maxX < slotW; ox += 1) {
      const cells = shape.map(([x, y]): P => [slotX + ox + x, slotY + oy + y]);
      const a = [...cells].sort((p, q) => p[1] - q[1] || p[0] - q[0])[0] as P;
      if (obstacleKindAt(a[0], a[1]) === 'water') return cells;
    }
  }
  return [];
}

function riverBoard(): { board: BoardSpec; missing: string[] } {
  const slotW = 7;
  const slotH = 6;
  const cols = 3;
  const obstacles: P[] = [];
  const missing: string[] = [];
  SHAPES.forEach((s, i) => {
    const cells = placeWater(s.cells, (i % cols) * slotW, Math.floor(i / cols) * slotH, slotW, slotH);
    if (cells.length === 0) missing.push(s.name);
    obstacles.push(...cells);
  });
  return { board: { width: slotW * cols, height: slotH * 2, obstacles: obstacles.map(([x, y]) => ({ x, y })) }, missing };
}

const unit = (id: string, team: 'player' | 'enemy', x: number, y: number, hp = 8): UnitState => ({
  id,
  name: id,
  team,
  hp,
  maxHp: 12,
  atk: 3,
  range: 1,
  move: 2,
  x,
  y,
  alive: hp > 0,
});

const cell = Number(new URLSearchParams(location.search).get('cell')) || 48;
const root = document.getElementById('app') as HTMLElement;
root.style.padding = '12px';

interface Scene {
  title: string;
  note?: string;
  board: BoardSpec;
  units: UnitState[];
  damage?: { unitId: string; amount: number; crit: boolean }[];
}

const river = riverBoard();
const scenes: Scene[] = [
  {
    title: '河道測試：橫河、直河、L 轉角、T 字、十字、3×3 湖',
    note: river.missing.length ? `找不到水域位置：${river.missing.join('、')}` : undefined,
    board: river.board,
    units: [],
  },
  {
    title: '第 0 列暴擊：浮字要完整留在 canvas 內',
    board: { width: 6, height: 3, obstacles: [] },
    units: [unit('knight-01', 'player', 0, 0), unit('slime-01', 'enemy', 1, 0, 3), unit('archer-01', 'player', 3, 0), unit('soldier-01', 'enemy', 5, 0, 5), unit('guard-01', 'player', 2, 2)],
    damage: [
      { unitId: 'knight-01', amount: 12, crit: true },
      { unitId: 'slime-01', amount: 7, crit: true },
      { unitId: 'archer-01', amount: 5, crit: false },
      { unitId: 'soldier-01', amount: 9, crit: true },
    ],
  },
  {
    title: '兵種總覽：騎、弓、步、盾、賊（上排我方、下排敵方）',
    board: { width: 6, height: 3, obstacles: [] },
    units: [
      unit('knight-01', 'player', 0, 0),
      unit('archer-01', 'player', 1, 0),
      unit('soldier-01', 'player', 2, 0),
      unit('guard-01', 'player', 3, 0),
      unit('knight-02', 'enemy', 0, 1),
      unit('archer-02', 'enemy', 1, 1),
      unit('soldier-02', 'enemy', 2, 1),
      unit('guard-02', 'enemy', 3, 1),
      unit('slime-01', 'enemy', 4, 1),
      unit('knight-03', 'player', 5, 2, 12),
    ],
  },
];

const canvases = scenes.map((s) => {
  const h2 = document.createElement('h2');
  h2.textContent = s.title;
  h2.style.cssText = 'font-size:16px;margin:16px 0 4px';
  const canvas = document.createElement('canvas');
  canvas.className = 'board-canvas';
  canvas.dataset.scene = s.title;
  root.append(h2);
  if (s.note) {
    const p = document.createElement('p');
    p.textContent = s.note;
    root.append(p);
  }
  root.append(canvas);
  return { s, canvas };
});

const draw = (): void => {
  for (const { s, canvas } of canvases) {
    drawBoard(canvas, { board: s.board, units: s.units, actingUnitId: null, damage: s.damage ?? [], cell });
  }
};
onBoardArtReady(draw);
preloadBoardArt();
draw();
