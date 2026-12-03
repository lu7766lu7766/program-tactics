/** Replayer 的動畫：只在播放／下一步時播、拖時間軸直接跳、減少動態不補間、dispose 取消 rAF。 */
import type { Trace } from '@pt/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildDemoTrace } from '../pages/demo-trace';
import { HIT_AT, STEP_MS } from './board-anim';

const drawBoard = vi.fn();
vi.mock('./board-canvas', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./board-canvas')>();
  return { ...actual, drawBoard: (...a: unknown[]) => drawBoard(...a) };
});

/** 極簡假 DOM（專案測試環境是 node）：和 replayer-dispose.test.ts 相同，但會記下事件監聽，讓測試能派送 input 事件 */
class FakeNode {
  children: FakeNode[] = [];
  firstChild: FakeNode | null = null;
  className = '';
  textContent = '';
  hidden = false;
  clientWidth = 400;
  value = '0';
  max = '0';
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  classList = { toggle: () => undefined, add: () => undefined, remove: () => undefined };
  attrs: Record<string, string> = {};
  listeners: Record<string, Array<(e: unknown) => void>> = {};
  setAttribute(k: string, v: string): void {
    this.attrs[k] = v;
  }
  addEventListener(type: string, fn: (e: unknown) => void): void {
    (this.listeners[type] ??= []).push(fn);
  }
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
  getBoundingClientRect(): { left: number; top: number; width: number; height: number } {
    return { left: 0, top: 0, width: 280, height: 200 };
  }
}

let nodes: FakeNode[] = [];
/** 假的 requestAnimationFrame：排進去的回呼由測試手動用 flush(ts) 觸發 */
let rafQueue = new Map<number, (ts: number) => void>();
let nextRaf = 1;
let cancelled: number[] = [];
const flush = (ts: number): void => {
  const batch = [...rafQueue.values()];
  rafQueue = new Map();
  for (const cb of batch) cb(ts);
};

let trace: Trace;
let reduced = false;

