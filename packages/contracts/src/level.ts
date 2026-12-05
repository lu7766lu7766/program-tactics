/**
 * 關卡設定檔（WP4 產出、WP1 讀取、WP2 顯示）。
 * 一個檔案 = 一個單位的一個關卡；測資共用，一般／困難只差戰場。
 * 檔名慣例：content/levels/<course>-s<semester>-u<unit 兩位數>.json，例如 js-s1-u04.json
 * 關卡索引：content/levels/index.json（型別見 LevelIndex）。
 */

import type { BoardSpec, UnitSpec } from './board';
import type { ExitTicketReason } from './storage';

/**
 * 關卡 schema 版本：1 = 上學期（無生命週期回呼）；2 = 下學期（啟用 onBattleStart／onDamaged／onEnemyDefeated 與 getBoard）。
 * 引擎依 Level.schemaVersion 決定行為，v1 關卡的行為與 Trace 必須與升版前位元組級一致。
 */
export const LEVEL_SCHEMA_VERSIONS = [1, 2] as const;
export type LevelSchemaVersion = (typeof LEVEL_SCHEMA_VERSIONS)[number];
/** 最新版本（新關卡的預設值；既有上學期關卡維持 1） */
export const LEVEL_SCHEMA_VERSION = 2;

export type Course = 'js' | 'gas';
export type Difficulty = 'normal' | 'hard';

export interface TestCase {
  id: string;                 // 關卡內唯一，例如 "t1"、"h1"
  /** 給學生看的中文描述，例如「敵人距離 1 時應該回傳 true」 */
  label: string;
  /** 呼叫 functionName 的參數（JSON 可序列化） */
  args: unknown[];
  /** 期望回傳值，以深度相等比對 */
  expected: unknown;
  /** basic = 換基本 AP；hard = 困難測資，換額外 AP 與稱號 */
  tier: 'basic' | 'hard';
}

/**
 * AP 換算（WP1 實作，WP2 顯示）：
 *   basicAP = round(basicPassed / basicTotal * 3)，範圍 0–3（basicTotal 必須 ≥ 1）。
 *   bonusAP = (basicPassed === basicTotal 且 hardTotal > 0 且 hardPassed === hardTotal) ? 1 : 0。
 *   （v1.3：basic 沒全過就不給困難加分，避免「固定回傳某個值」湊到加分）
 *
 * 內容規則（WP4 必須以測試保證）：starterCode 不得通過任何一題 basic 測資，
 * 也就是什麼都沒改時 AP 必須為 0。
 *   AP = basicAP + bonusAP，上限 4。
 *   使用保底骨架（usedSkeleton）時：AP = basicPassed === basicTotal ? 1 : 0。
 */
export interface LevelTask {
  /** 學生要實作的函式名稱，例如 "canAttack" */
  functionName: string;
  /** v0（老師示範版）的測資；其他版本見 variants */
  tests: TestCase[];
  /**
   * 題目變體（v1…vN；正式內容目標 ≥ 6 個，下限由 content 測試的 MIN_VARIANTS 控制）：每個學生依帳號雜湊分到其中一個，數字各不相同以防照抄。
   * "v0" 保留給 tests／Level.params（老師示範版），不會出現在這個陣列。
   * 詳見 docs/design-variants-toolbox.md。
   */
  variants: TaskVariant[];
}

/** 題目變體的佔位符值型別（字串值不得含換行） */
export type VariantParams = Record<string, number | string>;

/**
 * 一個題目變體。佔位符 `{{key}}` 可出現在 starterCode、hints.*、TestCase.label、skeleton.code，
 * 以 params 替換；sampleBug.code 不得含佔位符；solution 只有常數型關卡可含佔位符。
 * 不得有任何答案欄位（會進前端）。
 */
export interface TaskVariant {
  /** "v1"…；"v0" 保留給 task.tests（老師示範版） */
  id: string;
  params: VariantParams;
  /** 與 task.tests 相同的 id 集合、相同 tier 分布，期望值依本版 params 明寫 */
  tests: TestCase[];
}

/** v0（老師示範版）的 variantId */
export const BASE_VARIANT_ID = 'v0';

/** 兵書條目的種類 */
export type ToolboxKind = 'function' | 'property' | 'syntax' | 'operator' | 'value';

/**
 * 兵書（工具箱）條目：全域字典 content/toolbox.json。
 * 禁止 `{{key}}` 佔位符；example < 80 字元，不得是任何關卡任務的答案。
 */
export interface ToolboxEntry {
  /** 例如 "fn-distance"、"syntax-if"、"op-lte"、"prop-alive" */
  id: string;
  /** 給學生看的標題，例如 "distance(a, b)"、"Math.ceil(數字)" */
  name: string;
  kind: ToolboxKind;
  /** 一兩句白話，零基礎看得懂 */
  desc: string;
  /** < 80 字元範例；不提供一鍵複製 */
  example: string;
  /** 例如 "→ 3" */
  result?: string;
  /** 覆蓋測試用的語意鍵，例如 "fn:distance"、"op:<="、"syntax:if"、"prop:alive"、"value:boolean" */
  covers: string[];
}

