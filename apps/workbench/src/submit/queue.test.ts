import type { Submission, SubmitResponse } from '@pt/contracts';
import { describe, expect, it } from 'vitest';
import { RpcError } from '../storage/rpc-error';
import { MemoryKv } from '../util/kv';
import { DEFAULT_RETRY_AFTER_MS, MAX_RETRIES, QUEUE_STORAGE_KEY, SubmitQueue, computeBackoffMs } from './queue';

function sub(id: string): Submission {
  return {
    kind: 'ai',
    submissionId: id,
    classId: 'c1',
    levelId: 'js-s1-u04',
    difficulty: 'normal',
    code: 'x',
    codeHash: 'h',
    clientCreatedAt: '2026-01-01T00:00:00.000Z',
    clientVersion: 't',
    pasteEvents: 0,
  };
}

/** 假時鐘：記錄計時器，手動推進 */
function makeClock() {
  let t = 1_000_000;
  const timers: Array<{ at: number; fn: () => void; id: number }> = [];
  let nextId = 1;
  return {
    now: () => t,
    setTimer: (fn: () => void, ms: number) => {
      const id = nextId++;
      timers.push({ at: t + ms, fn, id });
      return id;
    },
    clearTimer: (h: unknown) => {
      const i = timers.findIndex((x) => x.id === h);
      if (i >= 0) timers.splice(i, 1);
    },
    /** 前進到下一個計時器並觸發，回傳等了多久 */
    async fireNext(): Promise<number> {
      timers.sort((a, b) => a.at - b.at);
      const tm = timers.shift();
      if (!tm) throw new Error('沒有等待中的計時器');
      const waited = tm.at - t;
      t = tm.at;
      tm.fn();
      await flushMicrotasks();
      return waited;
    },
    pendingTimers: () => timers.length,
  };
}

const flushMicrotasks = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};

function setup(responses: Array<SubmitResponse | Error>, random = () => 0) {
  const clock = makeClock();
  const kv = new MemoryKv();
  const calls: Submission[] = [];
  let i = 0;
  const storage = {
    async submit(s: Submission): Promise<SubmitResponse> {
      calls.push(s);
      const r = responses[Math.min(i, responses.length - 1)];
      i += 1;
      if (r instanceof Error) throw r;
      return r as SubmitResponse;
    },
  };
  const q = new SubmitQueue({ storage, kv, random, ...clock });
  return { q, kv, calls, clock };
}

describe('computeBackoffMs', () => {
  it('= retryAfterMs × 2^(n-1) × (1 + 0~0.5 抖動)', () => {
    expect(computeBackoffMs(1000, 1, 0)).toBe(1000);
    expect(computeBackoffMs(1000, 2, 0)).toBe(2000);
    expect(computeBackoffMs(1000, 3, 0)).toBe(4000);
    expect(computeBackoffMs(1000, 1, 0.999)).toBeLessThanOrEqual(1500);
    expect(computeBackoffMs(1000, 1, 0.999)).toBeGreaterThan(1450);
    for (const r of [0, 0.25, 0.5, 0.99]) {
      const v = computeBackoffMs(800, 3, r);
      expect(v).toBeGreaterThanOrEqual(3200);
      expect(v).toBeLessThanOrEqual(4800);
    }
  });

  it('有上限，不會成長到好幾分鐘', () => {
    expect(computeBackoffMs(5000, 10, 0)).toBeLessThanOrEqual(60_000);
  });
});

