/**
 * Trace JSON：一場對戰的完整紀錄（WP1 產出、WP2 重播）。
 * Trace 只存在瀏覽器記憶體與本機；儲存層只收摘要（BattleSummary），
 * 需要重播時以 code + seed + level 重新執行即可得到相同 trace（引擎必須可重現）。
 */

import type { BattleState, UnitState } from './board';
import type { ActionResult, LifecycleHookName } from './student-api';

/** Trace schema 版本：引擎沿用關卡的 Level.schemaVersion（v1 關卡輸出 1 且不含 event 步驟；v2 關卡輸出 2） */
export const TRACE_SCHEMA_VERSIONS = [1, 2] as const;
export type TraceSchemaVersion = (typeof TRACE_SCHEMA_VERSIONS)[number];
/** 最新版本 */
export const TRACE_SCHEMA_VERSION = 2;

/**
 * JSON 無法表示的值，用標記物件表示，讓前端能和真正的字串區分
 * （例如忘了 return 得到 undefined，和字串 "undefined" 顯示方式不同）。
 */
export type SpecialValue = { $special: 'undefined' | 'NaN' | 'Infinity' | '-Infinity' | 'function' | 'truncated' };

/**
 * 可序列化的變數值；物件／陣列最多 3 層、陣列最多 20 項，
 * 超過的部分以 { $special: 'truncated' } 表示。
 * 學生物件的鍵名不會是 "$special"（引擎遇到時改名為 "$special_"）。
 * 物件超過 20 個鍵時，只保留前 20 個，另加一個鍵 "…"，值為 { $special: 'truncated' }。
 * bigint 與 symbol 以字串表示（例如 "10n"、"Symbol(x)"）。
 */
export type VarValue = null | boolean | number | string | SpecialValue | VarValue[] | { [k: string]: VarValue };

/**
 * 引擎錯誤原文（raw）的固定前綴，WP2 的中文轉譯以此判斷：
 * - 超過 maxSteps：raw 以 "StepLimitError:" 開頭
 * - 超過 timeoutMs（Worker 被終止）：raw 以 "TimeoutError:" 開頭
 * - 敵方程式（enemyAI.code／opponentCode）出錯：raw 以 "[enemy" 開頭——
 *   編譯錯為 "[enemy] <原始錯誤>"，執行錯為 "[enemy <unitId>] <原始錯誤>"
 */
export const ENGINE_ERROR_PREFIX = {
  stepLimit: 'StepLimitError:',
  timeout: 'TimeoutError:',
  enemy: '[enemy',
} as const;

export interface ActionInfo {
  type: 'moveTo' | 'attack';
  args: VarValue[];
}

export interface ActionOutcome {
  result: ActionResult;
  /** attack 成功時的實際傷害 */
  damage?: number;
  crit?: boolean;
  /** 行動後所有單位的狀態（棋盤不變，只存在 Trace.initial） */
  units: UnitState[];
}

/** 每個步驟的 seq = 它在 Trace.steps 陣列中的 0-based 索引（ExitTicket.stepSeq 依此引用）。 */
export type TraceStep =
  /** 學生程式執行到某一行（AST 插樁在每個陳述式與 if/for/while 條件前發出） */
  | {
      seq: number;
      turn: number;
      kind: 'exec';
      line: number;               // 1-based，對應學生原始碼
      /** 該行執行前，可見範圍內的區域變數快照 */
      vars: Record<string, VarValue>;
    }
  /** 學生單位呼叫行動 API */
  | ({ seq: number; turn: number; kind: 'action'; line: number; unitId: string; action: ActionInfo } & ActionOutcome)
  /** 敵方單位的行動；enemyAI 為 code 或 opponentCode 時附行號 */
  | ({ seq: number; turn: number; kind: 'enemy'; line: number | null; unitId: string; action: ActionInfo } & ActionOutcome)
  | { seq: number; turn: number; kind: 'log'; line: number; text: string }
  | {
      seq: number;
      turn: number;
      kind: 'error';
      line: number | null;
      column: number | null;
      /** 原始錯誤（英文）；中文轉譯一律由 WP2 負責 */
      raw: string;
    }
  /**
   * 學生單位的生命週期事件（僅 schemaVersion 2 關卡）：學生有定義該回呼且被觸發時，先記這一步再執行回呼，
   * 回呼內的 exec 步驟緊跟其後。不帶 line、不受 truncated 影響；敵方單位不寫 event（避免洩漏對手程式結構）。
   */
  | {
      seq: number;
      turn: number;
      kind: 'event';
      event: LifecycleHookName;
      unitId: string;
      /** 中文摘要，例如「受到黃巾兵攻擊，扣 4 點傷害（剩餘 14 HP）」 */
      detail: string;
    };

export type Outcome = 'win' | 'lose' | 'draw' | 'error' | 'timeout';

export interface Trace {
  schemaVersion: TraceSchemaVersion;
  levelId: string;
  difficulty: 'normal' | 'hard';
  seed: number;
  actionPointsPerTurn: number;
  /** 學生原始碼（重播時顯示並對行號） */
  code: string;
  initial: BattleState;
  steps: TraceStep[];
  /** 步數超過 SandboxLimits.maxTraceSteps 時為 true，之後只記 action／enemy／event／error，不記 exec */
  truncated: boolean;
  result: {
    outcome: Outcome;
    turns: number;
    /** 中文說明，例如「騎兵在第 5 回合被弓兵擊倒」 */
    reason: string;
  };
}

export interface TestCaseResult {
  id: string;
  passed: boolean;
  actual?: VarValue;
  /** 中文訊息，例如「期望 true，得到 false」；執行錯誤時留空，由 WP2 依 error 轉譯 */
  message: string;
  error?: { raw: string; line: number | null; column: number | null };
}

export interface TestReport {
  levelId: string;
  usedSkeleton: boolean;
  /** 這份報表跑的題目變體 id；選填以相容舊離線佇列（缺欄位視為 "v0"） */
  variantId?: string;
  results: TestCaseResult[];
  basicPassed: number;
  basicTotal: number;
  hardPassed: number;
  hardTotal: number;
  /** 依 level.ts 的 AP 換算規則算出（0–4；用骨架時 0 或 1） */
  actionPoints: number;
}
