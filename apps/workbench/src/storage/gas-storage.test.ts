import type { BatchResultRow, Submission } from '@pt/contracts';
import { describe, expect, it } from 'vitest';
import { MemoryKv } from '../util/kv';
import { SubmitQueue } from '../submit/queue';
import { MockStorage } from './mock-storage';
import { GasStorage, hasGoogleScriptRun, toError, type GoogleScriptRunner } from './gas-storage';
import { selectStorage } from './select-storage';

type Handler = (...args: unknown[]) => unknown;
interface Call {
  fn: string;
  args: unknown[];
}

/**
 * 假的 google.script.run：照真的行為串接。
 * 每次 withSuccessHandler / withFailureHandler 都回傳新物件；呼叫函式時非同步觸發 handler。
 * handler 丟例外 → failure handler；回傳 NEVER → 永遠不回呼（測逾時）。
 */
const NEVER = Symbol('never');
function fakeRun(handlers: Record<string, Handler>): { run: GoogleScriptRunner; calls: Call[] } {
  const calls: Call[] = [];
  const make = (ok?: (v: unknown) => void, fail?: (e: unknown) => void): GoogleScriptRunner => {
    const target: Record<string, unknown> = {
      withSuccessHandler: (fn: (v: unknown) => void) => make(fn, fail),
      withFailureHandler: (fn: (e: unknown) => void) => make(ok, fn),
    };
    for (const [name, handler] of Object.entries(handlers)) {
      target[name] = (...args: unknown[]) => {
        calls.push({ fn: name, args });
        setTimeout(() => {
          try {
            const result = handler(...args);
            if (result !== NEVER) ok?.(result);
          } catch (e) {
            fail?.(e);
          }
        }, 0);
      };
    }
    return target as unknown as GoogleScriptRunner;
  };
  return { run: make(), calls };
}

const sub: Submission = {
  kind: 'ai',
  submissionId: '11111111-1111-4111-8111-111111111111',
  classId: 'c1',
  levelId: 'js-s1-u04',
  difficulty: 'normal',
  code: 'function f() {}',
  codeHash: 'abc',
  clientCreatedAt: '2026-01-01T00:00:00.000Z',
  clientVersion: 't',
  pasteEvents: 0,
};

