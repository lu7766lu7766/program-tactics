/**
 * @pt/engine —— 戰棋引擎與沙箱（WP1）。
 *
 * 第一階段：純邏輯核心（同步函式 + 不含 Worker 的 inline Engine）。
 * 第二階段才會加入 Web Worker 包裝與 createEngine()。
 */
import type { CheckResult, Engine, RunBattleInput, RunTestsInput, TestReport, Trace } from '@pt/contracts';
import { checkSyntax } from './compile';
import { runBattleSync } from './battle';
import { runTestsSync } from './task';

export { runBattleSync } from './battle';
export { runTestsSync, computeActionPoints } from './task';
export { checkSyntax } from './compile';
export { mulberry32 } from './rng';
export { toVarValue } from './serialize';
export type { RawError } from './errors';

export function checkSync(code: string): CheckResult {
  const r = checkSyntax(code);
  return r.ok ? { ok: true } : { ok: false, line: r.line, column: r.column, raw: r.raw };
}

/** 在目前執行緒直接執行的 Engine（沒有牆鐘 timeout 保護；供測試與 Node 使用。瀏覽器用第二階段的 createEngine）。 */
export function createInlineEngine(): Engine {
  return {
    runTests: async (input: RunTestsInput): Promise<TestReport> => runTestsSync(input),
    runBattle: async (input: RunBattleInput): Promise<Trace> => runBattleSync(input),
    check: async (code: string): Promise<CheckResult> => checkSync(code),
  };
}
