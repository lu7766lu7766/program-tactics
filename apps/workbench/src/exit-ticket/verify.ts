/**
 * 出場單：lineVerified 與出場單組裝（storage.ts 的規則由前端計算）。
 *  - 一般出場單：line 是否出現在該 trace 的 exec／action 步驟中；
 *  - 診斷範例：line === sampleBug.bugLine，另算 reasonMatched = reason === sampleBug.expectedReason。
 */

import type { ExitTicket, ExitTicketLevel, ExitTicketReason, PublicLevel, Trace } from '@pt/contracts';
import { EXIT_TICKET_REASONS } from '@pt/contracts';

export const NOTE_MAX_LENGTH = 100;
/** 三級制「2」要求的最少說明字數（storage.ts） */
export const NOTE_MIN_FOR_FULL = 8;

/** 出場單選項的中文標籤（順序即顯示順序） */
export const REASON_LABELS: Record<ExitTicketReason, string> = {
  condition: '條件寫錯',
  'loop-range': '迴圈範圍錯',
  'stale-variable': '變數沒更新',
  'call-order': '呼叫順序錯',
  'bad-number': '數值設定不佳',
  other: '其他',
};

export const REASON_OPTIONS: Array<{ value: ExitTicketReason; label: string }> = EXIT_TICKET_REASONS.map((value) => ({
  value,
  label: REASON_LABELS[value],
}));

/** trace 中「真的被執行到」的行號（exec 與 action 步驟） */
export function executedLines(trace: Pick<Trace, 'steps'>): Set<number> {
  const lines = new Set<number>();
  for (const s of trace.steps) {
    if (s.kind === 'exec' || s.kind === 'action') lines.add(s.line);
  }
  return lines;
}

export type LineVerifyInput =
  | { diagnosedSample: false; trace: Pick<Trace, 'steps'>; line: number }
  | { diagnosedSample: true; sampleBug: Pick<PublicLevel['sampleBug'], 'bugLine'>; line: number };

export function computeLineVerified(input: LineVerifyInput): boolean {
  if (input.diagnosedSample) return input.line === input.sampleBug.bugLine;
  return executedLines(input.trace).has(input.line);
}

export interface BuildTicketInput {
  level: Pick<PublicLevel, 'sampleBug'>;
  /** 學生點選行號時使用的 trace（診斷範例時為 sampleBug 的 trace） */
  trace: Pick<Trace, 'steps' | 'seed'>;
  line: number;
  stepSeq: number;
  reason: ExitTicketReason;
  note: string;
  diagnosedSample: boolean;
}

export function buildExitTicket(input: BuildTicketInput): ExitTicket {
  const note = input.note.trim().slice(0, NOTE_MAX_LENGTH);
  const lineVerified = computeLineVerified(
    input.diagnosedSample
      ? { diagnosedSample: true, sampleBug: input.level.sampleBug, line: input.line }
      : { diagnosedSample: false, trace: input.trace, line: input.line },
  );
  const ticket: ExitTicket = {
    line: input.line,
    stepSeq: input.stepSeq,
    battleSeed: input.trace.seed,
    reason: input.reason,
    note,
    diagnosedSample: input.diagnosedSample,
    lineVerified,
  };
  if (input.diagnosedSample) ticket.reasonMatched = input.reason === input.level.sampleBug.expectedReason;
  return ticket;
}

/** 送出前的檢查；回傳 null 表示可送出，否則是給學生看的中文提示 */
export function validateTicketDraft(draft: {
  line: number | null;
  stepSeq: number | null;
  reason: ExitTicketReason | null;
  note: string;
}): string | null {
  if (draft.line === null || draft.stepSeq === null) return '請先在重播裡點一下程式碼的行號，選出你覺得最關鍵的那一行。';
  if (draft.reason === null) return '請選一個錯誤原因。';
  const note = draft.note.trim();
  if (note.length === 0) return '請用一句話說明你為什麼這樣判斷。';
  if (note.length > NOTE_MAX_LENGTH) return `說明太長了，請控制在 ${NOTE_MAX_LENGTH} 字以內。`;
  return null;
}

/** 與 storage.ts 的自動初評一致，只用來在 UI 上預告（儲存層才是正式初評） */
export function previewExitTicketLevel(t: ExitTicket): ExitTicketLevel {
  const okNote = t.note.length >= NOTE_MIN_FOR_FULL;
  const okReason = !t.diagnosedSample || t.reasonMatched === true;
  return t.lineVerified && okNote && okReason ? 2 : 1;
}
