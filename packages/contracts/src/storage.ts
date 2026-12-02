/**
 * 儲存層契約（WP3 實作於 GAS Web App＋試算表；WP2 呼叫）。
 * 所有寫入 append-only，以 submissionId 作冪等鍵去重。
 * 學生在對戰、排行、幽靈名單中一律以匿名代號（alias）顯示。
 */

import type { Difficulty } from './level';
import type { TestReport, Trace } from './trace';

export const EXIT_TICKET_REASONS = [
  'condition',      // 條件寫錯
  'loop-range',     // 迴圈範圍錯
  'stale-variable', // 變數沒更新
  'call-order',     // 呼叫順序錯
  'bad-number',     // 數值設定不佳
  'other',          // 其他
] as const;
export type ExitTicketReason = (typeof EXIT_TICKET_REASONS)[number];

export interface ExitTicket {
  /** 學生在重播中點選的關鍵行號 */
  line: number;
  /** 點選時所在的 trace step seq（證明引用自己的重播） */
  stepSeq: number;
  reason: ExitTicketReason;
  /** 一句說明（≤ 100 字） */
  note: string;
  /** 未完成關卡者改診斷系統提供的範例錯誤 */
  diagnosedSample?: boolean;
}

interface SubmissionBase {
  /** 前端產生的 UUID v4，作為冪等鍵；重試時沿用同一個 */
  submissionId: string;
  /** 學校帳號 email 由後端從 Session 取得，前端不送 */
  classId: string;
  levelId: string;
  difficulty: Difficulty;
  code: string;
  /** SHA-256(code) hex，用於去重與幽靈對戰版本 */
  codeHash: string;
  clientCreatedAt: string; // ISO 8601
  clientVersion: string;
  /** 編輯器偵測到的大段貼上事件數（≥ 80 字元算一次），防 AI 代寫參考 */
  pasteEvents: number;
}

export type Submission =
  | (SubmissionBase & { kind: 'tests'; report: TestReport })
  | (SubmissionBase & { kind: 'battle'; trace: Trace })
  | (SubmissionBase & { kind: 'exit-ticket'; ticket: ExitTicket })
  /** 進階課的 AI 提交，進入批次結算與幽靈名單 */
  | (SubmissionBase & { kind: 'ai' });

export interface SubmitResponse {
  ok: boolean;
  /** 重複提交（同 submissionId）也回 ok:true, duplicate:true */
  duplicate?: boolean;
  /** 伺服器忙碌時回 retryAfterMs，前端依此加抖動退避 */
  retryAfterMs?: number;
  error?: string;
}

export interface GhostEntry {
  alias: string;      // 匿名代號，例如「藍色獅鷲 #07」
  levelId: string;
  codeHash: string;
  code: string;
  submittedAt: string;
}

export interface LeaderboardRow {
  alias: string;
  wins: number;
  losses: number;
  titles: string[];   // 稱號，不計分
}

export interface StorageApi {
  submit(s: Submission): Promise<SubmitResponse>;
  listGhosts(levelId: string, limit?: number): Promise<GhostEntry[]>;
  leaderboard(classId: string): Promise<LeaderboardRow[]>;
  /** 學生查自己的 alias */
  whoami(): Promise<{ alias: string; classId: string }>;
}

/** 成績 CSV 欄位（老師一鍵匯出，WP3 實作）——欄位順序即合約 */
export const GRADE_CSV_COLUMNS = [
  'email',
  'alias',
  'classId',
  'levelId',
  'basicPassed',
  'basicTotal',
  'hardPassed',
  'usedSkeleton',
  'exitTicketLevel', // 三級制：0/1/2
  'pasteEvents',
  'lastSubmittedAt',
] as const;
