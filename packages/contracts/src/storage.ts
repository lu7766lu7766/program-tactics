/**
 * 儲存層契約（WP3 實作於 GAS；WP2 呼叫）。
 *
 * ── 傳輸（v2）──
 * 工作台（WP2）部署在 Vercel（靜態網站），任何 Google 帳號都能登入。
 * 前端以 RPC（見 rpc.ts）呼叫 GAS Web App 的 doPost：
 *   部署設定「以我身分執行」、「任何人皆可存取」；fetch POST、Content-Type: text/plain、不帶 cookie。
 * 身分一律來自 RPC 的 Session（後端驗證過的 Google 帳號），前端永遠不送 email。
 * 本機開發時 WP2 使用 MockStorage（實作同一介面、存在記憶體）。
 *
 * ── 班級（v2）──
 * 老師名單由站長維護（teachers 分頁）；老師用 createClass 開班取得 6 碼加入代碼，
 * 學生用 joinClass 加入，可同時屬於多個班。凡帶 classId 的呼叫，後端都驗證呼叫者是該班成員
 * （老師端呼叫則驗證是該班的開班老師），不信任前端。未加入任何班的人可自由練習，但前端不呼叫 submit。
 *
 * ── 寫入 ──
 * 所有寫入 append-only，以 submissionId 作冪等鍵去重；忙碌時 RPC 回 BUSY＋retryAfterMs，
 * 前端先存本機（依帳號分開的 localStorage key），再以「retryAfterMs × (1 + 0–0.5 隨機抖動)」指數退避重試，最多 6 次；
 * 遇 AUTH_EXPIRED 則暫停佇列、重新登入後續送，不消耗重試次數。
 * 錯誤一律走 RpcResponse（rpc.ts）；以下回傳型別只描述「成功時」的結果。
 *
 * ── 行為規則（WP3 實作、WP2 依此呈現）──
 * - signIn／whoami 不寫入任何資料表；沒有班級時 classes = []。帳號第一次加入班級時才建立該班的成員紀錄與匿名代號。
 * - 匿名代號以「班」為單位：同一人在不同班有不同 alias；同班內唯一。
 * - joinClass：代碼忽略大小寫；在鎖內檢查班級存在、未封存、人數未滿；失敗 5 次（以帳號計）鎖 10 分鐘 → RPC RATE_LIMITED。
 * - 封存（archived）的班：joinClass 回 { ok:false, reason:'ARCHIVED' }；submit 回 RPC FORBIDDEN；排行、幽靈、匯出、getSolution 仍可查詢。
 * - getSolution：逐關由開班老師開放（setSolutionReleased），學生只拿得到本班已開放的關；
 *   開班老師（需同時 role === 'teacher'）不需開放即可取得。
 * - submitBatchResults：先逐列驗證（classId 是呼叫者開的班、playerAlias／opponentAlias 都是該班成員），全部通過才寫入；任一列不合法整批回 FORBIDDEN／INVALID。
 * - exportGradesCsv：只含該班的學生成員，排除開班老師本人。
 * - 個資：只存 email、顯示名稱、匿名代號與提交內容；刪除申請由站長人工處理，不提供學生自刪 API。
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

/** 成功寫入的結果；忙碌、權限等錯誤走 RpcResponse */
export interface SubmitResponse {
  ok: true;
  /** 重複提交（同 submissionId）時為 true，前端視同成功 */
  duplicate?: boolean;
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

/** 站內角色：teacher = 列在 teachers 分頁的人（可開班）；其他登入者都是 student */
export type Role = 'student' | 'teacher';

/** 加入代碼字母表：去掉易混淆的 0 O 1 I L；長度 6 */
export const JOIN_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const JOIN_CODE_LENGTH = 6;
/** joinClass 失敗 5 次後鎖 10 分鐘（以帳號計） */
export const JOIN_MAX_FAILURES = 5;
export const JOIN_LOCK_MINUTES = 10;
/** 每班人數上限預設值 */
export const DEFAULT_CLASS_CAPACITY = 60;

export interface ClassInfo {
  classId: string;
  name: string;
  /** 呼叫者在這個班的身分 */
  myRole: 'teacher' | 'student';
  /** 呼叫者在這個班的匿名代號（老師也有，用於批次結算顯示） */
  alias: string;
  archived: boolean;
  /** 只有開班老師看得到 */
  joinCode?: string;
  memberCount?: number;
  capacity?: number;
}

export interface WhoAmI {
  /** 已驗證的 Google 帳號（顯示與本機分帳用；不得送回後端當身分） */
  email: string;
  displayName: string;
  role: Role;
  classes: ClassInfo[];
}

export type JoinClassResult =
  | { ok: true; class: ClassInfo }
  /** 業務結果；頻率限制改走 RPC RATE_LIMITED */
  | { ok: false; reason: 'NOT_FOUND' | 'ARCHIVED' | 'FULL' | 'ALREADY_MEMBER' };

export type SolutionResult = { released: true; code: string } | { released: false };

export interface StorageApi {
  // ── 所有登入者 ──
  whoami(): Promise<WhoAmI>;
  joinClass(code: string): Promise<JoinClassResult>;
  /** Submission.classId 必須是呼叫者所屬班級 */
  submit(s: Submission): Promise<SubmitResponse>;
  listGhosts(classId: string, levelId: string, limit?: number): Promise<GhostEntry[]>;
  leaderboard(classId: string): Promise<LeaderboardRow[]>;
  /** 學生：只回傳本班老師已開放的；開班老師：一律回傳 */
  getSolution(classId: string, levelId: string): Promise<SolutionResult>;
  /** 該班已開放標準解的 levelId 清單（班級成員與開班老師皆可查） */
  listReleasedSolutions(classId: string): Promise<string[]>;
  /** 撤銷目前的 Session（共用電腦登出用） */
  signOut(): Promise<{ ok: true }>;

  // ── 老師（後端檢查 role === 'teacher'，班級操作另檢查是開班老師）──
  createClass(name: string): Promise<ClassInfo>;
  setClassArchived(classId: string, archived: boolean): Promise<ClassInfo>;
  resetJoinCode(classId: string): Promise<ClassInfo>;
  setSolutionReleased(classId: string, levelId: string, released: boolean): Promise<{ ok: true }>;
  listClassAIs(classId: string, levelId: string): Promise<ClassAIEntry[]>;
  /** 每一列的 classId 必須是呼叫者開的班，playerAlias／opponentAlias 必須是該班成員 */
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
  'variantId', // 題目變體：沒有測資報告 → 空字串；有報告但缺欄位 → 'v0'
] as const;
