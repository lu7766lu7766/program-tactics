/**
 * 學生程式可以使用的全域函式（在 Web Worker 沙箱內注入）。
 * 學生只能透過這些函式行動或查詢，不能直接改戰場狀態。
 *
 * 規則：
 * - 每回合學生單位有 AP（行動點）= 本關測資換到的點數（1–3，困難測資可再 +1，上限 4）。
 * - moveTo、attack 各花 1 AP；AP 用完後再呼叫會回傳 { ok:false, reason:'NO_AP' }，不丟例外。
 * - 查詢函式不花 AP。
 * - 行動失敗一律回傳 ActionResult，不丟例外（零基礎學生不需要 try/catch）。
 */

import type { Point, UnitState } from './board';

export type ActionFailReason =
  | 'NO_AP'            // 行動點用完
  | 'OUT_OF_RANGE'     // 目標不在攻擊距離內
  | 'TARGET_DEAD'      // 目標已陣亡
  | 'BLOCKED'          // 路徑被障礙物或單位擋住（會走到擋住前一格）
  | 'OUT_OF_BOARD'     // 目的地在棋盤外
  | 'INVALID_ARGUMENT'; // 參數型別錯誤（例如傳字串）

export interface ActionResult {
  ok: boolean;
  reason?: ActionFailReason;
  /** 給學生看的中文說明，例如「史萊姆不在攻擊範圍內（距離 3，射程 1）」 */
  message: string;
}

/** 唯讀單位視圖（深拷貝，學生改了也不影響戰場） */
export type UnitView = Readonly<UnitState>;

export interface StudentApi {
  // ── 查詢（不花 AP）──
  getSelf(): UnitView;
  getEnemies(): UnitView[];         // 只回傳存活的敵人，依 id 排序
  getAllies(): UnitView[];          // 不含自己
  distance(a: Point, b: Point): number;
  inRange(target: Point): boolean;  // distance(self, target) <= self.range
  getTurn(): number;
  getAP(): number;                  // 本回合剩餘 AP

  // ── 行動（各花 1 AP）──
  /** 沿「先 x 後 y」路徑朝 (x,y) 前進，最多 self.move 格 */
  moveTo(x: number, y: number): ActionResult;
  /** 傷害 = self.atk（關卡可用 rules 加暴擊等規則） */
  attack(target: UnitView | string): ActionResult;

  // ── 除錯 ──
  /** 輸出到重播的「紀錄」面板，不影響戰鬥 */
  log(...values: unknown[]): void;
}

/**
 * 學生程式的進入點（battle 模式）：引擎每回合呼叫一次 onTurn()。
 * task 模式則由測資直接呼叫關卡指定的函式名稱（LevelTask.functionName）。
 */
export const STUDENT_ENTRY_POINT = 'onTurn';

/** 下學期「事件」單元的生命週期回呼（未定義就不呼叫） */
export const LIFECYCLE_CALLBACKS = ['onDamaged', 'onEnemyInRange', 'onBattleStart'] as const;
export type LifecycleCallback = (typeof LIFECYCLE_CALLBACKS)[number];
