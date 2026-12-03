/**
 * requestAnimationFrame 迴圈：只在 tick 回傳 true（還有事要做）時繼續排下一幀，沒事就不排，不會空轉。
 * dispose 之後保證不會再有任何回呼（取消已排的那一幀，之後 start 也無效）。
 * 沒有 rAF 的環境（Node 測試）退回 16ms 的 setTimeout。
 */

export class FrameLoop {
  private handle: { kind: 'raf' | 'timeout'; id: number | ReturnType<typeof setTimeout> } | null = null;
  private disposed = false;

  /** @param tick 收到時間戳（ms，同 performance.now 的時間軸）；回傳 true 表示下一幀還要再呼叫 */
  constructor(private readonly tick: (ts: number) => boolean) {}

  get running(): boolean {
    return this.handle !== null;
  }

  start(): void {
    if (this.disposed || this.handle !== null) return;
    const cb = (ts?: number): void => {
      this.handle = null;
      if (this.disposed) return;
      const now = ts ?? (typeof performance !== 'undefined' ? performance.now() : Date.now());
      if (this.tick(now)) this.start();
    };
    if (typeof globalThis.requestAnimationFrame === 'function') {
      this.handle = { kind: 'raf', id: globalThis.requestAnimationFrame(cb) };
    } else {
      this.handle = { kind: 'timeout', id: setTimeout(cb, 16) };
    }
  }

  stop(): void {
    const h = this.handle;
    this.handle = null;
    if (!h) return;
    if (h.kind === 'raf') globalThis.cancelAnimationFrame?.(h.id as number);
    else clearTimeout(h.id as ReturnType<typeof setTimeout>);
  }

  dispose(): void {
    this.disposed = true;
    this.stop();
  }
}