describe('GasStorage：成功與參數傳遞', () => {
  it('whoami：不帶參數，回傳伺服器值', async () => {
    const { run, calls } = fakeRun({ whoami: () => ({ alias: '藍色獅鷲 #07', classId: 'c1', role: 'student' }) });
    const s = new GasStorage({ getRunner: () => run });
    expect(await s.whoami()).toEqual({ alias: '藍色獅鷲 #07', classId: 'c1', role: 'student' });
    expect(calls).toEqual([{ fn: 'whoami', args: [] }]);
  });

  it('submit：原封不動傳 Submission，回傳 SubmitResponse', async () => {
    const { run, calls } = fakeRun({ submit: () => ({ ok: true, duplicate: true }) });
    const s = new GasStorage({ getRunner: () => run });
    expect(await s.submit(sub)).toEqual({ ok: true, duplicate: true });
    expect(calls).toEqual([{ fn: 'submit', args: [sub] }]);
  });

  it('伺服器忙碌的回應（retryAfterMs）是成功值，原樣交給佇列', async () => {
    const { run } = fakeRun({ submit: () => ({ ok: false, retryAfterMs: 800 }) });
    expect(await new GasStorage({ getRunner: () => run }).submit(sub)).toEqual({ ok: false, retryAfterMs: 800 });
  });

  it('listGhosts：limit 沒給時不送尾端 undefined；有給就送', async () => {
    const { run, calls } = fakeRun({ listGhosts: () => [] });
    const s = new GasStorage({ getRunner: () => run });
    await s.listGhosts('js-s1-u04');
    await s.listGhosts('js-s1-u04', 5);
    expect(calls.map((c) => c.args)).toEqual([['js-s1-u04'], ['js-s1-u04', 5]]);
  });

  it('學生端：leaderboard 帶 classId', async () => {
    const rows = [{ alias: 'a', wins: 1, losses: 0, draws: 0, titles: ['稱號'] }];
    const { run, calls } = fakeRun({ leaderboard: () => rows });
    expect(await new GasStorage({ getRunner: () => run }).leaderboard('c1')).toEqual(rows);
    expect(calls).toEqual([{ fn: 'leaderboard', args: ['c1'] }]);
  });

  it('老師端：listClassAIs / submitBatchResults / exportGradesCsv 參數正確', async () => {
    const batch: BatchResultRow[] = [
      { batchId: 'b', classId: 'c1', levelId: 'L', playerAlias: 'a', opponentAlias: 'b', playerCodeHash: 'h1', opponentCodeHash: 'h2', seed: 7, outcome: 'win', turns: 3 },
    ];
    const { run, calls } = fakeRun({
      listClassAIs: () => [{ alias: 'a', codeHash: 'h', code: 'c', submittedAt: 't' }],
      submitBatchResults: () => ({ ok: true }),
      exportGradesCsv: () => 'email,alias\n',
    });
    const s = new GasStorage({ getRunner: () => run });
    expect(await s.listClassAIs('c1', 'L')).toHaveLength(1);
    expect(await s.submitBatchResults(batch)).toEqual({ ok: true });
    expect(await s.exportGradesCsv('c1')).toBe('email,alias\n');
    expect(calls).toEqual([
      { fn: 'listClassAIs', args: ['c1', 'L'] },
      { fn: 'submitBatchResults', args: [batch] },
      { fn: 'exportGradesCsv', args: ['c1'] },
    ]);
  });

  it('同時多個呼叫：各自的 handler 不會互相覆蓋', async () => {
    const { run } = fakeRun({ leaderboard: (id) => [{ alias: String(id), wins: 0, losses: 0, draws: 0, titles: [] }], whoami: () => ({ alias: 'x', classId: 'c', role: 'teacher' }) });
    const s = new GasStorage({ getRunner: () => run });
    const [a, b, c] = await Promise.all([s.leaderboard('A'), s.whoami(), s.leaderboard('B')]);
    expect(a[0]?.alias).toBe('A');
    expect(b.role).toBe('teacher');
    expect(c[0]?.alias).toBe('B');
  });
});

describe('GasStorage：失敗一律 reject（讓提交佇列重試）', () => {
  it('伺服器丟 Error → reject 同樣訊息', async () => {
    const { run } = fakeRun({
      submit: () => {
        throw new Error('Service invoked too many times in a short time');
      },
    });
    await expect(new GasStorage({ getRunner: () => run }).submit(sub)).rejects.toThrow('Service invoked too many times');
  });

  it('伺服器丟字串或物件 → 包成 Error；空值給預設中文訊息', async () => {
    expect(toError('boom').message).toBe('boom');
    expect(toError({ message: 'obj' }).message).toBe('obj');
    expect(toError(undefined).message).toMatch(/伺服器/);
    const { run } = fakeRun({
      whoami: () => {
        throw 'plain string';
      },
    });
    await expect(new GasStorage({ getRunner: () => run }).whoami()).rejects.toThrow('plain string');
  });

  it('找不到伺服器函式、沒有 google.script.run 都 reject（不會卡住）', async () => {
    const { run } = fakeRun({});
    await expect(new GasStorage({ getRunner: () => run }).whoami()).rejects.toThrow(/whoami/);
    await expect(new GasStorage({ getRunner: () => undefined }).whoami()).rejects.toThrow(/google\.script\.run/);
  });

  it('呼叫當下就丟例外（例如參數無法序列化）也 reject', async () => {
    const runner = {
      withSuccessHandler() {
        return this;
      },
      withFailureHandler() {
        return this;
      },
      submit() {
        throw new Error('Illegal value');
      },
    } as unknown as GoogleScriptRunner;
    await expect(new GasStorage({ getRunner: () => runner }).submit(sub)).rejects.toThrow('Illegal value');
  });

  it('逾時 → reject；之後才到的成功回呼被忽略', async () => {
    let fireTimeout: (() => void) | undefined;
    let lateOk: ((v: unknown) => void) | undefined;
    const runner = {
      withSuccessHandler(fn: (v: unknown) => void) {
        lateOk = fn;
        return this;
      },
      withFailureHandler() {
        return this;
      },
      whoami() {
        /* 永遠不回應 */
      },
    } as unknown as GoogleScriptRunner;
    const s = new GasStorage({
      getRunner: () => runner,
      timeoutMs: 1234,
      setTimer: (fn, ms) => {
        expect(ms).toBe(1234);
        fireTimeout = fn;
        return 1;
      },
      clearTimer: () => undefined,
    });
    const p = s.whoami();
    fireTimeout?.();
    await expect(p).rejects.toThrow(/太久/);
    lateOk?.({ alias: 'x' }); // 不應丟錯或改變結果
  });

  it('老師端呼叫用比較長的逾時', async () => {
    const seen: number[] = [];
    const { run } = fakeRun({ whoami: () => ({ alias: 'a', classId: 'c', role: 'teacher' }), exportGradesCsv: () => '' });
    const s = new GasStorage({
      getRunner: () => run,
      timeoutMs: 10,
      teacherTimeoutMs: 99,
      setTimer: (_fn, ms) => {
        seen.push(ms);
        return 1;
      },
      clearTimer: () => undefined,
    });
    await s.whoami();
    await s.exportGradesCsv('c1');
    expect(seen).toEqual([10, 99]);
  });
});

