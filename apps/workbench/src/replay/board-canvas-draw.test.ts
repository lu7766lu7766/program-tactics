/** drawBoard 的缺圖退回：哪一張圖缺，就只有那一張退回印璽棋子／程式繪製的地形；有圖就用圖。 */
import type { BoardSpec, UnitState } from '@pt/contracts';
import { describe, expect, it } from 'vitest';
import { staticFloaters, type UnitVisual } from './board-anim';
import { drawBoard } from './board-canvas';
import { grassTileFile, obstacleTileFile, unitSpriteFile, type ArtLookup } from './srpg-art';

type Call = { fn: string; args: unknown[] };

/** 記錄所有 2D context 呼叫的假畫布（測試環境是 node，沒有 canvas） */
function recorder(): { canvas: HTMLCanvasElement; calls: Call[] } {
  const calls: Call[] = [];
  const ctx = new Proxy({ globalAlpha: 1 } as Record<string, unknown>, {
    get(target, key: string) {
      if (key in target) return target[key];
      return (...args: unknown[]) => {
        calls.push({ fn: key, args });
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
    version: 1,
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
    expect(imgs.filter((f) => f.startsWith('tile-'))).toHaveLength(12);
    expect(imgs).toContain(obstacleTileFile(2, 1));
    expect(imgs).toContain(grassTileFile(0, 0));
    expect(imgs.filter((f) => f.startsWith('unit-')).sort()).toEqual(['unit-archer-blue-idle.webp', 'unit-bandit-ochre-idle.webp', 'unit-cavalry-blue-idle.webp']);
    expect(textsOf(calls)).toEqual(expect.arrayContaining(['騎', '弓', '賊']));
  });
  it('敵方單位面向左（水平翻轉），我方面向右', () => {
    const { canvas, calls } = recorder();
    drawBoard(canvas, { ...opts, art: fakeArt(() => true) });
    expect(calls.filter((c) => c.fn === 'scale' && c.args[0] === -1)).toHaveLength(1);
  });
  it('精靈貼滿整格（畫布底部＝格子底部，腳底自然在底部往上 6px），從該格左上角開始', () => {
    const { canvas, calls } = recorder();
    drawBoard(canvas, { ...opts, units: [hero], art: fakeArt((f) => f.startsWith('unit-')) });
    const sprite = calls.find((c) => c.fn === 'drawImage' && (c.args[0] as { file: string }).file.startsWith('unit-'));
    expect(sprite?.args.slice(1)).toEqual([0, 0, 40, 40]);
    expect(calls.some((c) => c.fn === 'translate' && c.args[0] === 0 && c.args[1] === 0)).toBe(true);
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
    expect(imgs.filter((f) => f.startsWith('tile-'))).toHaveLength(12);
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
    const obstacleFile = obstacleTileFile(2, 1);
    drawBoard(canvas, { ...opts, units: [], art: fakeArt((f) => f !== obstacleFile) });
    const imgs = imagesOf(calls);
    expect(imgs).toHaveLength(11);
    expect(imgs).not.toContain(obstacleFile);
    expect(calls.filter((c) => c.fn === 'closePath' || c.fn === 'strokeRect').length).toBeGreaterThan(0);
  });
  it('只缺某一張草地：用到那張草地的格子退回沙盤底，其他格仍貼圖', () => {
    const { canvas, calls } = recorder();
    drawBoard(canvas, { ...opts, units: [], art: fakeArt((f) => f !== 'tile-grass-a.webp') });
    let missing = 0;
    for (let y = 0; y < 3; y += 1) for (let x = 0; x < 4; x += 1) if (!(x === 2 && y === 1) && grassTileFile(x, y) === 'tile-grass-a.webp') missing += 1;
    expect(missing).toBeGreaterThan(0);
    expect(imagesOf(calls).filter((f) => f.startsWith('tile-grass'))).toHaveLength(11 - missing);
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
  it('活著的單位有血條（0.7 格寬）', () => {
    const { canvas, calls } = recorder();
    drawBoard(canvas, { ...opts, units: [hero], art: fakeArt(() => true) });
    expect(calls.some((c) => c.fn === 'fillRect' && Math.abs((c.args[2] as number) - 40 * 0.7) < 0.01)).toBe(true);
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
