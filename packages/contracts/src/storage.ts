/**
 * 儲存層契約（WP3 實作於 GAS；WP2 呼叫）。
 *
 * ── 傳輸 ──
 * 工作台（WP2）打包成單一 HTML，由同一個 GAS Web App 以 HtmlService 提供，
 * 前端一律透過 google.script.run 呼叫下列函式（同源，無 CORS）。
 * 部署設定：「以使用者身分執行」＝否（以老師身分執行）、「存取權」＝學校網域。
 * 後端以 Session.getActiveUser().getEmail() 取得學生身分；前端永遠不送 email。
 * 本機開發時 WP2 使用 MockStorage（實作同一介面、存在記憶體）。
 *
 * ── 寫入 ──
 * 所有寫入 append-only，以 submissionId 作冪等鍵去重；忙碌時回 retryAfterMs，
 * 前端先存 localStorage，再以「retryAfterMs × (1 + 0–0.5 隨機抖動)」指數退避重試，最多 6 次。
 *
 * 學生在對戰、排行、幽靈名單中一律以匿名代號（alias）顯示。
 */

import type { Difficulty } from './level';
import type { Outcome, TestReport } from './trace';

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
  /** 被引用的那場對戰的 seed（可重現驗證） */
  battleSeed: number;
  reason: ExitTicketReason;
  /** 一句說明（≤ 100 字） */
  note: string;
  /** 未完成關卡者改診斷 Level.sampleBug */
  diagnosedSample: boolean;
  /**
   * 前端（WP2）檢核結果：
   * - 一般出場單：line 是否出現在該 trace 的 exec／action 步驟中；
   * - 診斷範例：line === sampleBug.bugLine。
   * 儲存層沒有 trace 與關卡 JSON，只信任此欄位；老師可用 battleSeed 重現抽查。
   */
  lineVerified: boolean;
  /** 僅診斷範例時有值：reason === sampleBug.expectedReason */
  reasonMatched?: boolean;
}

/**
 * 出場單三級制（WP3 只用 ExitTicket 自帶欄位自動初評，老師可覆寫）：
 *   0 = 未交；
 *   2 = lineVerified 且 note ≥ 8 字，且（非診斷範例，或 reasonMatched === true）；
 *   1 = 其他有交的情況（含診斷範例 reasonMatched === false）。
 * 學期成績取最高 10 週平均。
 */
export type ExitTicketLevel = 0 | 1 | 2;

/** 對戰摘要（完整 trace 不上傳，靠 code + seed 重現） */
export interface BattleSummary {
  seed: number;
  actionPointsPerTurn: number;
  outcome: Outcome;
  turns: number;
  /** 幽靈／PvP 時對手的 codeHash */
  opponentCodeHash?: string;
}

interface SubmissionBase {
  /** 前端產生的 UUID v4，作為冪等鍵；重試時沿用同一個 */
  submissionId: string;
  classId: string;
  levelId: string;
  difficulty: Difficulty;
  /** 程式碼上限 20,000 字元（試算表單格 50,000 字元上限內） */
  code: string;
  /** SHA-256(code) hex，用於去重與幽靈對戰版本 */
  codeHash: string;
  clientCreatedAt: string; // ISO 8601
  clientVersion: string;
  /** 編輯器偵測到的大段貼上事件數（單次貼上 ≥ 80 字元算一次），防 AI 代寫參考 */
  pasteEvents: number;
}

export type Submission =
  | (SubmissionBase & { kind: 'tests'; report: TestReport })
  | (SubmissionBase & { kind: 'battle'; summary: BattleSummary })
  | (SubmissionBase & { kind: 'exit-ticket'; ticket: ExitTicket })
  /** 進階課的 AI 提交，進入批次結算與幽靈名單 */
  | (SubmissionBase & { kind: 'ai' });

export interface SubmitResponse {
  ok: boolean;
  /** 重複提交（同 submissionId）也回 ok:true, duplicate:true */
  duplicate?: boolean;
  /** 伺服器忙碌（拿不到鎖或併發上限）時回 retryAfterMs */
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
  draws: number;
  titles: string[];   // 稱號，不計分
}

/** 進階課批次結算：老師端取全班最新 AI */
export interface ClassAIEntry {
  alias: string;
  codeHash: string;
  code: string;
  submittedAt: string;
}

/** 老師端在瀏覽器跑完批次對戰後回寫的一列結果 */
export interface BatchResultRow {
  /** 一次批次結算的 UUID；去重鍵 = (batchId, playerAlias, opponentAlias, seed) */
  batchId: string;
  classId: string;
  levelId: string;
  /** 以 alias 歸屬戰績（不同學生可能交出相同 codeHash） */
  playerAlias: string;
  opponentAlias: string;
  playerCodeHash: string;
  opponentCodeHash: string;
  seed: number;
  outcome: Outcome;         // 以 player 視角
  turns: number;
}

export type Role = 'student' | 'teacher';

export interface StorageApi {
  // ── 學生 ──
  whoami(): Promise<{ alias: string; classId: string; role: Role }>;
  submit(s: Submission): Promise<SubmitResponse>;
  listGhosts(levelId: string, limit?: number): Promise<GhostEntry[]>;
  leaderboard(classId: string): Promise<LeaderboardRow[]>;

  // ── 老師（後端檢查 role === 'teacher'，否則回錯誤）──
  listClassAIs(classId: string, levelId: string): Promise<ClassAIEntry[]>;
  submitBatchResults(rows: BatchResultRow[]): Promise<SubmitResponse>;
  /** 回傳 CSV 字串，欄位順序 = GRADE_CSV_COLUMNS */
  exportGradesCsv(classId: string): Promise<string>;
}

/** 成績 CSV 欄位（老師一鍵匯出）——欄位順序即合約；每位學生每關一列 */
export const GRADE_CSV_COLUMNS = [
  'email',
  'alias',
  'classId',
  'levelId',
  'basicPassed',
  'basicTotal',
  'hardPassed',
  'hardTotal',
  'usedSkeleton',
  'exitTicketLevel', // ExitTicketLevel：0/1/2
  'pasteEvents',
  'lastSubmittedAt',
] as const;
