import type { SolutionResult } from '@pt/contracts';
import { describe, expect, it } from 'vitest';
import { RpcError } from '../storage/rpc-error';
import { loadSolution } from './solution-view';

/** 模擬老師頁的快取規則：只有 ok 才寫快取 */
async function viewTwice(results: Array<SolutionResult | Error>) {
  const cache = new Map<string, string>();
  let calls = 0;
  const storage = {
    async getSolution(): Promise<SolutionResult> {
      const r = results[Math.min(calls, results.length - 1)];
      calls += 1;
      if (r instanceof Error) throw r;
      return r as SolutionResult;
    },
  };
  const open = async (): Promise<string> => {
    const hit = cache.get('L1');
    if (hit !== undefined) return hit;
    const res = await loadSolution(storage, 'c1', 'L1');
    if (res.ok) cache.set('L1', res.code);
    return res.ok ? res.code : res.message;
  };
  return { first: await open(), second: await open(), calls, cache };
}

describe('loadSolution：取標準解失敗不寫快取，之後可重試', () => {
  it('第一次失敗（沒網路）→ 回錯誤訊息；第二次會重新向後端要並成功', async () => {
    const out = await viewTwice([new RpcError('NETWORK', ''), { released: true, code: 'function solve() {}' }]);
    expect(out.first).toContain('無法取得標準解');
    expect(out.second).toBe('function solve() {}');
    expect(out.calls).toBe(2);
    expect(out.cache.get('L1')).toBe('function solve() {}');
  });

  it('成功後會被快取，不再重複向後端要', async () => {
    const out = await viewTwice([{ released: true, code: 'ok' }]);
    expect(out.first).toBe('ok');
    expect(out.second).toBe('ok');
    expect(out.calls).toBe(1);
  });

  it('後端回 released:false 也不是可快取的成功結果', async () => {
    const res = await loadSolution({ getSolution: async () => ({ released: false }) }, 'c1', 'L1');
    expect(res).toEqual({ ok: false, message: expect.stringContaining('沒有回傳標準解') });
  });

  it('失敗訊息是結果而不是例外：loadSolution 永遠不拋錯', async () => {
    const res = await loadSolution({ getSolution: async () => { throw new Error('boom'); } }, 'c1', 'L1');
    expect(res.ok).toBe(false);
  });
});
