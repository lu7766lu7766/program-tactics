/** Replayer.dispose：取消「美術圖載好」訂閱、中斷 ResizeObserver、停播放，之後不再重繪（沒有洩漏）。 */
import type { Trace } from '@pt/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeEngine } from '../engine/fake-engine';
import { fakeEngineLevel as level } from '../engine/fake-level';

const drawBoard = vi.fn();
vi.mock('./board-canvas', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./board-canvas')>();
  return { ...actual, drawBoard: (...a: unknown[]) => drawBoard(...a) };
});

/** 極簡假 DOM：只夠 h()／setChildren／Replayer 使用（專案測試環境是 node，沒有 jsdom） */
class FakeNode {
  children: FakeNode[] = [];
  firstChild: FakeNode | null = null;
  className = '';
  textContent = '';
  hidden = false;
  clientWidth = 400;
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  classList = { toggle: () => undefined, add: () => undefined, remove: () => undefined };
  attrs: Record<string, string> = {};
  setAttribute(k: string, v: string): void {
    this.attrs[k] = v;
  }
  addEventListener(): void {}
  appendChild(c: FakeNode): FakeNode {
    this.children.push(c);
    this.firstChild = this.children[0] ?? null;
    return c;
  }
  removeChild(c: FakeNode): FakeNode {
    this.children = this.children.filter((x) => x !== c);
    this.firstChild = this.children[0] ?? null;
    return c;
  }
  getContext(): null {
    return null;
  }
}

let observers: FakeResizeObserver[] = [];
class FakeResizeObserver {
  disconnected = false;
  constructor(public cb: () => void) {
    observers.push(this);
  }
  observe(): void {}
  disconnect(): void {
    this.disconnected = true;
  }
}

class FakeImage {
  static instances: FakeImage[] = [];
  decoding = '';
  naturalWidth = 0;
  onload: (() => void) | null = null;
  src = '';
  constructor() {
    FakeImage.instances.push(this);
  }
  finish(): void {
    this.naturalWidth = 128;
    this.onload?.();
  }
}

let trace: Trace;

beforeEach(async () => {
  vi.resetModules();
  drawBoard.mockClear();
  observers = [];
  FakeImage.instances = [];
  vi.stubGlobal('document', {
    createElement: () => new FakeNode(),
    createTextNode: (t: string) => Object.assign(new FakeNode(), { textContent: t }),
  });
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  vi.stubGlobal('Image', FakeImage);
  trace = await new FakeEngine().runBattle({ level, difficulty: 'normal', code: (level as unknown as { solution: string }).solution, actionPointsPerTurn: 2, seed: 7 });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function load(): Promise<{ Replayer: typeof import('./replayer').Replayer; canvas: typeof import('./board-canvas') }> {
  const canvas = await import('./board-canvas');
  const { Replayer } = await import('./replayer');
  return { Replayer, canvas };
}

describe('Replayer.dispose', () => {
  it('建立後訂閱者 +1，dispose 後回到 0；重複 dispose 不會出錯', async () => {
    const { Replayer, canvas } = await load();
    const base = canvas.boardArtListenerCount();
    const r = new Replayer({ onFrame: () => undefined });
    expect(canvas.boardArtListenerCount()).toBe(base + 1);
    r.dispose();
    expect(canvas.boardArtListenerCount()).toBe(base);
    expect(() => r.dispose()).not.toThrow();
    expect(canvas.boardArtListenerCount()).toBe(base);
  });

  it('反覆建立／dispose（模擬切換關卡）後，訂閱者清單清空', async () => {
    const { Replayer, canvas } = await load();
    const base = canvas.boardArtListenerCount();
    for (let i = 0; i < 20; i++) new Replayer({ onFrame: () => undefined }).dispose();
    expect(canvas.boardArtListenerCount()).toBe(base);
  });

  it('dispose 之後圖片才載入完成：舊實例不再重繪；沒 dispose 的實例仍會重繪', async () => {
    const { Replayer, canvas } = await load();
    const old = new Replayer({ onFrame: () => undefined });
    const alive = new Replayer({ onFrame: () => undefined });
    old.setTrace(trace);
    alive.setTrace(trace);
    old.dispose();
    canvas.preloadBoardArt();
    drawBoard.mockClear();
    (FakeImage.instances[0] as FakeImage).finish();
    expect(drawBoard).toHaveBeenCalledTimes(1); // 只有 alive 重繪
    alive.dispose();
    drawBoard.mockClear();
    (FakeImage.instances[1] as FakeImage).finish();
    expect(drawBoard).not.toHaveBeenCalled();
  });

  it('dispose 會中斷 ResizeObserver，且之後 setTrace／goto 也不再繪製', async () => {
    const { Replayer } = await load();
    const r = new Replayer({ onFrame: () => undefined });
    expect(observers).toHaveLength(1);
    r.setTrace(trace);
    r.dispose();
    expect(observers[0]?.disconnected).toBe(true);
    drawBoard.mockClear();
    r.goto(1);
    r.setTrace(trace);
    expect(drawBoard).not.toHaveBeenCalled();
  });

  it('dispose 會停掉自動播放的計時器', async () => {
    vi.useFakeTimers();
    const { Replayer } = await load();
    const r = new Replayer({ onFrame: () => undefined });
    r.setTrace(trace);
    r.togglePlay();
    r.dispose();
    drawBoard.mockClear();
    vi.advanceTimersByTime(5000);
    expect(drawBoard).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
