import { DEFAULT_LIMITS, ENGINE_ERROR_PREFIX, type Engine, type RunBattleInput, type TestCaseResult, type Trace } from '@pt/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EngineWorkerError, createEngine, createWorkerEngine, type WorkerLike } from '../src';
import { exampleLevel as level } from './helpers';

/** 假的 Worker：記錄收到的請求，由測試決定何時、回什麼 */
class FakeWorker implements WorkerLike {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  posted: Array<{ nonce: string; kind: string; input: unknown }> = [];
  terminated = false;
  postMessage(m: unknown): void {
    this.posted.push(m as FakeWorker['posted'][number]);
  }
  terminate(): void {
    this.terminated = true;
  }
  /** 模擬 Worker 送訊息給主執行緒（就算已被 terminate／解除監聽，真實世界也可能還有殘留訊息） */
  emit(data: unknown): void {
    this.onmessage?.({ data });
  }
  get nonce(): string {
    return this.posted[0]?.nonce ?? '';
  }
}

function setup(nonces?: string[]) {
  const workers: FakeWorker[] = [];
  let i = 0;
  const engine = createWorkerEngine({
    createWorker: () => {
      const w = new FakeWorker();
      workers.push(w);
      return w;
    },
    ...(nonces ? { makeNonce: () => nonces[i++] ?? `nonce-${i}` } : {}),
  });
  return { engine, workers };
}

const battleInput: RunBattleInput = { level, difficulty: 'normal', code: level.solution, actionPointsPerTurn: 3, seed: 1 };
const fakeTrace = (outcome: Trace['result']['outcome'] = 'win') => ({ schemaVersion: 1, result: { outcome, turns: 1, reason: 'x' } }) as unknown as Trace;
const passedResult = (id: string): TestCaseResult => ({ id, passed: true, message: '通過', actual: true });

/** 讓 Promise 的 then 有機會跑 */
const flush = () => Promise.resolve().then(() => Promise.resolve());

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('每次呼叫都新開一個 Worker', () => {
  it('runTests／runBattle／check 各用各的 Worker，完成後都 terminate', async () => {
    const { engine, workers } = setup(['n1', 'n2', 'n3']);

    const p1 = engine.runBattle(battleInput);
    workers[0]!.emit({ nonce: 'n1', type: 'done', kind: 'runBattle', result: fakeTrace() });
    await p1;

    const p2 = engine.check('let a = 1;');
    workers[1]!.emit({ nonce: 'n2', type: 'done', kind: 'check', result: { ok: true } });
    expect(await p2).toEqual({ ok: true });

    const p3 = engine.runTests({ level, code: level.solution, usedSkeleton: false });
    workers[2]!.emit({ nonce: 'n3', type: 'done', kind: 'runTests', result: { levelId: 'x' } });
    await p3;

    expect(workers).toHaveLength(3);
    expect(workers.every((w) => w.terminated)).toBe(true);
    expect(workers.map((w) => w.posted[0]?.kind)).toEqual(['runBattle', 'check', 'runTests']);
  });

  it('請求帶 nonce 與原始輸入；預設 nonce 是 32 個十六進位字元、每次不同', async () => {
    const { engine, workers } = setup();
    void engine.runBattle(battleInput);
    void engine.runBattle(battleInput);
    const [a, b] = workers;
    expect(a!.nonce).toMatch(/^[0-9a-f]{32}$/);
    expect(b!.nonce).toMatch(/^[0-9a-f]{32}$/);
    expect(a!.nonce).not.toBe(b!.nonce);
    expect(a!.posted[0]?.input).toEqual(battleInput);
  });
});