export interface Toolbox {
  schemaVersion: 1;
  entries: ToolboxEntry[];
}

/** 關卡引用兵書：new = 本關新教；review = 本關會用、以前教過 */
export interface LevelToolbox {
  new: string[];
  review: string[];
}

/** 三層提示，只是「顯示給學生看的文字」，不能直接載入執行 */
export interface Hints {
  concept: string;   // 第一層：概念提示
  pseudo: string;    // 第二層：虛擬碼
  fillIn: string;    // 第三層：填空版片段（第 18 分鐘解鎖）
}

/**
 * 保底骨架：第 18 分鐘解鎖、可「載入到編輯器」的完整程式（含 task 函式與 onTurn），
 * 只留一個關鍵空格。填對且通過全部 basic 測資才得 1 AP。
 */
export interface Skeleton {
  /** 完整骨架程式，關鍵空格以 `/*__*\/` 標記；必須包含 onTurn() */
  code: string;
  /** 空格所在行號（1-based），供前端高亮 */
  blankLine: number;
  actionPoints: 1;
}

/**
 * 出場單的「範例錯誤」：未完成關卡的學生改診斷這段程式。
 * code 是可執行的錯誤版本，WP2 以固定 seed 跑出 trace 讓學生點行號。
 */
export interface SampleBug {
  code: string;
  /** 重現參數：WP2 與老師都用這三個值跑出同一份 trace */
  seed: number;
  difficulty: Difficulty;
  actionPointsPerTurn: number;
  /** 錯誤所在行（1-based），作為三級制批改依據 */
  bugLine: number;
  expectedReason: ExitTicketReason;
}

export type WinCondition =
  | { type: 'eliminate' }                                  // 擊敗所有敵人
  | { type: 'survive'; turns: number }                     // 撐過 N 回合
  | { type: 'reach'; x: number; y: number };               // 走到指定格

export interface LevelRules {
  /**
   * 暴擊：對雙方所有攻擊都適用。PRNG 一律用 mulberry32(seed)，
   * 每次 attack 成功時抽一次 r ∈ [0,1)，r < chance 即暴擊，傷害 = floor(atk * multiplier)。
   */
  crit?: { chance: number; multiplier: number };
}

export type EnemyAI =
  /** idle 不動；chaser 追最近 player 並攻擊；kiter 保持射程距離攻擊；guard 待在原地、進射程才攻擊 */
  | { builtin: 'idle' | 'chaser' | 'kiter' | 'guard' }
  /** 一段 JS，規則見 student-api.ts 的敵方程式說明 */
  | { code: string };

export interface BattleSpec {
  board: BoardSpec;
  /** 單位 id 編號一律補零，例如 slime-01 */
  units: UnitSpec[];
  enemyAI: EnemyAI;
  /** 每個敵方單位每回合的 AP */
  enemyActionPointsPerTurn: number;
  winCondition: WinCondition;
  /** 到達 maxTurns 仍未分勝負 → draw（survive 條件則為 win） */
  maxTurns: number;
  rules?: LevelRules;
}

export interface Level {
  schemaVersion: LevelSchemaVersion;
  id: string;                // 例如 "js-s1-u04"
  course: Course;
  semester: 1 | 2;
  unit: number;              // 1–16
  title: string;             // 中文關卡名
  concept: string;           // 本關概念，例如「條件判斷 if / else」
  /** 7 分鐘示範用的重點（老師簡報大綱），條列 */
  teacherNotes: string[];
  starterCode: string;
  /** v0（老師示範版）的佔位符值；starterCode／hints／測資 label／skeleton.code 的 {{key}} 以此替換 */
  params: VariantParams;
  /** 兵書引用（本關新教／複習的條目 id，見 content/toolbox.json） */
  toolbox: LevelToolbox;
  task: LevelTask;
  hints: Hints;
  skeleton: Skeleton;
  sampleBug: SampleBug;
  battles: Record<Difficulty, BattleSpec>;
  /** 標準解（老師版）；缺課學生可在下一關載入 */
  solution: string;
}

/**
 * 送到前端（學生瀏覽器）的關卡：去掉標準解與老師講義。
 * 打包前端時必須剝除這兩個欄位；標準解只存在 GAS 後端，經 StorageApi.getSolution 取得。
 */
export type PublicLevel = Omit<Level, 'solution' | 'teacherNotes'>;

/** content/levels/index.json */
export interface LevelIndex {
  /** 索引格式未變，維持 1，與 Level.schemaVersion 脫鉤 */
  schemaVersion: 1;
  levels: Array<{
    id: string;
    course: Course;
    semester: 1 | 2;
    unit: number;
    title: string;
    /** 相對於 content/levels/ 的檔名 */
    file: string;
    /** 試教校準後才設為 true */
    published: boolean;
  }>;
}
