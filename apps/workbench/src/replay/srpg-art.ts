/**
 * SRPG 戰場美術：圖塊與單位精靈的檔名規則、載入與「缺圖退回」登記。規格見 docs/srpg-art-spec.md。
 *
 * 規則（純函式，可單獨測試）：
 *  - 單位 id 前綴 → 兵種（knight→cavalry、archer→archer、soldier→infantry、guard→shield、slime→bandit，未知→infantry）
 *  - 陣營 → 配色（player→blue、enemy→ochre；bandit 只有 ochre）
 *  - 座標雜湊 → 草地 a/b/c、障礙物 mountain/water/wall/forest（固定、可重現，重播時不會閃）
 *
 * 載入（SrpgArtStore）：每個檔各自登記「載入中／可用／缺圖」，繪圖時問 `get(file)`，沒有就回 null，
 * 由呼叫端只把「那一張」退回印璽棋子或程式繪製的地形。高 DPR 螢幕優先用 @2x。
 */

import { unitKind } from '../theme/units';

export type SpriteType = 'cavalry' | 'archer' | 'infantry' | 'shield' | 'bandit';
export type SpriteTeam = 'blue' | 'ochre';
export type SpritePose = 'idle' | 'attack';

export const SPRITE_TYPES: readonly SpriteType[] = ['cavalry', 'archer', 'infantry', 'shield', 'bandit'];
export const GRASS_TILES = ['tile-grass-a.webp', 'tile-grass-b.webp', 'tile-grass-c.webp'] as const;
export const OBSTACLE_TILES = ['tile-mountain.webp', 'tile-water.webp', 'tile-wall.webp', 'tile-forest.webp'] as const;

export type ObstacleKind = 'mountain' | 'water' | 'wall' | 'forest';
export const OBSTACLE_KINDS: readonly ObstacleKind[] = ['mountain', 'water', 'wall', 'forest'];

/** 水域自動接邊圖塊：`tile-water-<mask>.webp`，遮罩 0–15（上 1、右 2、下 4、左 8） */
export function waterTileFile(mask: number): string {
  return `tile-water-${mask}.webp`;
}
export const WATER_MASK_TILES: readonly string[] = Array.from({ length: 16 }, (_, m) => waterTileFile(m));
/** 缺 `tile-water-<mask>` 時退回的孤立水塘 */
export const WATER_FALLBACK_FILE = 'tile-water.webp';

/** 前綴 → 兵種 */
const PREFIX_TYPE: Readonly<Record<string, SpriteType>> = {
  knight: 'cavalry',
  archer: 'archer',
  soldier: 'infantry',
  guard: 'shield',
  slime: 'bandit',
};

export function unitSpriteType(id: string): SpriteType {
  return PREFIX_TYPE[unitKind(id)] ?? 'infantry';
}

export function spriteTeam(team: 'player' | 'enemy'): SpriteTeam {
  return team === 'player' ? 'blue' : 'ochre';
}

/** 這個兵種有沒有該陣營的版本（黃巾賊只有 ochre） */
export function hasSpriteVariant(type: SpriteType, team: SpriteTeam): boolean {
  return !(type === 'bandit' && team === 'blue');
}

export function spriteFile(type: SpriteType, team: SpriteTeam, pose: SpritePose): string {
  return `unit-${type}-${team}-${pose}.webp`;
}

/** 單位精靈檔名；沒有這個兵種×陣營的版本時回 null（呼叫端直接退回印璽） */
export function unitSpriteFile(u: { id: string; team: 'player' | 'enemy' }, pose: SpritePose): string | null {
  const type = unitSpriteType(u.id);
  const team = spriteTeam(u.team);
  return hasSpriteVariant(type, team) ? spriteFile(type, team, pose) : null;
}

