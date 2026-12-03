/** SRPG 美術規則：前綴→兵種、陣營→配色、地形選圖固定可重現、載入與缺圖退回。規格見 docs/srpg-art-spec.md。 */
import { describe, expect, it, vi } from 'vitest';
import {
  ALL_SRPG_FILES,
  GRASS_TILES,
  OBSTACLE_TILES,
  SrpgArtStore,
  grassTileFile,
  hasSpriteVariant,
  hiResFile,
  isTerrainFile,
  obstacleTileFile,
  resolveSrpgBase,
  spriteFile,
  spriteTeam,
  unitSpriteFile,
  unitSpriteType,
  type ImageLike,
} from './srpg-art';

describe('單位 id 前綴 → 兵種', () => {
  it.each([
    ['knight-01', 'cavalry'],
    ['knight', 'cavalry'],
    ['archer-02', 'archer'],
    ['soldier-1', 'infantry'],
    ['guard2', 'shield'],
    ['slime-03', 'bandit'],
  ])('%s → %s', (id, type) => {
    expect(unitSpriteType(id)).toBe(type);
  });
  it('未知前綴（或沒有英文字母）→ infantry', () => {
    expect(unitSpriteType('dragon-01')).toBe('infantry');
    expect(unitSpriteType('42')).toBe('infantry');
    expect(unitSpriteType('')).toBe('infantry');
  });
  it('前綴不分大小寫', () => {
    expect(unitSpriteType('Knight-01')).toBe('cavalry');
  });
});

describe('陣營 → 配色與檔名', () => {
  it('player → blue、enemy → ochre', () => {
    expect(spriteTeam('player')).toBe('blue');
    expect(spriteTeam('enemy')).toBe('ochre');
  });
  it('檔名：unit-<兵種>-<陣營>-<姿勢>.webp', () => {
    expect(unitSpriteFile({ id: 'knight-01', team: 'player' }, 'idle')).toBe('unit-cavalry-blue-idle.webp');
    expect(unitSpriteFile({ id: 'slime-01', team: 'enemy' }, 'attack')).toBe('unit-bandit-ochre-attack.webp');
    expect(unitSpriteFile({ id: 'archer-01', team: 'enemy' }, 'idle')).toBe('unit-archer-ochre-idle.webp');
    expect(spriteFile('shield', 'blue', 'attack')).toBe('unit-shield-blue-attack.webp');
  });
  it('黃巾賊只有 ochre：我方的 slime 沒有精靈檔（直接退回印璽）', () => {
    expect(hasSpriteVariant('bandit', 'blue')).toBe(false);
    expect(unitSpriteFile({ id: 'slime-01', team: 'player' }, 'idle')).toBeNull();
  });
  it('預載清單：23 張圖塊（草 3＋障礙 4＋水域自動接邊 16）＋18 張精靈，沒有 bandit-blue', () => {
    expect(ALL_SRPG_FILES).toHaveLength(41);
    expect(ALL_SRPG_FILES.filter((f) => f.startsWith('tile-'))).toHaveLength(23);
    for (let m = 0; m < 16; m += 1) expect(ALL_SRPG_FILES).toContain(`tile-water-${m}.webp`);
    expect(ALL_SRPG_FILES).toContain('tile-water.webp');
    expect(ALL_SRPG_FILES.some((f) => f.includes('bandit-blue'))).toBe(false);
    expect(new Set(ALL_SRPG_FILES).size).toBe(ALL_SRPG_FILES.length);
  });
  it('@2x 檔名：副檔名前加 @2x', () => {
    expect(hiResFile('unit-cavalry-blue-idle.webp')).toBe('unit-cavalry-blue-idle@2x.webp');
  });
});

