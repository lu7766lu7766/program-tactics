/** 棋盤美術圖預載：圖載完要通知訂閱者重繪（否則沒有循環動畫的畫面會一直停在佔位版）。 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

class FakeImage {
  static instances: FakeImage[] = [];
  decoding = '';
  naturalWidth = 0;
  onload: (() => void) | null = null;
  private _src = '';
  constructor() {
    FakeImage.instances.push(this);
  }
  get src(): string {
    return this._src;
  }
  set src(v: string) {
    this._src = v;
  }
  /** 模擬網路回來：width>0 是成功，0 是解碼失敗（例如伺服器回 index.html） */
  finish(width: number): void {
    this.naturalWidth = width;
    this.onload?.();
  }
}

async function freshModule(): Promise<typeof import('./board-canvas')> {
  vi.resetModules();
  return import('./board-canvas');
}

describe('preloadBoardArt／onBoardArtReady', () => {
  beforeEach(() => {
    FakeImage.instances = [];
    vi.stubGlobal('Image', FakeImage);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('預載三張舊版圖（印泥、山、城牆）與全部 SRPG 圖塊／精靈，重複呼叫只載一次', async () => {
    const m = await freshModule();
    m.preloadBoardArt();
    m.preloadBoardArt();
    const names = FakeImage.instances.map((i) => i.src.split('/').pop());
    expect(names.slice(0, 3)).toEqual(['seal-grain.webp', 'obstacle-mountain.webp', 'obstacle-wall.webp']);
    // 23 張圖塊（草 3＋障礙 4＋水域自動接邊 16）＋ 4 種雙陣營兵種 ×2 陣營 ×2 姿勢 ＋ 黃巾賊 ×1 陣營 ×2 姿勢 = 41
    expect(names.slice(3)).toHaveLength(41);
    expect(names).toContain('tile-water-0.webp');
    expect(names).toContain('tile-water-15.webp');
    expect(FakeImage.instances.slice(3).every((i) => i.src.includes('/art/srpg/'))).toBe(true);
    expect(names).toContain('tile-grass-a.webp');
    expect(names).toContain('unit-bandit-ochre-attack.webp');
    expect(names).not.toContain('unit-bandit-blue-idle.webp');
  });

  it('圖載完成後呼叫回呼（每載好一張一次）', async () => {
    const m = await freshModule();
    const cb = vi.fn();
    m.onBoardArtReady(cb);
    m.preloadBoardArt();
    expect(cb).not.toHaveBeenCalled();
    (FakeImage.instances[0] as FakeImage).finish(256);
    expect(cb).toHaveBeenCalledTimes(1);
    (FakeImage.instances[1] as FakeImage).finish(128);
    (FakeImage.instances[2] as FakeImage).finish(128);
    expect(cb).toHaveBeenCalledTimes(3);
  });

  it('圖解碼失敗（naturalWidth 為 0）不通知，也不會當成有圖', async () => {
    const m = await freshModule();
    const cb = vi.fn();
    m.onBoardArtReady(cb);
    m.preloadBoardArt();
    (FakeImage.instances[0] as FakeImage).finish(0);
    expect(cb).not.toHaveBeenCalled();
  });

  it('取消訂閱後不再收到通知，不影響其他訂閱者', async () => {
    const m = await freshModule();
    const a = vi.fn();
    const b = vi.fn();
    const offA = m.onBoardArtReady(a);
    m.onBoardArtReady(b);
    m.preloadBoardArt();
    offA();
    (FakeImage.instances[0] as FakeImage).finish(256);
    expect(a).not.toHaveBeenCalled();
    expect(b).toHaveBeenCalledTimes(1);
  });

  it('?srpgArt= 只在開發環境生效：DEV 時指到別的資料夾；正式環境（DEV 為 false）一律忽略，圖還是從 /art/srpg/ 載', async () => {
    vi.stubGlobal('location', { search: '?srpgArt=/__fixtures__/srpg/' });
    const dev = await freshModule();
    expect(dev.srpgBaseUrl()).toBe('/__fixtures__/srpg/');
    dev.preloadBoardArt();
    expect(FakeImage.instances.slice(3).every((i) => i.src.startsWith('/__fixtures__/srpg/'))).toBe(true);

    FakeImage.instances = [];
    vi.stubEnv('DEV', false);
    try {
      const prod = await freshModule();
      expect(prod.srpgBaseUrl()).toMatch(/\/art\/srpg\/$/);
      prod.preloadBoardArt();
      const srpg = FakeImage.instances.slice(3);
      expect(srpg.length).toBeGreaterThan(0);
      expect(srpg.every((i) => i.src.includes('/art/srpg/') && !i.src.includes('__fixtures__'))).toBe(true);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('在沒有 Image 的環境（Node）呼叫 preloadBoardArt 不會出錯，也不會有回呼', async () => {
    vi.unstubAllGlobals();
    const m = await freshModule();
    const cb = vi.fn();
    m.onBoardArtReady(cb);
    expect(() => m.preloadBoardArt()).not.toThrow();
    expect(cb).not.toHaveBeenCalled();
  });
});