describe('nonce 驗證：只接受 nonce 正確的訊息', () => {
  it('學生程式假造的結果（沒有／猜錯 nonce）一律忽略，真正的結果到了才 resolve', async () => {
    const { engine, workers } = setup(['secret']);
    const p = engine.runBattle(battleInput);
    const w = workers[0]!;
    let settled = false;
    void p.then(() => (settled = true));

    const forged = fakeTrace('win');
    w.emit({ type: 'done', kind: 'runBattle', result: forged }); // 沒有 nonce
    w.emit({ nonce: 'guess', type: 'done', kind: 'runBattle', result: forged }); // 猜錯
    w.emit({ nonce: 123, type: 'done', kind: 'runBattle', result: forged }); // 型別不對
    w.emit(null);
    w.emit('done');
    w.emit(undefined);
    await flush();
    expect(settled).toBe(false);
    expect(w.terminated).toBe(false);

    const real = fakeTrace('lose');
    w.emit({ nonce: 'secret', type: 'done', kind: 'runBattle', result: real });
    expect(await p).toBe(real);
  });

  it('假造的 failed／started／progress 也不影響結果與計時', async () => {
    const { engine, workers } = setup(['secret']);
    const p = engine.runBattle({ ...battleInput, limits: { timeoutMs: 1000 } });
    const w = workers[0]!;
    vi.advanceTimersByTime(900);
    w.emit({ nonce: 'bad', type: 'started' }); // 不能重設計時
    w.emit({ nonce: 'bad', type: 'failed', error: 'forged' });
    vi.advanceTimersByTime(100);
    const t = await p;
    expect(t.result.outcome).toBe('timeout');
  });

  it('done 的 kind 和請求不符 → 忽略', async () => {
    const { engine, workers } = setup(['n']);
    const p = engine.check('x');
    const w = workers[0]!;
    let settled = false;
    void p.then(() => (settled = true));
    w.emit({ nonce: 'n', type: 'done', kind: 'runBattle', result: fakeTrace() });
    await flush();
    expect(settled).toBe(false);
    w.emit({ nonce: 'n', type: 'done', kind: 'check', result: { ok: true } });
    expect(await p).toEqual({ ok: true });
  });

  it('結果送達後再來的訊息（包含另一個 done）被忽略，promise 只結算一次', async () => {
    const { engine, workers } = setup(['n']);
    const p = engine.runBattle(battleInput);
    const w = workers[0]!;
    const real = fakeTrace('win');
    w.emit({ nonce: 'n', type: 'done', kind: 'runBattle', result: real });
    w.emit({ nonce: 'n', type: 'done', kind: 'runBattle', result: fakeTrace('lose') });
    expect(await p).toBe(real);
  });
});

describe('牆鐘逾時', () => {
  it('Worker 不回應 → timeoutMs 一到就 terminate，回傳 outcome="timeout" 的 Trace', async () => {
    const { engine, workers } = setup();
    const p = engine.runBattle({ ...battleInput, seed: 42, limits: { timeoutMs: 800 } });
    const w = workers[0]!;
    vi.advanceTimersByTime(799);
    expect(w.terminated).toBe(false);
    vi.advanceTimersByTime(1);
    expect(w.terminated).toBe(true);

    const t = await p;
    expect(t.result.outcome).toBe('timeout');
    expect(t.seed).toBe(42);
    expect(t.levelId).toBe(level.id);
    expect(t.initial.units).toHaveLength(2);
    expect(t.steps).toHaveLength(1);
    const e = t.steps[0];
    expect(e).toMatchObject({ seq: 0, kind: 'error' });
    expect(e?.kind === 'error' && e.raw.startsWith(ENGINE_ERROR_PREFIX.timeout)).toBe(true);
  });

  it('沒指定 limits 時用預設 timeoutMs', async () => {
    const { engine, workers } = setup();
    const p = engine.runBattle(battleInput);
    vi.advanceTimersByTime(DEFAULT_LIMITS.timeoutMs - 1);
    expect(workers[0]!.terminated).toBe(false);
    vi.advanceTimersByTime(1);
    expect((await p).result.outcome).toBe('timeout');
  });

  it('逾時後 Worker 殘留的訊息（含正確 nonce）不再生效', async () => {
    const { engine, workers } = setup(['n']);
    const p = engine.runBattle({ ...battleInput, limits: { timeoutMs: 100 } });
    vi.advanceTimersByTime(100);
    workers[0]!.emit({ nonce: 'n', type: 'done', kind: 'runBattle', result: fakeTrace('win') });
    expect((await p).result.outcome).toBe('timeout');
  });

  it('收到 started 後重新起算：Worker 啟動慢不算學生的時間', async () => {
    const { engine, workers } = setup(['n']);
    const p = engine.runBattle({ ...battleInput, limits: { timeoutMs: 1000 } });
    const w = workers[0]!;
    vi.advanceTimersByTime(900); // 啟動花了 900ms
    w.emit({ nonce: 'n', type: 'started' });
    vi.advanceTimersByTime(900); // 學生程式跑了 900ms，還沒逾時
    expect(w.terminated).toBe(false);
    w.emit({ nonce: 'n', type: 'started' }); // 重複的 started 不會再延長
    vi.advanceTimersByTime(100);
    expect(w.terminated).toBe(true);
    expect((await p).result.outcome).toBe('timeout');
  });

  it('runTests 逾時：已跑完的題保留，卡住的那題與之後沒跑的題記為失敗，raw 以 TimeoutError: 開頭', async () => {
    const { engine, workers } = setup(['n']);
    const p = engine.runTests({ level, code: 'x', usedSkeleton: false, limits: { timeoutMs: 1000 } });
    const w = workers[0]!;
    const [t1, t2] = level.task.tests;
    w.emit({ nonce: 'n', type: 'started' });
    w.emit({ nonce: 'n', type: 'progress', index: 0, result: passedResult(t1!.id) });
    vi.advanceTimersByTime(900);
    w.emit({ nonce: 'n', type: 'progress', index: 1, result: passedResult(t2!.id) });
    vi.advanceTimersByTime(900); // 每題各自起算，所以還沒逾時
    expect(w.terminated).toBe(false);
    vi.advanceTimersByTime(100);
    expect(w.terminated).toBe(true);

    const r = await p;
    expect(r.results).toHaveLength(level.task.tests.length);
    expect(r.results.map((x) => x.passed)).toEqual([true, true, false, false]);
    expect(r.results[2]?.error?.raw.startsWith(ENGINE_ERROR_PREFIX.timeout)).toBe(true);
    expect(r.results[2]?.error?.raw).toContain('1000 ms');
    expect(r.results[3]?.error?.raw.startsWith(ENGINE_ERROR_PREFIX.timeout)).toBe(true);
    expect(r.results.map((x) => x.id)).toEqual(level.task.tests.map((t) => t.id));
    expect(r.basicPassed).toBe(2);
    expect(r.basicTotal).toBe(3);
    expect(r.actionPoints).toBe(2); // round(2/3*3)，困難題沒過
  });

  it('runTests 第一題就卡住：全部題目都記為 TimeoutError 失敗，AP 為 0', async () => {
    const { engine } = setup();
    const p = engine.runTests({ level, code: 'x', usedSkeleton: false, limits: { timeoutMs: 50 } });
    vi.advanceTimersByTime(50);
    const r = await p;
    expect(r.results.every((x) => !x.passed && x.error?.raw.startsWith('TimeoutError:'))).toBe(true);
    expect(r.actionPoints).toBe(0);
  });

  it('check 逾時 → ok:false 且 raw 以 TimeoutError: 開頭', async () => {
    const { engine } = setup();
    const p = engine.check('x');
    vi.advanceTimersByTime(DEFAULT_LIMITS.timeoutMs);
    const r = await p;
    expect(r).toMatchObject({ ok: false, line: null, column: null });
    expect(!r.ok && r.raw.startsWith('TimeoutError:')).toBe(true);
  });
});