describe('地形選圖：依座標雜湊，固定、可重現', () => {
  it('同一格永遠選到同一張（呼叫多次、順序無關）', () => {
    const first = new Map<string, string>();
    for (let y = 0; y < 6; y += 1) for (let x = 0; x < 8; x += 1) first.set(`${x},${y}`, grassTileFile(x, y));
    for (let y = 5; y >= 0; y -= 1) for (let x = 7; x >= 0; x -= 1) expect(grassTileFile(x, y)).toBe(first.get(`${x},${y}`));
  });
  it('固定的結果（鎖住雜湊，改了會讓所有人的棋盤長相變掉）', () => {
    expect([[0, 0], [1, 0], [2, 0], [3, 2], [6, 4]].map(([x, y]) => grassTileFile(x as number, y as number))).toEqual([
      'tile-grass-c.webp',
      'tile-grass-a.webp',
      'tile-grass-b.webp',
      'tile-grass-a.webp',
      'tile-grass-a.webp',
    ]);
    expect([[3, 0], [3, 2], [1, 1], [5, 4]].map(([x, y]) => obstacleTileFile(x as number, y as number))).toEqual([
      'tile-wall.webp',
      'tile-wall.webp',
      'tile-mountain.webp',
      'tile-mountain.webp',
    ]);
  });
  it('草地只會選 a／b／c，而且 7×5 的棋盤三種都出現（不是全部同一張）', () => {
    const seen = new Set<string>();
    for (let y = 0; y < 5; y += 1) for (let x = 0; x < 7; x += 1) seen.add(grassTileFile(x, y));
    expect([...seen].every((f) => (GRASS_TILES as readonly string[]).includes(f))).toBe(true);
    expect(seen.size).toBe(3);
  });
  it('障礙物只會選 mountain／water／wall／forest，大棋盤四種都出現', () => {
    const seen = new Set<string>();
    for (let y = 0; y < 12; y += 1) for (let x = 0; x < 12; x += 1) seen.add(obstacleTileFile(x, y));
    expect([...seen].sort()).toEqual([...OBSTACLE_TILES].sort());
  });
});

describe('?srpgArt= 美術資料夾覆寫（只有開發環境生效）', () => {
  const def = '/art/srpg/';
  it('開發環境：同源的絕對路徑可以，補上結尾斜線', () => {
    expect(resolveSrpgBase('?srpgArt=/__fixtures__/srpg/', def, true)).toBe('/__fixtures__/srpg/');
    expect(resolveSrpgBase('?srpgArt=/__fixtures__/srpg', def, true)).toBe('/__fixtures__/srpg/');
  });
  it('開發環境：沒有參數、外部網址、協定相對網址、路徑跳脫一律用預設', () => {
    expect(resolveSrpgBase('', def, true)).toBe(def);
    expect(resolveSrpgBase('?srpgArt=https://evil.example/', def, true)).toBe(def);
    expect(resolveSrpgBase('?srpgArt=//evil.example/x/', def, true)).toBe(def);
    expect(resolveSrpgBase('?srpgArt=/a/../b/', def, true)).toBe(def);
    expect(resolveSrpgBase('?srpgArt=javascript:alert(1)', def, true)).toBe(def);
    expect(resolveSrpgBase('?srpgArt=relative/path/', def, true)).toBe(def);
  });
  it('正式環境（allowOverride 為 false）：就算參數合法也一律忽略', () => {
    expect(resolveSrpgBase('?srpgArt=/__fixtures__/srpg/', def, false)).toBe(def);
    expect(resolveSrpgBase('?srpgArt=/other/', def, false)).toBe(def);
  });
});

class FakeImg implements ImageLike {
  static all: FakeImg[] = [];
  naturalWidth = 0;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  src = '';
  decoding = '';
  constructor() {
    FakeImg.all.push(this);
  }
  ok(w = 64): void {
    this.naturalWidth = w;
    this.onload?.();
  }
  fail(): void {
    this.onerror?.();
  }
  static bySrc(src: string): FakeImg {
    const hit = FakeImg.all.find((i) => i.src === src);
    if (!hit) throw new Error(`沒有請求 ${src}`);
    return hit;
  }
}

function store(hiDpi: boolean, files?: readonly string[]): SrpgArtStore {
  FakeImg.all = [];
  const s = new SrpgArtStore();
  s.preload({ baseUrl: '/art/srpg/', hiDpi, createImage: () => new FakeImg(), files });
  return s;
}

