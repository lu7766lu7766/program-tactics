import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryKv, SafeLocalKv, createSessionKv, readJson, writeJson } from './kv';
import { sha256Hex } from './sha256';
import { uuidv4 } from './uuid';

describe('sha256Hex', () => {
  it('與 Web Crypto 結果一致（含中文、空字串、跨區塊長度）', async () => {
    const ref = async (s: string): Promise<string> =>
      Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))), (b) =>
        b.toString(16).padStart(2, '0'),
      ).join('');
    for (const s of ['', 'abc', '史萊姆守門員', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(64), 'if (a) {\n}'.repeat(500)]) {
      expect(sha256Hex(s)).toBe(await ref(s));
    }
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});

describe('uuidv4', () => {
  it('符合 v4 格式且不重複', () => {
    const re = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    const ids = new Set(Array.from({ length: 50 }, () => uuidv4()));
    expect(ids.size).toBe(50);
    for (const id of ids) expect(id).toMatch(re);
  });
});

describe('SafeLocalKv', () => {
  it('localStorage 丟例外時退回記憶體、不拋錯', () => {
    const broken = {
      getItem() {
        throw new Error('blocked');
      },
      setItem() {
        throw new Error('quota');
      },
      removeItem() {
        throw new Error('blocked');
      },
    } as unknown as Storage;
    const kv = new SafeLocalKv(broken);
    expect(kv.set('a', '1')).toBe(false);
    expect(kv.get('a')).toBe('1'); // 讀取失敗時退回記憶體副本
    expect(() => kv.remove('a')).not.toThrow();
    expect(kv.get('a')).toBeNull();
  });

  it('readJson 遇到壞 JSON 回 fallback；writeJson 可往返', () => {
    const kv = new MemoryKv();
    kv.set('bad', '{oops');
    expect(readJson(kv, 'bad', 7)).toBe(7);
    expect(writeJson(kv, 'good', { a: 1 })).toBe(true);
    expect(readJson(kv, 'good', null)).toEqual({ a: 1 });
  });
});

describe('createSessionKv：session token 絕不能落到 localStorage', () => {
  function fakeLocalStorage(): { storage: Storage; writes: string[]; data: Map<string, string> } {
    const data = new Map<string, string>();
    const writes: string[] = [];
    const storage = {
      get length() {
        return data.size;
      },
      key: (i: number) => [...data.keys()][i] ?? null,
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => {
        writes.push(k);
        data.set(k, v);
      },
      removeItem: (k: string) => {
        data.delete(k);
      },
      clear: () => data.clear(),
    } as unknown as Storage;
    return { storage, writes, data };
  }

  afterEach(() => vi.unstubAllGlobals());

  it('sessionStorage 存取時丟例外：改用記憶體，localStorage 完全沒有被寫入', () => {
    const ls = fakeLocalStorage();
    vi.stubGlobal('localStorage', ls.storage);
    const kv = createSessionKv(() => {
      throw new Error('SecurityError');
    });
    expect(kv.set('pt.session', JSON.stringify({ sessionToken: 'SECRET-TOKEN' }))).toBe(true);
    expect(kv.get('pt.session')).toContain('SECRET-TOKEN');
    expect(ls.writes).toEqual([]);
    expect([...ls.data.values()].join('')).not.toContain('SECRET-TOKEN');
  });

  it('sessionStorage 不存在（undefined）：同樣只用記憶體', () => {
    const ls = fakeLocalStorage();
    vi.stubGlobal('localStorage', ls.storage);
    vi.stubGlobal('sessionStorage', undefined);
    const kv = createSessionKv();
    kv.set('pt.session', 'SECRET-TOKEN');
    expect(kv.get('pt.session')).toBe('SECRET-TOKEN');
    expect(ls.writes).toEqual([]);
  });

  it('sessionStorage 探測時寫入失敗（滿了或被封鎖）：同樣只用記憶體', () => {
    const ls = fakeLocalStorage();
    vi.stubGlobal('localStorage', ls.storage);
    const broken = {
      setItem() {
        throw new Error('quota');
      },
      removeItem() {},
      getItem: () => null,
    } as unknown as Storage;
    const kv = createSessionKv(() => broken);
    kv.set('pt.session', 'SECRET-TOKEN');
    expect(kv.get('pt.session')).toBe('SECRET-TOKEN');
    expect(ls.writes).toEqual([]);
  });

  it('sessionStorage 正常時寫進 sessionStorage，不碰 localStorage', () => {
    const ls = fakeLocalStorage();
    const ss = fakeLocalStorage();
    vi.stubGlobal('localStorage', ls.storage);
    const kv = createSessionKv(() => ss.storage);
    kv.set('pt.session', 'SECRET-TOKEN');
    expect(ss.data.get('pt.session')).toBe('SECRET-TOKEN');
    expect(ls.writes).toEqual([]);
  });
});
