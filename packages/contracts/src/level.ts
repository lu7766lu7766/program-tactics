/**
 * 關卡設定檔（WP4 產出、WP1 讀取、WP2 顯示）。
 * 一個檔案 = 一個單位的一個關卡，含一般與困難兩種難度。
 * 檔名慣例：content/levels/<course>-s<semester>-u<unit>.json，例如 js-s1-u04.json
 */

import type { BoardSpec, UnitSpec } from './board';

export const LEVEL_SCHEMA_VERSION = 1;

export type Course = 'js' | 'gas';
export type Difficulty = 'normal' | 'hard';

export interface TestCase {
  id: string;                 // 關卡內唯一，例如 "t1"
  /** 給學生看的中文描述，例如「敵人距離 1 時應該回傳 true」 */
  label: string;
  /** 呼叫 functionName 的參數（JSON 可序列化） */
  args: unknown[];
  /** 期望回傳值，以深度相等比對 */
  expected: unknown;
  /** basic = 換基本 AP；hard = 困難測資，換額外 AP 與稱號 */
  tier: 'basic' | 'hard';
}

export interface LevelTask {
  /** 學生要實作的函式名稱，例如 "canAttack" */
  functionName: string;
  tests: TestCase[];
  /**
   * AP 換算：基本 AP = round(basicPassed / basicTotal * 3)，最低 0、最高 3。
   * 全部困難測資通過再 +1（上限 4）。
   * 使用保底骨架時，AP 上限固定為 1。
   */
}

export interface Hints {
  concept: string;   // 第一層：概念提示
  pseudo: string;    // 第二層：虛擬碼
  fillIn: string;    // 第三層：填空版程式（第 18 分鐘解鎖）
}

/** 保底骨架：第 18 分鐘解鎖，學生只需填一個關鍵行 */
export interface Skeleton {
  /** 完整骨架程式，關鍵行以 `/*__*\/` 標記空格 */
  code: string;
  /** 空格所在行號（1-based），供前端高亮 */
  blankLine: number;
  /** 填空正確才給的 AP（固定 1） */
  actionPoints: 1;
}

export type WinCondition =
  | { type: 'eliminate' }                                  // 擊敗所有敵人
  | { type: 'survive'; turns: number }                     // 撐過 N 回合
  | { type: 'reach'; x: number; y: number };               // 走到指定格

export interface LevelRules {
  /** 暴擊：機率 0–1、倍率；引擎以 seed 決定，可重現 */
  crit?: { chance: number; multiplier: number };
}

export interface BattleSpec {
  board: BoardSpec;
  units: UnitSpec[];
  /** 敵方 AI：內建名稱，或一段 JS（同樣在沙箱跑） */
  enemyAI: { builtin: 'idle' | 'chaser' | 'kiter' | 'guard' } | { code: string };
  winCondition: WinCondition;
  maxTurns: number;
  rules?: LevelRules;
}

export interface LevelVariant {
  task: LevelTask;
  battle: BattleSpec;
}

export interface Level {
  schemaVersion: typeof LEVEL_SCHEMA_VERSION;
  id: string;                // 例如 "js-s1-u04"
  course: Course;
  semester: 1 | 2;
  unit: number;              // 1–16
  title: string;             // 中文關卡名
  concept: string;           // 本關概念，例如「條件判斷 if / else」
  /** 7 分鐘示範用的重點（老師簡報大綱），條列 */
  teacherNotes: string[];
  starterCode: string;
  hints: Hints;
  skeleton: Skeleton;
  variants: Record<Difficulty, LevelVariant>;
  /** 標準解（老師版）；缺課學生可在下一關載入 */
  solution: string;
}
