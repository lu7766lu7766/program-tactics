import { describe, expect, it } from 'vitest';
import { AccountKv, accountHash, accountPrefix } from './account-kv';
import { MemoryKv, SafeLocalKv } from './kv';

/** 假的 localStorage（有 key()／length，供 removePrefix 掃描） */
function fakeStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  } as Storage;
}

describe('accountHash／accountPrefix', () => {
  it('同一個 email（大小寫、前後空白不同）得到同一個前綴；不同帳號不同；不含明文', () => {
    const a = accountPrefix('Student-A@Example.test ');
    expect(a).toBe(accountPrefix('student-a@example.test'));
    expect(a).not.toBe(accountPrefix('student-b@example.test'));
    expect(a).not.toContain('student');
    expect(a).not.toContain('example');
    expect(accountHash('x@example.test')).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe('AccountKv：localStorage 的 key 依帳號分開', () => {
  it('兩個帳號各自讀寫同名 key 互不影響，真正存進 localStorage 的 key 都帶帳號前綴', () => {
    const ls = fakeStorage();
    const base = new SafeLocalKv(ls);
    const a = new AccountKv(base, 'student-a@example.test');
    const b = new AccountKv(base, 'student-b@example.test');
    a.set('pt.state.v1.js-s1-u04', 'A 的程式');
    b.set('pt.state.v1.js-s1-u04', 'B 的程式');
    a.set('pt.submitQueue.v1', '[A]');
    expect(a.get('pt.state.v1.js-s1-u04')).toBe('A 的程式');
    expect(b.get('pt.state.v1.js-s1-u04')).toBe('B 的程式');
    expect(b.get('pt.submitQueue.v1')).toBeNull();
    const keys = Array.from({ length: ls.length }, (_, i) => ls.key(i) as string);
    expect(keys).toHaveLength(3);
    for (const k of keys) {
      expect(k.startsWith('pt.u.')).toBe(true);
      expect(k).not.toContain('example.test');
      expect(k).not.toContain('student');
    }
  });

  it('clear() 只清自己的帳號，別的帳號與未帶前綴的 key 不受影響；登出後同帳號再登入看不到舊資料', () => {
    const ls = fakeStorage();
    const base = new SafeLocalKv(ls);
    ls.setItem('other.key', 'keep');
    const a = new AccountKv(base, 'student-a@example.test');
    const b = new AccountKv(base, 'student-b@example.test');
    a.set('k1', '1');
    a.set('k2', '2');
    b.set('k1', 'b');
    a.clear();
    expect(a.get('k1')).toBeNull();
    expect(a.get('k2')).toBeNull();
    expect(b.get('k1')).toBe('b');
    expect(ls.getItem('other.key')).toBe('keep');
    expect(new AccountKv(base, 'student-a@example.test').get('k1')).toBeNull();
  });

  it('removePrefix（帳號內）只刪符合的 key；MemoryKv 也支援', () => {
    const base = new MemoryKv();
    const a = new AccountKv(base, 'student-a@example.test');
    a.set('pt.state.v1.x', '1');
    a.set('pt.state.v1.y', '2');
    a.set('pt.lastLevel.v1', 'z');
    a.removePrefix('pt.state.');
    expect(a.get('pt.state.v1.x')).toBeNull();
    expect(a.get('pt.lastLevel.v1')).toBe('z');
  });

  it('localStorage 壞掉時仍然只在記憶體運作，不丟例外', () => {
    const broken = {
      get length(): number {
        throw new Error('x');
      },
      key: () => {
        throw new Error('x');
      },
      getItem: () => {
        throw new Error('x');
      },
      setItem: () => {
        throw new Error('x');
      },
      removeItem: () => {
        throw new Error('x');
      },
    } as unknown as Storage;
    const a = new AccountKv(new SafeLocalKv(broken), 'a@example.test');
    expect(() => a.set('k', 'v')).not.toThrow();
    expect(a.get('k')).toBe('v');
    expect(() => a.clear()).not.toThrow();
    expect(a.get('k')).toBeNull();
  });
});
