import type { CheckResult, Engine, TestReport, Trace } from '@pt/contracts';
import { EngineWorkerError, createInlineEngine } from '@pt/engine';
import { describe, expect, it, vi } from 'vitest';
import { getLevel } from '../level-source';
import { solutionOf } from '../test-support/raw-levels';
import { COMPAT_NOTICE, WorkbenchEngine } from './workbench-engine';

const level = getLevel('js-s1-u04')!;

/** 每次呼叫都 reject EngineWorkerError 的「壞掉的 Worker」 */
function brokenWorker(): Engine & { mode: 'worker'; calls: number } {
  const e = {
    mode: 'worker' as const,
    calls: 0,
    async runTests(): Promise<TestReport> {
      e.calls += 1;
      throw new EngineWorkerError('Worker 腳本載入失敗');
    },
    async runBattle(): Promise<Trace> {
      e.calls += 1;
      throw new EngineWorkerError('Worker 腳本載入失敗');
    },
    async check(): Promise<CheckResult> {
      e.calls += 1;
      throw new EngineWorkerError('Worker 腳本載入失敗');
    },
  };
  return e;
}

describe('WorkbenchEngine', () => {
  it('Worker 正常：mode 是 worker，不顯示相容模式提示', async () => {
    const inline = createInlineEngine();
    const eng = new WorkbenchEngine({ createPrimary: () => Object.assign(inline, { mode: 'worker' as const }) });
    expect(eng.mode).toBe('worker');
    expect(eng.compat).toBe(false);
    expect((await eng.check('const a = 1;')).ok).toBe(true);
    expect(eng.mode).toBe('worker');
  });

  it('環境沒有 Worker（createEngine 直接回 inline）：直接是相容模式', () => {
    const eng = new WorkbenchEngine({ createPrimary: () => Object.assign(createInlineEngine(), { mode: 'inline' as const }) });
    expect(eng.mode).toBe('inline');
    expect(eng.compat).toBe(true);
  });

  it('EngineWorkerError → 用 inline 重跑同一次呼叫，之後固定用 inline，並通知一次', async () => {
    const broken = brokenWorker();
    const eng = new WorkbenchEngine({ createPrimary: () => broken });
    const onChange = vi.fn();
    eng.subscribe(onChange);

    const report = await eng.runTests({ level, code: solutionOf(level), usedSkeleton: false });
    expect(report.actionPoints).toBe(4); // 拿到的是真結果，不是錯誤
    expect(eng.mode).toBe('inline');
    expect(eng.compat).toBe(true);
    expect(onChange).toHaveBeenCalledTimes(1);

    // 之後不會再碰壞掉的 Worker
    await eng.check('const a = 1;');
    await eng.runBattle({ level, difficulty: 'normal', code: solutionOf(level), actionPointsPerTurn: 4, seed: 1 });
    expect(broken.calls).toBe(1);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('並行的呼叫同時遇到壞掉的 Worker：都能拿到結果，只切換一次', async () => {
    const broken = brokenWorker();
    const eng = new WorkbenchEngine({ createPrimary: () => broken });
    const onChange = vi.fn();
    eng.subscribe(onChange);
    const [a, b, c] = await Promise.all([eng.check('const a = 1;'), eng.check('let ;'), eng.runTests({ level, code: solutionOf(level), usedSkeleton: false })]);
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(false);
    expect(c.actionPoints).toBe(4);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('不是 EngineWorkerError 的錯誤照樣丟出，不會偷偷切換', async () => {
    const eng = new WorkbenchEngine({
      createPrimary: () => ({
        mode: 'worker' as const,
        runTests: async () => {
          throw new Error('別的錯誤');
        },
        runBattle: async () => {
          throw new Error('別的錯誤');
        },
        check: async () => {
          throw new Error('別的錯誤');
        },
      }),
    });
    await expect(eng.check('x')).rejects.toThrow('別的錯誤');
    expect(eng.mode).toBe('worker');
  });

  it('?engine=fake：用假引擎，mode 是 fake', async () => {
    const eng = new WorkbenchEngine({ fake: true });
    expect(eng.mode).toBe('fake');
    expect(eng.compat).toBe(false);
    expect((await eng.check('const a = 1;')).ok).toBe(true);
  });

  it('提示文字固定', () => {
    expect(COMPAT_NOTICE).toBe('安全模式未啟用（瀏覽器不支援背景執行），已改用相容模式');
  });
});