/** 決定性的小亂數 [0,1)：同一格永遠一樣（沙粒、障礙物種類、草地變化） */
export function cellHash(x: number, y: number, k = 0): number {
  let h = (x * 374761393 + y * 668265263 + k * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function grassTileFile(x: number, y: number): string {
  return GRASS_TILES[Math.min(GRASS_TILES.length - 1, Math.floor(cellHash(x, y, 11) * GRASS_TILES.length))] as string;
}

/** 這一格自己雜湊出來的障礙物種類（單格障礙物就是這個；連通塊用座標最小那一格的結果，見 srpg-terrain.ts） */
export function obstacleKindAt(x: number, y: number): ObstacleKind {
  return OBSTACLE_KINDS[Math.min(OBSTACLE_KINDS.length - 1, Math.floor(cellHash(x, y, 13) * OBSTACLE_KINDS.length))] as ObstacleKind;
}

/** 單格障礙物的圖塊（水域為孤立水塘 `tile-water.webp`） */
export function obstacleTileFile(x: number, y: number): string {
  return `tile-${obstacleKindAt(x, y)}.webp`;
}

/** 所有要預載的檔（bandit 只有 ochre） */
export const ALL_SRPG_FILES: readonly string[] = [
  ...GRASS_TILES,
  ...OBSTACLE_TILES,
  ...WATER_MASK_TILES,
  ...SPRITE_TYPES.flatMap((type) =>
    (['blue', 'ochre'] as const).flatMap((team) => (hasSpriteVariant(type, team) ? (['idle', 'attack'] as const).map((pose) => spriteFile(type, team, pose)) : [])),
  ),
];

/** `a.webp` → `a@2x.webp` */
export function hiResFile(file: string): string {
  return file.replace(/(\.[a-z0-9]+)$/i, '@2x$1');
}

/**
 * 開發／測試用：網址參數 `?srpgArt=/某個同源路徑/` 可以把美術資料夾指到別處（例如自製的佔位圖）。
 * 只接受同源的絕對路徑（單一斜線開頭、不含 `..`、`//`、`:`），其他一律忽略、用預設資料夾。
 * `allowOverride` 只有開發環境（`import.meta.env.DEV`）才會是 true；正式打包一律忽略這個參數。
 */
export function resolveSrpgBase(search: string, defaultBase: string, allowOverride: boolean): string {
  if (!allowOverride) return defaultBase;
  const raw = new URLSearchParams(search).get('srpgArt');
  if (raw && /^\/[A-Za-z0-9_\-./@]*$/.test(raw) && !raw.startsWith('//') && !raw.includes('..') && !raw.includes('//')) {
    return raw.endsWith('/') ? raw : `${raw}/`;
  }
  return defaultBase;
}

/** 載入器需要的最小圖片介面（真的 HTMLImageElement 或測試用的假圖都符合） */
export interface ImageLike {
  naturalWidth: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onload: ((this: any, ev: any) => any) | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onerror: ((this: any, ev: any) => any) | null;
  src: string;
  decoding?: string;
}

type Slot = { state: 'loading' | 'ready' | 'missing'; img?: ImageLike };

export interface ArtLookup {
  /** 圖可用就回圖（高 DPR 且有 @2x 時回 @2x），否則回 null（載入中、缺圖、解碼失敗都是 null） */
  get(file: string): CanvasImageSource | null;
  /** 每有一張新「地形圖塊」（tile-*）可用就 +1；地形層快取只依此失效 */
  readonly terrainVersion: number;
  /** 每有一張新「單位精靈」（unit-*）可用就 +1；單位圖載入不會讓地形重畫 */
  readonly unitVersion: number;
}

/** 地形圖塊（tile-*）與單位精靈（unit-*）分開計版本號 */
export function isTerrainFile(file: string): boolean {
  return file.startsWith('tile-');
}

export interface SrpgPreloadOptions {
  baseUrl: string;
  hiDpi: boolean;
  createImage: () => ImageLike;
  files?: readonly string[];
}

export class SrpgArtStore implements ArtLookup {
  terrainVersion = 0;
  unitVersion = 0;
  private readonly x1 = new Map<string, Slot>();
  private readonly x2 = new Map<string, Slot>();
  private readonly listeners = new Set<() => void>();
  private requested = false;
  private hiDpi = false;

  /** 訂閱「又有一張圖可用了」；回傳取消訂閱 */
  onChange(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  /** 只會執行一次；之後重複呼叫沒有作用 */
  preload(opts: SrpgPreloadOptions): void {
    if (this.requested) return;
    this.requested = true;
    this.hiDpi = opts.hiDpi;
    const files = opts.files ?? ALL_SRPG_FILES;
    const load = (map: Map<string, Slot>, file: string): void => {
      const slot: Slot = { state: 'loading' };
      map.set(file, slot);
      const img = opts.createImage();
      img.decoding = 'async';
      img.onload = () => {
        if (img.naturalWidth <= 0) {
          slot.state = 'missing'; // 伺服器回了 index.html 之類，解碼失敗
          return;
        }
        slot.img = img;
        slot.state = 'ready';
        if (isTerrainFile(file)) this.terrainVersion += 1;
        else this.unitVersion += 1;
        for (const cb of [...this.listeners]) cb();
      };
      img.onerror = () => {
        slot.state = 'missing';
      };
      img.src = `${opts.baseUrl}${map === this.x2 ? hiResFile(file) : file}`;
    };
    for (const f of files) load(this.x1, f);
    if (opts.hiDpi) for (const f of files) load(this.x2, f);
  }

  status(file: string): 'loading' | 'ready' | 'missing' | 'unknown' {
    const a = this.x1.get(file);
    const b = this.x2.get(file);
    if (a?.state === 'ready' || b?.state === 'ready') return 'ready';
    if (!a) return 'unknown';
    if (a.state === 'loading' || b?.state === 'loading') return 'loading';
    return 'missing';
  }

  get(file: string): CanvasImageSource | null {
    if (this.hiDpi) {
      const hi = this.x2.get(file);
      if (hi?.state === 'ready' && hi.img) return hi.img as unknown as CanvasImageSource;
    }
    const lo = this.x1.get(file);
    if (lo?.state === 'ready' && lo.img) return lo.img as unknown as CanvasImageSource;
    const hi = this.x2.get(file);
    if (hi?.state === 'ready' && hi.img) return hi.img as unknown as CanvasImageSource; // 只有 @2x 的話也能用
    return null;
  }
}

/** 整個網站共用的那一份（preloadBoardArt 會啟動它） */
export const srpgArt = new SrpgArtStore();
