/**
 * 幽靈對戰與「提交 AI」的純邏輯閘門（無 DOM，方便單元測試）。
 * 規則見 docs/levels-u08-u15-u16-spec.md 第 4 節。
 */

import type { GhostEntry } from '@pt/contracts';
import { isGhostLevel } from './ghost-levels';

/** 學生目前所處的模式：自由練習（'free'）或班級模式（'class'） */
export type PlayMode = 'free' | 'class';

export interface LoadGhostsInput {
  mode: PlayMode;
  basicPassed: number;
  basicTotal: number;
}

/** 本關基本題是否全部通過（至少要有一題基本題） */
export function allBasicPassed(basicPassed: number, basicTotal: number): boolean {
  return basicTotal > 0 && basicPassed === basicTotal;
}

/** 載入同學幽靈：須在班級模式（封存班級也可查看）且基本題全過 */
export function canLoadGhosts(input: LoadGhostsInput): boolean {
  return input.mode === 'class' && allBasicPassed(input.basicPassed, input.basicTotal);
}

/** 排除自己的幽靈（以班級匿名代號 alias 判斷） */
export function filterOtherGhosts(ghosts: readonly GhostEntry[], myAlias: string): GhostEntry[] {
  return ghosts.filter((g) => g.alias !== myAlias);
}

export interface SubmitAiInput {
  mode: PlayMode;
  /** 班級是否已封存（結業） */
  archived: boolean;
  levelId: string;
  basicPassed: number;
  basicTotal: number;
  /** 目前編輯器程式碼的雜湊 */
  currentCodeHash: string;
  /** 最近一次「執行測資」時程式碼的雜湊；還沒跑過就是 null／undefined */
  testedCodeHash: string | null | undefined;
}

/**
 * 提交 AI 參戰：須在未封存班級、是幽靈關卡、基本題全過，
 * 且目前程式碼就是最近一次通過測資的那一份（防止先過測資再換成沒測過的程式）。
 */
export function canSubmitAi(input: SubmitAiInput): boolean {
  if (input.mode !== 'class' || input.archived) return false;
  if (!isGhostLevel(input.levelId)) return false;
  if (!allBasicPassed(input.basicPassed, input.basicTotal)) return false;
  if (!input.testedCodeHash) return false;
  return input.currentCodeHash === input.testedCodeHash;
}
