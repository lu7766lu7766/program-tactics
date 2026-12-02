/** 引擎回傳的錯誤：只有英文原文（raw），中文轉譯由 WP2 負責。line／column 皆為 1-based。 */
export interface RawError {
  raw: string;
  line: number | null;
  column: number | null;
}

/** 超過 maxSteps 時丟出（疑似無窮迴圈） */
export class StepLimitError extends Error {
  readonly limit: number;
  constructor(limit: number) {
    super(`Step limit exceeded (${limit} steps); possible infinite loop`);
    this.name = 'StepLimitError';
    this.limit = limit;
  }
}

/** 戰鬥已分出勝負時，由插樁 hook 丟出以中止學生程式的剩餘部分；不是錯誤。 */
export const BATTLE_OVER: unique symbol = Symbol('battle-over');

/** 把任意被丟出的值轉成英文原文，例如 "TypeError: Cannot read properties of undefined (reading 'x')" */
export function describeError(e: unknown): string {
  if (e instanceof StepLimitError) return `${e.name}: ${e.message}`;
  if (e !== null && typeof e === 'object' && 'message' in e) {
    const name = (e as { name?: unknown }).name;
    return `${typeof name === 'string' ? name : 'Error'}: ${String((e as { message: unknown }).message)}`;
  }
  try {
    return `Uncaught ${String(e)}`;
  } catch {
    return 'Uncaught exception';
  }
}