describe('SrpgArtStore：載入與缺圖退回', () => {
  it('每張圖各自登記：載入中是 null、載好才有；某一張缺圖不影響其他張', () => {
    const s = store(false, ['a.webp', 'b.webp', 'c.webp']);
    expect(s.get('a.webp')).toBeNull();
    FakeImg.bySrc('/art/srpg/a.webp').ok();
    FakeImg.bySrc('/art/srpg/b.webp').fail(); // 404
    FakeImg.bySrc('/art/srpg/c.webp').ok(0); // 伺服器回了 index.html，解碼失敗
    expect(s.get('a.webp')).toBe(FakeImg.bySrc('/art/srpg/a.webp'));
    expect(s.get('b.webp')).toBeNull();
    expect(s.get('c.webp')).toBeNull();
    expect(s.status('a.webp')).toBe('ready');
    expect(s.status('b.webp')).toBe('missing');
    expect(s.status('c.webp')).toBe('missing');
    expect(s.status('nope.webp')).toBe('unknown');
    expect(s.get('nope.webp')).toBeNull();
  });
  it('只重複預載一次，每載好一張通知一次並讓 version +1；解碼失敗不通知', () => {
    const s = store(false, ['a.webp', 'b.webp']);
    s.preload({ baseUrl: '/other/', hiDpi: false, createImage: () => new FakeImg(), files: ['z.webp'] });
    expect(FakeImg.all).toHaveLength(2);
    const cb = vi.fn();
    s.onChange(cb);
    FakeImg.bySrc('/art/srpg/a.webp').ok();
    FakeImg.bySrc('/art/srpg/b.webp').ok(0);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(s.terrainVersion + s.unitVersion).toBe(1);
  });
  it('地形版本號與單位版本號分開計：只有 tile-* 載好才讓地形版本 +1，unit-* 載好只讓單位版本 +1', () => {
    const s = store(false, ['tile-grass-a.webp', 'tile-water-3.webp', 'unit-cavalry-blue-idle.webp', 'unit-archer-blue-idle.webp']);
    expect([s.terrainVersion, s.unitVersion]).toEqual([0, 0]);
    FakeImg.bySrc('/art/srpg/unit-cavalry-blue-idle.webp').ok();
    FakeImg.bySrc('/art/srpg/unit-archer-blue-idle.webp').ok();
    expect([s.terrainVersion, s.unitVersion]).toEqual([0, 2]);
    FakeImg.bySrc('/art/srpg/tile-grass-a.webp').ok();
    expect([s.terrainVersion, s.unitVersion]).toEqual([1, 2]);
    FakeImg.bySrc('/art/srpg/tile-water-3.webp').fail(); // 缺圖不算
    expect([s.terrainVersion, s.unitVersion]).toEqual([1, 2]);
    expect(isTerrainFile('tile-water-15@2x.webp')).toBe(true);
    expect(isTerrainFile('unit-bandit-ochre-attack.webp')).toBe(false);
  });
  it('取消訂閱後不再通知', () => {
    const s = store(false, ['a.webp']);
    const cb = vi.fn();
    const off = s.onChange(cb);
    off();
    FakeImg.bySrc('/art/srpg/a.webp').ok();
    expect(cb).not.toHaveBeenCalled();
  });
  it('一般螢幕：只載 1x，不請求 @2x', () => {
    store(false, ['a.webp']);
    expect(FakeImg.all.map((i) => i.src)).toEqual(['/art/srpg/a.webp']);
  });
  it('高 DPR 螢幕：另外請求 @2x，載好就改用 @2x；@2x 缺圖或還沒載好時退回 1x', () => {
    const s = store(true, ['a.webp']);
    expect(FakeImg.all.map((i) => i.src).sort()).toEqual(['/art/srpg/a.webp', '/art/srpg/a@2x.webp']);
    FakeImg.bySrc('/art/srpg/a.webp').ok();
    expect(s.get('a.webp')).toBe(FakeImg.bySrc('/art/srpg/a.webp')); // @2x 還沒到
    FakeImg.bySrc('/art/srpg/a@2x.webp').ok(128);
    expect(s.get('a.webp')).toBe(FakeImg.bySrc('/art/srpg/a@2x.webp'));

    const t = store(true, ['b.webp']);
    FakeImg.bySrc('/art/srpg/b.webp').ok();
    FakeImg.bySrc('/art/srpg/b@2x.webp').fail();
    expect(t.get('b.webp')).toBe(FakeImg.bySrc('/art/srpg/b.webp'));
  });
  it('高 DPR 螢幕只有 @2x 的情況也能用', () => {
    const s = store(true, ['a.webp']);
    FakeImg.bySrc('/art/srpg/a.webp').fail();
    FakeImg.bySrc('/art/srpg/a@2x.webp').ok(128);
    expect(s.get('a.webp')).toBe(FakeImg.bySrc('/art/srpg/a@2x.webp'));
  });
});
