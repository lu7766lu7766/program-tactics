/**
 * 引擎對外介面（WP1 實作、WP2 呼叫）。
 * 全部在 Web Worker 內執行；主執行緒只拿到可序列化結果。
 */

import type { Difficulty, PublicLevel } from './level';
import type { TestReport, Trace } from './trace';

export interface SandboxLimits {
  /** 單次 onTurn／單題測資的最大陳述式步數（插樁計數），預設 200_000 */
  maxSteps: number;
  /** 整場的牆鐘時間上限（毫秒），預設 2000；超過則終止 Worker，outcome = 'timeout' */
  timeoutMs: number;
  /** Trace 最多記錄幾步，預設 5000；超過後 truncated = true */
  maxTraceSteps: number;
}

export const DEFAULT_LIMITS: SandboxLimits = {
  maxSteps: 200_000,
  timeoutMs: 2000,
  maxTraceSteps: 5000,
};

export interface RunTestsInput {
  /** 引擎不需要標準解；傳完整 Level 也相容 */
  level: PublicLevel;
  code: string;
  usedSkeleton: boolean;
  /** 題目變體 id（"v0" = task.tests，"v1"… = task.variants）；省略 = "v0" */
  variantId?: string;
  limits?: Partial<SandboxLimits>;
}

export interface RunBattleInput {
  /** 引擎不需要標準解；傳完整 Level 也相容 */
  level: PublicLevel;
  difficulty: Difficulty;
  code: string;
  actionPointsPerTurn: number;
  /** 相同 level + code + seed + opponent = 相同結果（可重現） */
  seed: number;
  /** 幽靈對戰／PvP：用另一份學生程式取代關卡的 enemyAI */
  opponentCode?: string;
  /** 對手每回合 AP；預設沿用關卡的 enemyActionPointsPerTurn */
  opponentActionPointsPerTurn?: number;
  limits?: Partial<SandboxLimits>;
}

export type CheckResult =
  | { ok: true }
  | { ok: false; line: number | null; column: number | null; raw: string };

export interface Engine {
  runTests(input: RunTestsInput): Promise<TestReport>;
  runBattle(input: RunBattleInput): Promise<Trace>;
  /** 語法檢查（不執行），給編輯器即時提示用 */
  check(code: string): Promise<CheckResult>;
}
