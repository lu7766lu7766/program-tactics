/** 單次貼上達到這個字元數，就算一次「大段貼上」事件（storage.ts：pasteEvents，防 AI 代寫參考） */
export const PASTE_THRESHOLD = 80;

export function isLargePaste(text: string | null | undefined, threshold = PASTE_THRESHOLD): boolean {
  return typeof text === 'string' && text.length >= threshold;
}

/** 計數器：記錄大段貼上次數，可序列化／還原 */
export class PasteCounter {
  constructor(private n = 0) {}
  get count(): number {
    return this.n;
  }
  /** 回傳這次貼上是否被計入 */
  record(text: string | null | undefined): boolean {
    if (!isLargePaste(text)) return false;
    this.n += 1;
    return true;
  }
  /** 編輯器已經確認這是一次大段貼上時直接累加 */
  bump(): void {
    this.n += 1;
  }
  reset(n = 0): void {
    this.n = n;
  }
}
