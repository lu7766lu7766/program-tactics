/**
 * 棋盤與單位的共用型別。
 * 座標一律 0-based：x = 欄（左→右），y = 列（上→下）。
 * 距離一律用曼哈頓距離 |dx| + |dy|。
 */

export type Team = 'player' | 'enemy';

export interface Point {
  x: number;
  y: number;
}

/** 關卡設定檔裡的單位初始資料 */
export interface UnitSpec {
  id: string;            // 關卡內唯一，例如 "knight"、"slime-1"
  name: string;          // 顯示名稱（中文）
  team: Team;
  hp: number;
  atk: number;
  range: number;         // 攻擊距離（曼哈頓）
  move: number;          // 一次 moveTo 最多走幾格
  x: number;
  y: number;
  /** 由學生程式控制的單位（每個關卡恰好一個 player 單位為 true） */
  controlledByStudent?: boolean;
}

/** 執行期的單位狀態（學生透過查詢 API 拿到的是唯讀副本） */
export interface UnitState extends UnitSpec {
  maxHp: number;
  alive: boolean;
}

export interface BoardSpec {
  width: number;
  height: number;
  obstacles: Point[];
}

/** 某一時刻的完整戰場狀態（用於重播快照） */
export interface BattleState {
  turn: number;          // 從 1 開始
  board: BoardSpec;
  units: UnitState[];
}
