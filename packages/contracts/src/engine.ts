/**
 * 引擎對外介面（WP1 實作、WP2 呼叫）。
 * 全部在 Web Worker 內執行；主執行緒只拿到可序列化結果。
 */

import type { Difficulty, Level } from './level';
import type { TestReport, Trace } from './trace';

export interface SandboxLimits {
  /** 單次執行的最大陳述式步數（插樁計數），預設 200_000 */
  maxSteps: number;
  /** 牆鐘時間上限（毫秒），預設 2000；超過則終止 Worker */
  timeoutMs: number;
}

export interface RunTestsInput {
  level: Level;
  difficulty: Difficulty;
  code: string;
  usedSkeleton: boolean;
  limits?: Partial<SandboxLimits>;
}

export interface RunBattleInput {
  level: Level;
  difficulty: Difficulty;
  code: string;
  actionPointsPerTurn: number;
  /** 相同 seed + 相同程式 = 相同結果（可重現） */
  seed: number;
  /** 幽靈對戰／PvP：用另一份學生程式取代關卡的 enemyAI */
  opponentCode?: string;
  limits?: Partial<SandboxLimits>;
}

export interface Engine {
  runTests(input: RunTestsInput): Promise<TestReport>;
  runBattle(input: RunBattleInput): Promise<Trace>;
  /** 語法檢查（不執行），給編輯器即時提示用 */
  check(code: string): Promise<{ ok: true } | { ok: false; line: number | null; raw: string }>;
}