beforeEach(() => {
  vi.resetModules();
  drawBoard.mockClear();
  nodes = [];
  rafQueue = new Map();
  nextRaf = 1;
  cancelled = [];
  reduced = false;
  vi.stubGlobal('document', {
    createElement: () => {
      const n = new FakeNode();
      nodes.push(n);
      return n;
    },
    createTextNode: (t: string) => Object.assign(new FakeNode(), { textContent: t }),
  });
  vi.stubGlobal('requestAnimationFrame', (cb: (ts: number) => void) => {
    const id = nextRaf++;
    rafQueue.set(id, cb);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    cancelled.push(id);
    rafQueue.delete(id);
  });
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
  trace = buildDemoTrace();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

async function make() {
  const { Replayer } = await import('./replayer');
  const { ReplayModel } = await import('./replay-model');
  const r = new Replayer({ onFrame: () => undefined });
  r.setTrace(trace);
  return { r, model: new ReplayModel(trace), Replayer };
}
type DrawOpts = { visuals?: Map<string, { x: number; y: number; offX: number; hp: number; pose: string }>; floaters?: Array<{ amount: number }> };
const lastDraw = (): DrawOpts => drawBoard.mock.calls[drawBoard.mock.calls.length - 1]?.[1] as DrawOpts;
/** 找 trace 裡第 n 個成功的 action／enemy 步驟所在的格；kind 可指定 moveTo 或 attack */
function actionFrame(model: { frames: Array<{ index: number; step: { kind: string; action?: { type: string } } | null }> }, kind: 'moveTo' | 'attack', nth = 0): number {
  const hits = model.frames.filter((f) => (f.step?.kind === 'action' || f.step?.kind === 'enemy') && f.step.action?.type === kind);
  return (hits[nth] as { index: number }).index;
}

describe('下一步：播動畫', () => {
  it('移動：從上一格的位置一格一格滑過去，播完停在終點，之後不再排 rAF', async () => {
    const { r, model } = await make();
    const mv = actionFrame(model, 'moveTo'); // 騎兵 (0,1) → (2,1)
    r.goto(mv - 1);
    drawBoard.mockClear();
    r.step(1);
    expect(r.index).toBe(mv);
    // 第一次繪製（動畫起點）：騎兵還在原位
    expect(lastDraw().visuals?.get('knight-01')).toMatchObject({ x: 0, y: 1 });
    expect(rafQueue.size).toBe(1); // 動畫在跑
    flush(1000); // 第一幀：t = 0
    flush(1000 + STEP_MS * 1.5);
    expect(lastDraw().visuals?.get('knight-01')?.x).toBeCloseTo(1.5);
    flush(1000 + STEP_MS * 2 + 1);
    expect(lastDraw().visuals).toBeUndefined(); // 播完：靜態畫面
    expect(rafQueue.size).toBe(0); // 不再空轉
    r.dispose();
  });
  it('攻擊：出手後血條平滑減少、飄出傷害數字', async () => {
    const { r, model } = await make();
    const atk = actionFrame(model, 'attack', 1); // 騎兵第一次攻擊黃巾兵（8 → 4）
    r.goto(atk - 1);
    r.step(1);
    flush(0);
    flush(HIT_AT + 100);
    const v = lastDraw().visuals?.get('slime-01');
    expect(v?.hp).toBeLessThan(8);
    expect(v?.hp).toBeGreaterThan(4);
    expect(lastDraw().floaters?.[0]).toMatchObject({ amount: 4 });
    r.dispose();
  });
  it('下一個行動（往後跳到行動）也會播這一個行動的動畫；上一個行動、上一步、回到開頭、跳到最後都不播', async () => {
    const { r, model } = await make();
    r.jumpAction(1); // 第 0 格 → 第一個行動（騎兵移動）
    expect(r.index).toBe(actionFrame(model, 'moveTo'));
    expect(rafQueue.size).toBe(1);
    expect(lastDraw().visuals).toBeDefined();
    r.dispose();

    const b = await make();
    b.r.goto(actionFrame(b.model, 'attack', 1));
    drawBoard.mockClear();
    b.r.jumpAction(-1);
    b.r.step(-1);
    b.r.goto(0);
    b.r.goto(b.model.length - 1);
    expect(rafQueue.size).toBe(0);
    for (const call of drawBoard.mock.calls) expect((call[1] as DrawOpts).visuals).toBeUndefined();
    b.r.dispose();
  });
  it('不是行動的步驟（執行某一行）下一步沒有動畫', async () => {
    const { r } = await make();
    drawBoard.mockClear();
    r.step(1);
    expect(rafQueue.size).toBe(0);
    expect(lastDraw().visuals).toBeUndefined();
    r.dispose();
  });
  it('動畫播到一半又按下一步：直接進下一格，不會疊兩段動畫', async () => {
    const { r, model } = await make();
    const mv = actionFrame(model, 'moveTo');
    r.goto(mv - 1);
    r.step(1);
    flush(0);
    flush(100);
    r.step(1); // 下一格（敵方移動）
    expect(r.index).toBe(mv + 1);
    expect(lastDraw().visuals?.get('slime-01')).toMatchObject({ x: 6 }); // 新動畫的起點
    r.dispose();
  });
});

describe('拖曳時間軸：直接跳到目標狀態，不播動畫', () => {
  it('slider 的 input 事件 → 跳到行動格也沒有動畫、沒有 rAF', async () => {
    const { r, model } = await make();
    const slider = nodes.find((n) => n.listeners.input);
    expect(slider).toBeDefined();
    drawBoard.mockClear();
    for (const target of [actionFrame(model, 'moveTo'), actionFrame(model, 'attack', 1), 3, actionFrame(model, 'attack', 2)]) {
      slider!.value = String(target);
      for (const fn of slider!.listeners.input as Array<(e: unknown) => void>) fn({});
      expect(r.index).toBe(target);
      expect(lastDraw().visuals).toBeUndefined();
    }
    expect(rafQueue.size).toBe(0);
    r.dispose();
  });
  it('拖曳會暫停自動播放，並砍掉進行中的動畫', async () => {
    const { r, model } = await make();
    const mv = actionFrame(model, 'moveTo');
    r.goto(mv - 1);
    r.step(1); // 動畫中
    const slider = nodes.find((n) => n.listeners.input)!;
    slider.value = '2';
    for (const fn of slider.listeners.input as Array<(e: unknown) => void>) fn({});
    flush(0);
    flush(5000);
    expect(r.index).toBe(2);
    expect(lastDraw().visuals).toBeUndefined();
    expect(rafQueue.size).toBe(0);
    r.dispose();
  });
});

describe('prefers-reduced-motion：關掉所有補間，直接切換狀態', () => {
  it('下一步、下一個行動、播放都不排 rAF 動畫、不傳 visuals', async () => {
    reduced = true;
    const { r, model } = await make();
    r.goto(actionFrame(model, 'moveTo') - 1);
    drawBoard.mockClear();
    r.step(1);
    expect(rafQueue.size).toBe(0);
    expect(lastDraw().visuals).toBeUndefined();
    r.jumpAction(1);
    expect(rafQueue.size).toBe(0);
    for (const call of drawBoard.mock.calls) expect((call[1] as DrawOpts).visuals).toBeUndefined();
    r.dispose();
  });
  it('自動播放仍會一步一步往前（只是沒有補間），每一步停 350ms', async () => {
    reduced = true;
    const { r, model } = await make();
    r.goto(actionFrame(model, 'moveTo') - 1);
    r.togglePlay();
    flush(0); // 立刻前進到動作格
    expect(r.index).toBe(actionFrame(model, 'moveTo'));
    flush(16);
    flush(16 + 349);
    expect(r.index).toBe(actionFrame(model, 'moveTo'));
    flush(16 + 350);
    expect(r.index).toBe(actionFrame(model, 'moveTo') + 1);
    for (const call of drawBoard.mock.calls) expect((call[1] as DrawOpts).visuals).toBeUndefined();
    r.dispose();
  });
});

describe('自動播放的節奏配合動畫長度', () => {
  it('沒有動畫的步驟每步 350ms；有動畫的步驟停「動畫長度＋250ms」', async () => {
    const { r, model } = await make();
    const mv = actionFrame(model, 'moveTo');
    r.goto(mv - 2);
    r.togglePlay();
    flush(0);
    expect(r.index).toBe(mv - 1); // 立刻播第一步（執行某一行）
    flush(16);
    flush(16 + 349);
    expect(r.index).toBe(mv - 1);
    flush(16 + 350);
    expect(r.index).toBe(mv); // 換到移動格，動畫開始
    expect(lastDraw().visuals).toBeDefined();
    const dwell = 2 * STEP_MS + 250; // 騎兵走 2 格
    flush(1000);
    flush(1000 + dwell - 1);
    expect(r.index).toBe(mv);
    flush(1000 + dwell);
    expect(r.index).toBe(mv + 1);
    r.dispose();
  });
  it('播到最後一格自動停下，按鈕變回「播放」；再按一次從頭播', async () => {
    const { r, model } = await make();
    r.goto(model.length - 2);
    r.togglePlay();
    let ts = 0;
    for (let i = 0; i < 400 && rafQueue.size > 0; i += 1) flush((ts += 16));
    expect(r.index).toBe(model.length - 1);
    expect(rafQueue.size).toBe(0); // 停了，不空轉
    r.togglePlay();
    expect(r.index).toBe(0);
    expect(rafQueue.size).toBe(1);
    r.dispose();
  });
  it('暫停：不再往前，但正在播的動畫會自然播完', async () => {
    const { r, model } = await make();
    const mv = actionFrame(model, 'moveTo');
    r.goto(mv - 1);
    r.togglePlay();
    flush(0);
    expect(r.index).toBe(mv);
    r.togglePlay(); // 暫停
    flush(16);
    flush(16 + STEP_MS);
    expect(lastDraw().visuals?.get('knight-01')?.x).toBeGreaterThan(0);
    flush(16 + STEP_MS * 2 + 5);
    expect(lastDraw().visuals).toBeUndefined();
    flush(10_000);
    expect(r.index).toBe(mv);
    expect(rafQueue.size).toBe(0);
    r.dispose();
  });
});

describe('dispose：取消 rAF，不留洩漏', () => {
  it('動畫進行中 dispose：取消已排的那一幀，之後任何 rAF 回呼都不再繪製', async () => {
    const { r, model } = await make();
    r.goto(actionFrame(model, 'moveTo') - 1);
    r.step(1);
    expect(rafQueue.size).toBe(1);
    const pending = [...rafQueue.keys()];
    drawBoard.mockClear();
    r.dispose();
    expect(cancelled).toEqual(pending);
    expect(rafQueue.size).toBe(0);
    flush(0);
    flush(1000);
    expect(drawBoard).not.toHaveBeenCalled();
  });
  it('自動播放中 dispose：取消 rAF，之後 togglePlay／step 也不會重新排程', async () => {
    const { r } = await make();
    r.togglePlay();
    expect(rafQueue.size).toBe(1);
    r.dispose();
    expect(cancelled).toHaveLength(1);
    expect(rafQueue.size).toBe(0);
    r.togglePlay();
    r.step(1);
    r.jumpAction(1);
    expect(rafQueue.size).toBe(0);
  });
  it('沒有排程中的 rAF 時 dispose 不會亂呼叫 cancelAnimationFrame；重複 dispose 沒問題', async () => {
    const { r } = await make();
    r.dispose();
    r.dispose();
    expect(cancelled).toEqual([]);
  });
  it('圖片載入的訂閱也一併取消（dispose 後圖載好不會重繪）', async () => {
    const canvas = await import('./board-canvas');
    const base = canvas.boardArtListenerCount();
    const { r } = await make();
    expect(canvas.boardArtListenerCount()).toBe(base + 1);
    r.dispose();
    expect(canvas.boardArtListenerCount()).toBe(base);
  });
});