describe('SubmitQueue', () => {
  it('成功：送出一次、佇列清空、localStorage 也清空', async () => {
    const { q, calls, kv } = setup([{ ok: true }]);
    q.enqueue(sub('a'));
    await flushMicrotasks();
    expect(calls.map((c) => c.submissionId)).toEqual(['a']);
    expect(q.snapshot().pending).toBe(0);
    expect(q.snapshot().sent).toBe(1);
    expect(JSON.parse(kv.get(QUEUE_STORAGE_KEY) as string)).toEqual([]);
  });

  it('送出前先寫進 localStorage', async () => {
    let seenInStorage = false;
    const clock = makeClock();
    const kv = new MemoryKv();
    const q = new SubmitQueue({
      storage: {
        async submit() {
          seenInStorage = (kv.get(QUEUE_STORAGE_KEY) ?? '').includes('"submissionId":"a"');
          return { ok: true };
        },
      },
      kv,
      ...clock,
    });
    q.enqueue(sub('a'));
    await flushMicrotasks();
    expect(seenInStorage).toBe(true);
  });

  it('同一個 submissionId 不會重複入列；重試沿用同一個 id', async () => {
    const { q, calls, clock } = setup([new RpcError('BUSY', '', 500), { ok: true }]);
    q.enqueue(sub('same'));
    q.enqueue(sub('same'));
    await flushMicrotasks();
    expect(calls).toHaveLength(1);
    await clock.fireNext();
    expect(calls.map((c) => c.submissionId)).toEqual(['same', 'same']);
    expect(q.snapshot().pending).toBe(0);
  });

  it('伺服器忙碌：依 retryAfterMs 指數退避（抖動 0 時可精確驗證）', async () => {
    const { q, calls, clock } = setup([new RpcError('BUSY', '', 1000)]);
    q.enqueue(sub('a'));
    await flushMicrotasks();
    const waits: number[] = [];
    for (let i = 0; i < 4; i += 1) waits.push(await clock.fireNext());
    expect(waits).toEqual([1000, 2000, 4000, 8000]);
    expect(calls).toHaveLength(5);
  });

  it('抖動：等待時間落在 base ~ base×1.5', async () => {
    const { q, clock } = setup([new RpcError('BUSY', '', 1000)], () => 0.9);
    q.enqueue(sub('a'));
    await flushMicrotasks();
    const w = await clock.fireNext();
    expect(w).toBeGreaterThan(1000);
    expect(w).toBeLessThanOrEqual(1500);
  });

  it(`最多重試 ${MAX_RETRIES} 次（共 ${MAX_RETRIES + 1} 次呼叫）後標記失敗，且不再排計時器`, async () => {
    const { q, calls, clock } = setup([new RpcError('BUSY', '', 100)]);
    q.enqueue(sub('a'));
    await flushMicrotasks();
    for (let i = 0; i < MAX_RETRIES; i += 1) await clock.fireNext();
    expect(calls).toHaveLength(MAX_RETRIES + 1);
    const snap = q.snapshot();
    expect(snap.failed).toBe(1);
    expect(snap.pending).toBe(0);
    expect(clock.pendingTimers()).toBe(0);
  });

  it('失敗後可手動重新送出，重試次數歸零', async () => {
    const { q, calls, clock } = setup([new RpcError('BUSY', '', 100)]);
    q.enqueue(sub('a'));
    await flushMicrotasks();
    for (let i = 0; i < MAX_RETRIES; i += 1) await clock.fireNext();
    expect(q.snapshot().failed).toBe(1);
    q.retryFailed();
    await flushMicrotasks();
    expect(calls).toHaveLength(MAX_RETRIES + 2);
    expect(q.snapshot().items[0]?.retries).toBe(1);
  });

  it('例外（斷線）也會重試，預設基準毫秒', async () => {
    const { q, clock } = setup([new Error('offline'), { ok: true }]);
    q.enqueue(sub('a'));
    await flushMicrotasks();
    expect(q.snapshot().items[0]?.lastError).toBe('offline');
    const w = await clock.fireNext();
    expect(w).toBe(DEFAULT_RETRY_AFTER_MS);
    expect(q.snapshot().sent).toBe(1);
  });

  it('NETWORK／TIMEOUT／INTERNAL 也退避重試', async () => {
    for (const code of ['NETWORK', 'TIMEOUT', 'INTERNAL', 'BAD_RESPONSE'] as const) {
      const { q, calls, clock } = setup([new RpcError(code, 'x'), { ok: true }]);
      q.enqueue(sub('a'));
      await flushMicrotasks();
      expect(q.snapshot().items[0]?.status).toBe('pending');
      await clock.fireNext();
      expect(calls).toHaveLength(2);
      expect(q.snapshot().sent).toBe(1);
    }
  });

  it('伺服器明確拒絕（FORBIDDEN／INVALID／NOT_FOUND／VERSION）→ 直接標失敗、不重試，附中文說明', async () => {
    for (const code of ['FORBIDDEN', 'INVALID', 'NOT_FOUND', 'VERSION', 'TOKEN_INVALID'] as const) {
      const { q, calls, clock } = setup([new RpcError(code, 'server says no')]);
      q.enqueue(sub('a'));
      await flushMicrotasks();
      expect(calls, code).toHaveLength(1);
      expect(q.snapshot().failed, code).toBe(1);
      expect(q.snapshot().items[0]?.lastError, code).not.toBe('server says no');
      expect(clock.pendingTimers(), code).toBe(0);
    }
  });

  it('FORBIDDEN（例如班級已封存）的失敗說明提到權限／班級', async () => {
    const { q } = setup([new RpcError('FORBIDDEN', 'archived')]);
    q.enqueue(sub('a'));
    await flushMicrotasks();
    expect(q.snapshot().items[0]?.lastError).toContain('班級');
  });

  it('RATE_LIMITED 不自動重試：標失敗並說明要等幾分鐘', async () => {
    const { q, calls, clock } = setup([new RpcError('RATE_LIMITED', '', 7 * 60_000)]);
    q.enqueue(sub('a'));
    await flushMicrotasks();
    expect(calls).toHaveLength(1);
    expect(q.snapshot().failed).toBe(1);
    expect(q.snapshot().items[0]?.lastError).toContain('7 分鐘');
    expect(clock.pendingTimers()).toBe(0);
  });

  describe('AUTH_EXPIRED：暫停佇列、不消耗重試次數，重新登入後續送', () => {
    it.each(['AUTH_EXPIRED', 'AUTH_REQUIRED'] as const)('%s → 暫停，項目維持 pending 且 retries 不增加，沒有計時器', async (code) => {
      const { q, calls, clock } = setup([new RpcError(code, 'x')]);
      q.enqueue(sub('a'));
      q.enqueue(sub('b'));
      await flushMicrotasks();
      expect(calls).toHaveLength(1); // 第二筆不會繼續送
      const snap = q.snapshot();
      expect(snap.paused).toBe(true);
      expect(snap.pending).toBe(2);
      expect(snap.failed).toBe(0);
      expect(snap.items.map((i) => i.retries)).toEqual([0, 0]);
      expect(clock.pendingTimers()).toBe(0);
      // 暫停期間再加入的項目也不會送
      q.enqueue(sub('c'));
      await flushMicrotasks();
      expect(calls).toHaveLength(1);
      expect(q.snapshot().pending).toBe(3);
    });

    it('重複過期很多次也不會把重試次數用完（超過 MAX_RETRIES 次仍是 pending）', async () => {
      const { q, calls } = setup([new RpcError('AUTH_EXPIRED', 'x')]);
      q.enqueue(sub('a'));
      await flushMicrotasks();
      for (let i = 0; i < MAX_RETRIES + 3; i += 1) {
        q.resume();
        await flushMicrotasks();
        expect(q.snapshot().paused).toBe(true);
      }
      expect(calls).toHaveLength(MAX_RETRIES + 4);
      expect(q.snapshot().items[0]).toMatchObject({ status: 'pending', retries: 0 });
    });

    it('resume() 後依序送出全部，沿用同一個 submissionId', async () => {
      const { q, calls } = setup([new RpcError('AUTH_EXPIRED', 'x'), { ok: true }]);
      q.enqueue(sub('a'));
      q.enqueue(sub('b'));
      await flushMicrotasks();
      expect(q.snapshot().paused).toBe(true);
      q.resume();
      await flushMicrotasks();
      expect(calls.map((c) => c.submissionId)).toEqual(['a', 'a', 'b']);
      const snap = q.snapshot();
      expect(snap.paused).toBe(false);
      expect(snap.pending).toBe(0);
      expect(snap.sent).toBe(2);
    });

    it('先遇到忙碌（已用掉 2 次重試）再過期：重新登入後從 2 次繼續，不歸零也不多扣', async () => {
      const { q, clock } = setup([new RpcError('BUSY', '', 100), new RpcError('BUSY', '', 100), new RpcError('AUTH_EXPIRED', 'x'), { ok: true }]);
      q.enqueue(sub('a'));
      await flushMicrotasks();
      await clock.fireNext();
      expect(q.snapshot().items[0]?.retries).toBe(2);
      await clock.fireNext();
      expect(q.snapshot().paused).toBe(true);
      expect(q.snapshot().items[0]?.retries).toBe(2);
      q.resume();
      await flushMicrotasks();
      expect(q.snapshot().sent).toBe(1);
    });

    it('resume() 在沒有暫停時不做事', async () => {
      const { q, calls } = setup([{ ok: true }]);
      q.resume();
      await flushMicrotasks();
      expect(calls).toHaveLength(0);
    });

    it('暫停的佇列重新整理後仍然在 localStorage，重開會再試一次', async () => {
      const clock = makeClock();
      const kv = new MemoryKv();
      const q1 = new SubmitQueue({ storage: { submit: async () => { throw new RpcError('AUTH_EXPIRED', ''); } }, kv, ...clock });
      q1.enqueue(sub('a'));
      await flushMicrotasks();
      expect(q1.snapshot().paused).toBe(true);
      const calls: string[] = [];
      const q2 = new SubmitQueue({ storage: { submit: async (s) => { calls.push(s.submissionId); return { ok: true }; } }, kv, ...clock });
      q2.start();
      await flushMicrotasks();
      expect(calls).toEqual(['a']);
    });
  });

  it('dispose 之後不再寫 localStorage（登出清除帳號資料後，進行中的請求不能把佇列寫回去）', async () => {
    const clock = makeClock();
    const kv = new MemoryKv();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => (release = r));
    const q = new SubmitQueue({ storage: { submit: async () => { await gate; return { ok: true }; } }, kv, ...clock });
    q.enqueue(sub('a'));
    await flushMicrotasks();
    expect(kv.get(QUEUE_STORAGE_KEY)).toContain('"a"');
    q.dispose();
    kv.remove(QUEUE_STORAGE_KEY); // 模擬登出清除
    release();
    await flushMicrotasks();
    expect(kv.get(QUEUE_STORAGE_KEY)).toBeNull();
  });

  it('subscribe 可以有多個監聽者，取消訂閱後不再通知', async () => {
    const { q } = setup([{ ok: true }]);
    const a: number[] = [];
    const b: number[] = [];
    const offA = q.subscribe((s) => a.push(s.pending));
    q.subscribe((s) => b.push(s.pending));
    q.enqueue(sub('x'));
    await flushMicrotasks();
    offA();
    const aLen = a.length;
    q.enqueue(sub('y'));
    await flushMicrotasks();
    expect(a).toHaveLength(aLen);
    expect(b.length).toBeGreaterThan(aLen);
  });

  it('重複提交（duplicate:true, ok:true）視為成功', async () => {
    const { q } = setup([{ ok: true, duplicate: true }]);
    q.enqueue(sub('a'));
    await flushMicrotasks();
    expect(q.snapshot().pending).toBe(0);
  });

  it('重新整理後從 localStorage 接著送', async () => {
    const clock = makeClock();
    const kv = new MemoryKv();
    const down = new SubmitQueue({
      storage: { submit: async () => { throw new RpcError('BUSY', '', 1000); } },
      kv,
      random: () => 0,
      ...clock,
    });
    down.enqueue(sub('a'));
    await flushMicrotasks();
    down.dispose();

    const calls: string[] = [];
    const revived = new SubmitQueue({
      storage: {
        submit: async (s) => {
          calls.push(s.submissionId);
          return { ok: true };
        },
      },
      kv,
      ...clock,
    });
    expect(revived.snapshot().pending).toBe(1);
    // 還沒到時間不送；時間到了才送
    revived.start();
    await flushMicrotasks();
    expect(calls).toEqual([]);
    await clock.fireNext();
    expect(calls).toEqual(['a']);
  });

  it('localStorage 壞掉時佇列仍能運作（只存記憶體）', async () => {
    const brokenKv = {
      get() {
        throw new Error('x');
      },
      set() {
        throw new Error('x');
      },
      remove() {
        throw new Error('x');
      },
      removePrefix() {
        throw new Error('x');
      },
    };
    const calls: string[] = [];
    const q = new SubmitQueue({
      storage: {
        submit: async (s) => {
          calls.push(s.submissionId);
          return { ok: true };
        },
      },
      kv: brokenKv,
      ...makeClock(),
    });
    expect(() => q.enqueue(sub('a'))).not.toThrow();
    await flushMicrotasks();
    expect(calls).toEqual(['a']);
  });

  it('onChange 回呼丟例外不影響佇列', async () => {
    const clock = makeClock();
    const q = new SubmitQueue({
      storage: { submit: async () => ({ ok: true }) },
      kv: new MemoryKv(),
      onChange: () => {
        throw new Error('ui');
      },
      ...clock,
    });
    q.enqueue(sub('a'));
    await flushMicrotasks();
    expect(q.snapshot().sent).toBe(1);
  });
});
