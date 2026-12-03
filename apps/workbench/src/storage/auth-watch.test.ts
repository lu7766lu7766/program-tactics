import type { StorageApi } from '@pt/contracts';
import { describe, expect, it } from 'vitest';
import { RpcError } from './rpc-error';
import { watchAuth } from './auth-watch';

describe('watchAuth：AUTH_EXPIRED／AUTH_REQUIRED 時通知，其他錯誤不通知，錯誤照樣丟出', () => {
  const make = (err: unknown) => {
    const seen: unknown[] = [];
    const inner = { whoami: async () => { if (err) throw err; return { ok: 1 }; }, submit: async () => { throw err; } } as unknown as StorageApi;
    return { api: watchAuth(inner, (e) => seen.push(e)), seen };
  };

  it('AUTH_EXPIRED → 通知一次並重新丟出', async () => {
    const e = new RpcError('AUTH_EXPIRED', 'x');
    const { api, seen } = make(e);
    await expect(api.whoami()).rejects.toBe(e);
    expect(seen).toEqual([e]);
  });

  it('AUTH_REQUIRED 也通知；FORBIDDEN／NETWORK 不通知', async () => {
    const a = make(new RpcError('AUTH_REQUIRED', 'x'));
    await expect(a.api.submit({} as never)).rejects.toBeInstanceOf(RpcError);
    expect(a.seen).toHaveLength(1);
    for (const code of ['FORBIDDEN', 'NETWORK', 'RATE_LIMITED'] as const) {
      const b = make(new RpcError(code, 'x'));
      await expect(b.api.whoami()).rejects.toBeInstanceOf(RpcError);
      expect(b.seen, code).toHaveLength(0);
    }
  });

  it('成功時原樣回傳', async () => {
    const { api, seen } = make(null);
    expect(await api.whoami()).toEqual({ ok: 1 });
    expect(seen).toHaveLength(0);
  });
});
