/**
 * 學生程式可以使用的全域函式（在 Web Worker 沙箱內注入）。
 * 學生只能透過這些函式行動或查詢，不能直接改戰場狀態。
 *
 * ── AP 與回合 ──
 * - 每回合學生單位的 AP = 本關換到的點數（見 level.ts 的 AP 換算）。
 * - moveTo、attack「成功」各花 1 AP；失敗（ok:false）不花 AP。
 * - 引擎在學生單位的回合內重複呼叫 onTurn()：只要「上一次呼叫至少花了 1 AP」且「AP 還有剩」
 *   就再呼叫一次，每回合最多 4 次。沒學過迴圈的學生也能用完 AP；一次呼叫沒花 AP 就結束回合。
 * - 回合順序：學生單位先動，再輪到敵方單位，敵方依 id 字典序逐一行動。
 *
 * ── 勝負判定時機 ──
 * - 每次「成功的行動」之後立即判定 eliminate（敵方全滅）、reach（到達目標格）、
 *   以及學生單位陣亡；一旦分出勝負，戰鬥立刻結束，不再續呼 onTurn，也不讓後續單位行動。
 * - survive 與 maxTurns 在「整個回合（雙方都動完）結束時」判定。
 *
 * ── 錯誤處理（零基礎友善）──
 * - 行動失敗一律回傳 ActionResult，不丟例外。
 * - 查詢函式收到 undefined／null 參數時回傳安全值（distance → Infinity、inRange → false），不丟例外。
 *
 * ── moveTo 路徑規則 ──
 * - 參數須為整數；非整數或非數字 → INVALID_ARGUMENT（不花 AP）。
 * - 目的地在棋盤外 → OUT_OF_BOARD；已在目的地 → NO_MOVE（皆不花 AP）。
 * - 路徑固定「先沿 x 軸、再沿 y 軸」一格一格走，最多 self.move 格；不會自動繞路或換軸。
 * - 下一格是障礙物、其他單位或棋盤外就停下：
 *     走了 ≥ 1 格 → ok:true，reason:'BLOCKED'（花 1 AP）；
 *     一格都沒走 → ok:false，reason:'BLOCKED'（不花 AP）。
 * - 沒被擋但步數用完而未到達 → ok:true、無 reason（花 1 AP）。
 *
 * ── attack 規則 ──
 * - target 可傳 UnitView 或 id 字串；找不到、是自己或友軍 → INVALID_TARGET。
 * - 已陣亡 → TARGET_DEAD；超出射程 → OUT_OF_RANGE（皆不花 AP）。
 * - 傷害 = self.atk；若關卡有 crit 規則則以 seed 決定是否暴擊（見 level.ts LevelRules）。
 */

import type { Point, UnitState } from './board';

export type ActionFailReason =
  | 'NO_AP'            // 行動點用完
  | 'OUT_OF_RANGE'     // 目標不在攻擊距離內
  | 'TARGET_DEAD'      // 目標已陣亡
  | 'INVALID_TARGET'   // 找不到目標、目標是自己或友軍
  | 'BLOCKED'          // 路徑被擋（見 moveTo 規則；可能 ok:true）
  | 'NO_MOVE'          // 已經在目的地
  | 'OUT_OF_BOARD'     // 目的地在棋盤外
  | 'INVALID_ARGUMENT'; // 參數型別錯誤（例如傳字串或小數）

export interface ActionResult {
  ok: boolean;
  reason?: ActionFailReason;
  /** 給學生看的中文說明，例如「黃巾兵不在攻擊範圍內（距離 3，射程 1）」 */
  message: string;
  /** 實際花掉的 AP（0 或 1） */
  apSpent: 0 | 1;
}

/** 唯讀單位視圖（深拷貝，學生改了也不影響戰場） */
export type UnitView = Readonly<UnitState>;

export interface StudentApi {
  // ── 查詢（不花 AP）──
  getSelf(): UnitView;
  /** 只回傳存活的敵人，依 id 字典序排序（關卡 id 一律補零，如 slime-01） */
  getEnemies(): UnitView[];
  /** 存活的友軍，不含自己，依 id 排序 */
  getAllies(): UnitView[];
  distance(a: Point, b: Point): number;
  inRange(target: Point): boolean;  // distance(self, target) <= self.range
  getTurn(): number;
  getAP(): number;                  // 本回合剩餘 AP

  // ── 行動（成功各花 1 AP）──
  moveTo(x: number, y: number): ActionResult;
  attack(target: UnitView | string): ActionResult;

  // ── 除錯 ──
  /** 輸出到重播的「紀錄」面板，不影響戰鬥 */
  log(...values: unknown[]): void;
}

/** 學生程式的進入點（battle 模式）。敵方程式（enemyAI.code、opponentCode）使用同一個進入點。 */
export const STUDENT_ENTRY_POINT = 'onTurn';

/**
 * task 模式（runTests）只注入「純函式」：distance、log。
 * getSelf／getEnemies／moveTo 等與戰場有關的函式在 task 模式不存在，
 * 呼叫會得到 ReferenceError，由 WP2 轉譯為中文。
 */
export const TASK_MODE_GLOBALS = ['distance', 'log'] as const;

/**
 * 敵方程式（關卡 enemyAI.code、幽靈對戰與 PvP 的 opponentCode）的執行規則：
 * - 與學生程式相同的 API 與 onTurn() 進入點、相同的重複呼叫規則。
 * - 視角反轉：getSelf() 是正在行動的那個敵方單位，getEnemies() 是 player 隊伍。
 * - 每個敵方單位各自執行一次回合（依 id 字典序），共用同一份程式碼但各自的 AP。
 *
 * 下學期的生命週期回呼（onDamaged 等）與 JSON 戰術設定留待 schemaVersion 2，v1 不實作。
 */