describe('GasStorage 與提交佇列', () => {
  it('第一次失敗（併發上限）→ 佇列以同一個 submissionId 重試 → 成功', async () => {
    let n = 0;
    const seenIds: string[] = [];
    const { run } = fakeRun({
      submit: (s) => {
        seenIds.push((s as Submission).submissionId);
        n += 1;
        if (n === 1) throw new Error('Service invoked too many times');
        return { ok: true };
      },
    });
    const timers: Array<() => void> = [];
    let t = 1_000_000;
    const q = new SubmitQueue({
      now: () => t,
      storage: new GasStorage({ getRunner: () => run }),
      kv: new MemoryKv(),
      random: () => 0,
      setTimer: (fn) => {
        timers.push(fn);
        return timers.length;
      },
      clearTimer: () => undefined,
    });
    q.enqueue(sub);
    await new Promise((r) => setTimeout(r, 10));
    expect(q.snapshot().pending).toBe(1); // 失敗後排進退避重試，沒有丟掉
    t += 120_000; // 過了退避時間
    timers.shift()?.();
    await new Promise((r) => setTimeout(r, 10));
    expect(q.snapshot()).toMatchObject({ pending: 0, failed: 0, sent: 1 });
    expect(seenIds).toEqual([sub.submissionId, sub.submissionId]);
    q.dispose();
  });
});

describe('執行環境判斷', () => {
  it('有 google.script.run → GasStorage；沒有 → MockStorage', () => {
    const { run } = fakeRun({});
    const inGas = { google: { script: { run } } };
    expect(hasGoogleScriptRun(inGas)).toBe(true);
    expect(hasGoogleScriptRun({})).toBe(false);
    expect(hasGoogleScriptRun({ google: {} })).toBe(false);
    expect(hasGoogleScriptRun({ google: { script: {} } })).toBe(false);

    let mockBuilt = 0;
    const makeMock = () => {
      mockBuilt += 1;
      return new MockStorage();
    };
    const a = selectStorage(makeMock, inGas);
    expect(a.kind).toBe('gas');
    expect(a.storage).toBeInstanceOf(GasStorage);
    expect(mockBuilt).toBe(0); // 正式環境不會白建假儲存層
    const b = selectStorage(makeMock, {});
    expect(b.kind).toBe('mock');
    expect(b.storage).toBeInstanceOf(MockStorage);
  });

  it('selectStorage 選到的 GasStorage 真的會呼叫 google.script.run', async () => {
    const { run, calls } = fakeRun({ whoami: () => ({ alias: 'a', classId: 'c', role: 'student' }) });
    const { storage } = selectStorage(() => new MockStorage(), { google: { script: { run } } });
    await storage.whoami();
    expect(calls).toHaveLength(1);
  });
});
