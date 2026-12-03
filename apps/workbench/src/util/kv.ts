/**
 * 安全的 key-value 儲存：包住 localStorage，所有讀寫都 try/catch。
 * localStorage 在無痕視窗、被封鎖或滿了的時候會丟例外；此時退回記憶體，介面不變。
 */

export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): boolean;
  remove(key: string): void;
  /** 刪除所有以 prefix 開頭的 key（登出時清掉這個帳號的本機暫存） */
  removePrefix(prefix: string): void;
}

export class MemoryKv implements KeyValueStore {
  private data = new Map<string, string>();
  get(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  set(key: string, value: string): boolean {
    this.data.set(key, value);
    return true;
  }
  remove(key: string): void {
    this.data.delete(key);
  }
  removePrefix(prefix: string): void {
    for (const k of [...this.data.keys()]) if (k.startsWith(prefix)) this.data.delete(k);
  }
}

/** 取得瀏覽器 localStorage；不可用時回 undefined */
function tryGetLocalStorage(): Storage | undefined {
  try {
    const ls = globalThis.localStorage;
    const probe = '__pt_probe__';
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    return ls;
  } catch {
    return undefined;
  }
}

export class SafeLocalKv implements KeyValueStore {
  private fallback = new MemoryKv();
  private ls: Storage | undefined;

  constructor(ls?: Storage) {
    this.ls = ls ?? tryGetLocalStorage();
  }

  /** 是否真的寫進 localStorage（false = 只在記憶體） */
  get persistent(): boolean {
    return this.ls !== undefined;
  }

  get(key: string): string | null {
    if (this.ls) {
      try {
        return this.ls.getItem(key);
      } catch {
        /* 退回記憶體 */
      }
    }
    return this.fallback.get(key);
  }

  set(key: string, value: string): boolean {
    this.fallback.set(key, value);
    if (!this.ls) return false;
    try {
      this.ls.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  }

  remove(key: string): void {
    this.fallback.remove(key);
    if (!this.ls) return;
    try {
      this.ls.removeItem(key);
    } catch {
      /* 忽略 */
    }
  }

  removePrefix(prefix: string): void {
    this.fallback.removePrefix(prefix);
    if (!this.ls) return;
    try {
      const doomed: string[] = [];
      for (let i = 0; i < this.ls.length; i += 1) {
        const k = this.ls.key(i);
        if (k !== null && k.startsWith(prefix)) doomed.push(k);
      }
      for (const k of doomed) this.ls.removeItem(k);
    } catch {
      /* 忽略 */
    }
  }
}

/** 取得瀏覽器 sessionStorage；不可用（無痕封鎖、不存在）時回 undefined */
export function tryGetSessionStorage(get: () => Storage | undefined = () => globalThis.sessionStorage): Storage | undefined {
  try {
    const ss = get();
    if (!ss) return undefined;
    const probe = '__pt_probe__';
    ss.setItem(probe, '1');
    ss.removeItem(probe);
    return ss;
  } catch {
    return undefined;
  }
}

/**
 * 登入 Session 專用的儲存：只用 sessionStorage（關掉分頁就失效）。
 * sessionStorage 不可用時退回 MemoryKv——絕對不能退回 localStorage，否則 sessionToken 會被寫進磁碟，
 * 在共用電腦上關掉瀏覽器後仍然留著。
 */
export function createSessionKv(get?: () => Storage | undefined): KeyValueStore {
  const ss = tryGetSessionStorage(get);
  return ss ? new SafeLocalKv(ss) : new MemoryKv();
}

export function readJson<T>(kv: KeyValueStore, key: string, fallback: T): T {
  try {
    const raw = kv.get(key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeJson(kv: KeyValueStore, key: string, value: unknown): boolean {
  try {
    return kv.set(key, JSON.stringify(value));
  } catch {
    return false;
  }
}
