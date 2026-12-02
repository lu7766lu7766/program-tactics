/**
 * 安全的 key-value 儲存：包住 localStorage，所有讀寫都 try/catch。
 * localStorage 在無痕視窗、被封鎖或滿了的時候會丟例外；此時退回記憶體，介面不變。
 */

export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): boolean;
  remove(key: string): void;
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
