import { GRADE_CSV_COLUMNS, type ExitTicket, type ExitTicketLevel } from '@pt/contracts';

export interface GradeCsvRow {
  email: string;
  alias: string;
  classId: string;
  levelId: string;
  basicPassed: number;
  basicTotal: number;
  hardPassed: number;
  hardTotal: number;
  usedSkeleton: boolean;
  exitTicketLevel: ExitTicketLevel;
  pasteEvents: number;
  lastSubmittedAt: string;
  /** 題目變體：沒有測資報告 → ''；有報告但缺欄位 → 'v0'（見 csvVariantId） */
  variantId: string;
}

/** 測資報告的 variantId 轉成 CSV 欄位值：缺欄位或格式不對（舊資料）視為 'v0'。 */
export function csvVariantId(v: unknown): string {
  return typeof v === 'string' && v.length > 0 && v.length <= 32 ? v : 'v0';
}

/**
 * Compute ExitTicketLevel (0 / 1 / 2) according to storage.ts rules:
 * - 0 = not submitted
 * - 2 = lineVerified && note >= 8 chars && (!diagnosedSample || reasonMatched === true)
 * - 1 = all other submitted cases (including diagnosedSample with reasonMatched === false)
 */
export function computeExitTicketLevel(ticket: ExitTicket | undefined): ExitTicketLevel {
  // 歷史資料可能格式異常（例如 ticket 是 {} 或 note 不是字串）：不得拋錯，
  // 一律視為「有交但未達標」= 1；JSON 本身不是物件則視為未交。
  if (typeof ticket !== 'object' || ticket === null || Array.isArray(ticket)) {
    return 0;
  }
  const note: unknown = ticket.note;
  const hasEnoughNote = typeof note === 'string' && note.trim().length >= 8;
  const diagnosisOk = !ticket.diagnosedSample || ticket.reasonMatched === true;
  if (ticket.lineVerified === true && hasEnoughNote && diagnosisOk) {
    return 2;
  }
  return 1;
}

export function escapeCsvCell(value: string | number | boolean): string {
  let str = String(value);
  // 防止 CSV 公式注入：以 = + - @ 或 tab 開頭的文字前面加單引號
  if (typeof value === 'string' && /^[=+\-@\t]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

/**
 * Format grade rows into CSV with exact GRADE_CSV_COLUMNS header and column order.
 */
export function formatGradesCsv(rows: readonly GradeCsvRow[]): string {
  const header = GRADE_CSV_COLUMNS.join(',');
  const lines = rows.map((row) =>
    GRADE_CSV_COLUMNS.map((col) => escapeCsvCell(row[col])).join(','),
  );
  return [header, ...lines].join('\n');
}