describe('Worker 本身出問題', () => {
  it('Worker 回報 failed → reject EngineWorkerError，並 terminate', async () => {
    const { engine, workers } = setup(['n']);
    const p = engine.runBattle(battleInput);
    workers[0]!.emit({ nonce: 'n', type: 'failed', error: 'boom' });
    await expect(p).rejects.toThrow(EngineWorkerError);
    await expect(p).rejects.toThrow('boom');
    expect(workers[0]!.terminated).toBe(true);
  });

  it('Worker 載入失敗（onerror）→ reject', async () => {
    const { engine, workers } = setup();
    const p = engine.check('x');
    workers[0]!.onerror?.({ message: 'blocked by CSP' });
    await expect(p).rejects.toThrow('blocked by CSP');
    expect(workers[0]!.terminated).toBe(true);
  });

  it('建立 Worker 丟出例外 → reject（不會卡住）', async () => {
    const engine = createWorkerEngine({
      createWorker: () => {
        throw new Error('SecurityError');
      },
    });
    await expect(engine.runBattle(battleInput)).rejects.toThrow(/Cannot create worker: SecurityError/);
  });

  it('postMessage 丟出例外（例如輸入不可 clone）→ reject 並 terminate', async () => {
    const w = new FakeWorker();
    w.postMessage = () => {
      throw new Error('DataCloneError');
    };
    const engine = createWorkerEngine({ createWorker: () => w });
    await expect(engine.check('x')).rejects.toThrow(/DataCloneError/);
    expect(w.terminated).toBe(true);
  });
});

describe('createEngine：沒有 Worker 的環境（Node）自動退回 inline', () => {
  it('mode 為 "inline"，而且仍滿足 Engine、能跑完範例關卡（同 seed 結果相同）', async () => {
    vi.useRealTimers();
    const engine: Engine = createEngine();
    expect((engine as ReturnType<typeof createEngine>).mode).toBe('inline');
    const t = await engine.runBattle(battleInput);
    expect(t.result.outcome).toBe('win');
    expect(JSON.stringify(t)).toBe(JSON.stringify(await engine.runBattle(battleInput)));
    expect((await engine.runTests({ level, code: level.solution, usedSkeleton: false })).basicPassed).toBe(3);
    expect(await engine.check('let a = ;')).toMatchObject({ ok: false });
  });
});
