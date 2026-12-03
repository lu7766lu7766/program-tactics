/**
 * @pt/engine —— 戰棋引擎與沙箱（WP1）。
 *
 * 第一階段：純邏輯核心（同步函式 + 不含 Worker 的 inline Engine）。
 * 第二階段才會加入 Web Worker 包裝與 createEngine()。
 */
import type { Engine, RunBattleInput, RunTestsInput, TestReport, Trace, CheckResult } from '@pt/contracts';
import { checkSync } from './check';
import { runBattleSync } from './battle';
import { runTestsSync } from './task';
import { createBlobWorker, isBlobWorkerSupported } from './worker/browser-worker';
import { createWorkerEngine } from './worker/worker-engine';

export { runBattleSync, buildTimeoutTrace } from './battle';
export { runTestsSync, computeActionPoints } from './task';
export { selectTests } from '@pt/contracts';
export { checkSync } from './check';
export { checkSyntax } from './compile';
export { mulberry32 } from './rng';
export { toVarValue } from './serialize';
export type { RawError } from './errors';
export { createWorkerEngine, EngineWorkerError } from './worker/worker-engine';
export type { WorkerLike, WorkerEngineOptions } from './worker/worker-engine';
export { isBlobWorkerSupported } from './worker/browser-worker';

/** 在目前執行緒直接執行的 Engine（沒有牆鐘 timeout 保護、沒有隔離；供測試與沒有 Worker 的環境使用）。 */
export function createInlineEngine(): Engine {
  return {
    runTests: async (input: RunTestsInput): Promise<TestReport> => runTestsSync(input),
    runBattle: async (input: RunBattleInput): Promise<Trace> => runBattleSync(input),
    check: async (code: string): Promise<CheckResult> => checkSync(code),
  };
}

export type EngineMode = 'worker' | 'inline';

/**
 * 正式使用的 Engine：每次呼叫都在新的 Blob Worker 裡執行，有牆鐘 timeout 與 nonce 防偽造。
 *
 * 注意：在沒有 Worker／Blob 的環境（例如 Node 測試）會**自動退回** createInlineEngine()——
 * 那時沒有牆鐘 timeout、也沒有隔離，只剩步數上限。用回傳的 `mode` 判斷目前是哪一種
 * （瀏覽器正式環境應該是 'worker'，IT 預檢可以據此檢查 GAS iframe 裡 Blob Worker 是否可用）。
 */
export function createEngine(): Engine & { readonly mode: EngineMode } {
  if (!isBlobWorkerSupported()) return Object.assign(createInlineEngine(), { mode: 'inline' as const });
  return Object.assign(createWorkerEngine({ createWorker: createBlobWorker }), { mode: 'worker' as const });
}
