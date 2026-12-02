/**
 * 工作台使用的引擎：預設是真引擎 `createEngine()`（Blob Worker）。
 *
 * - Worker 壞掉（`EngineWorkerError`，例如 GAS 的 iframe 擋掉 Blob Worker）→ 改用 `createInlineEngine()` 重跑
 *   同一次呼叫，並且這一頁之後固定用 inline；頁首會顯示「安全模式未啟用」的提示。
 * - 環境根本沒有 Worker／Blob（`createEngine()` 直接回 inline）→ 同樣視為相容模式。
 * - `?engine=fake` 是除錯用：改用開發期的 FakeEngine。
 */

import type { CheckResult, Engine, RunBattleInput, RunTestsInput, TestReport, Trace } from '@pt/contracts';
import { EngineWorkerError, createEngine, createInlineEngine } from '@pt/engine';
import { FakeEngine } from './fake-engine';

export type WorkbenchEngineMode = 'worker' | 'inline' | 'fake';

/** 給 UI 用：目前的引擎模式，以及是不是「相容模式」（沒有 Worker 保護）。 */
export interface EngineStatus {
  readonly mode: WorkbenchEngineMode;
  /** true 表示安全模式（Worker）沒有啟用，頁首要顯示提示 */
  readonly compat: boolean;
  subscribe(fn: () => void): () => void;
}

export const COMPAT_NOTICE = '安全模式未啟用（瀏覽器不支援背景執行），已改用相容模式';

export interface WorkbenchEngineOptions {
  /** 預設 createEngine */
  createPrimary?: () => Engine & { readonly mode: 'worker' | 'inline' };
  /** 預設 createInlineEngine */
  createInline?: () => Engine;
  /** true → 用 FakeEngine（?engine=fake） */
  fake?: boolean;
}

export class WorkbenchEngine implements Engine, EngineStatus {
  private current: Engine;
  private currentMode: WorkbenchEngineMode;
  private readonly listeners = new Set<() => void>();
  private readonly createInline: () => Engine;

  constructor(opts: WorkbenchEngineOptions = {}) {
    this.createInline = opts.createInline ?? createInlineEngine;
    if (opts.fake) {
      this.current = new FakeEngine({ latencyMs: 150 });
      this.currentMode = 'fake';
    } else {
      const primary = (opts.createPrimary ?? createEngine)();
      this.current = primary;
      this.currentMode = primary.mode;
    }
  }

  get mode(): WorkbenchEngineMode {
    return this.currentMode;
  }

  get compat(): boolean {
    return this.currentMode === 'inline';
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Worker 壞掉時換成 inline（只會換一次；並行的呼叫同時失敗也安全）。 */
  private fallBack(): void {
    if (this.currentMode !== 'worker') return;
    this.current = this.createInline();
    this.currentMode = 'inline';
    for (const fn of [...this.listeners]) fn();
  }

  private async call<T>(run: (engine: Engine) => Promise<T>): Promise<T> {
    const engine = this.current;
    try {
      return await run(engine);
    } catch (e) {
      if (e instanceof EngineWorkerError && this.currentMode === 'worker') {
        this.fallBack();
        return run(this.current);
      }
      // 另一個並行的呼叫已經先換成 inline 了：這次也用 inline 重跑
      if (e instanceof EngineWorkerError && engine !== this.current) return run(this.current);
      throw e;
    }
  }

  runTests(input: RunTestsInput): Promise<TestReport> {
    return this.call((e) => e.runTests(input));
  }
  runBattle(input: RunBattleInput): Promise<Trace> {
    return this.call((e) => e.runBattle(input));
  }
  check(code: string): Promise<CheckResult> {
    return this.call((e) => e.check(code));
  }
}

export function createWorkbenchEngine(opts: WorkbenchEngineOptions = {}): WorkbenchEngine {
  return new WorkbenchEngine(opts);
}
