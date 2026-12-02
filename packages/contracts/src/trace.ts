/**
 * Trace JSON：一場對戰的完整紀錄（WP1 產出、WP2 重播、WP3 儲存）。
 * 也包含測資結果的型別。
 */

import type { BattleState } from './board';
import type { ActionResult } from './student-api';

export const TRACE_SCHEMA_VERSION = 1;

/** 可序列化的變數值；物件／陣列最多 3 層、陣列最多 20 項，超過以 "…" 截斷 */
export type VarValue = null | boolean | number | string | VarValue[] | { [k: string]: VarValue };

export type TraceStep =
  /** 學生程式執行到某一行（由 AST 插樁在每個陳述式前發出，含 if/for 條件） */
  | {
      seq: number;
      turn: number;
      kind: 'exec';
      line: number;               // 1-based，對應學生原始碼
      /** 該行執行前，可見範圍內的區域變數快照 */
      vars: Record<string, VarValue>;
    }
  /** 呼叫行動 API */
  | {
      seq: number;
      turn: number;
      kind: 'action';
      line: number;
      unitId: string;
      action: { type: 'moveTo' | 'attack'; args: VarValue[] };
      result: ActionResult;
      /** 行動後的完整戰場狀態（重播用快照） */
      state: BattleState;
    }
  /** 敵方 AI 的行動（沒有行號） */
  | {
      seq: number;
      turn: number;
      kind: 'enemy';
      unitId: string;
      action: { type: 'moveTo' | 'attack'; args: VarValue[] };
      result: ActionResult;
      state: BattleState;
    }
  | { seq: number; turn: number; kind: 'log'; line: number; text: string }
  | {
      seq: number;
      turn: number;
      kind: 'error';
      line: number | null;
      /** 原始錯誤（英文） */
      raw: string;
      /** 中文轉譯（WP2 的錯誤轉譯器補上；引擎可留空字串） */
      zh: string;
    };

export type Outcome = 'win' | 'lose' | 'draw' | 'error' | 'timeout';

export interface Trace {
  schemaVersion: typeof TRACE_SCHEMA_VERSION;
  levelId: string;
  difficulty: 'normal' | 'hard';
  seed: number;
  actionPointsPerTurn: number;
  /** 學生原始碼（重播時顯示並對行號） */
  code: string;
  initial: BattleState;
  steps: TraceStep[];
  result: {
    outcome: Outcome;
    turns: number;
    /** 中文說明，例如「騎士在第 5 回合被弓箭手擊倒」 */
    reason: string;
  };
}

export interface TestCaseResult {
  id: string;
  passed: boolean;
  actual?: VarValue;
  /** 中文訊息，例如「期望 true，得到 false」或錯誤轉譯 */
  message: string;
}

export interface TestReport {
  levelId: string;
  difficulty: 'normal' | 'hard';
  usedSkeleton: boolean;
  results: TestCaseResult[];
  basicPassed: number;
  basicTotal: number;
  hardPassed: number;
  hardTotal: number;
  /** 依 LevelTask 規則換算的 AP（0–4；用骨架時最多 1） */
  actionPoints: number;
}
