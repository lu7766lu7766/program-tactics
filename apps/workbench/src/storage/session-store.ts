/**
 * 登入 Session 的保存處：放在 sessionStorage（關掉分頁／瀏覽器就失效，適合共用電腦）。
 * 只存 sessionToken、到期時間與顯示用的 email／名稱；絕不寫進 localStorage。
 */

import { readJson, writeJson, type KeyValueStore } from '../util/kv';

export const SESSION_KEY = 'pt.session.v1';

export interface StoredSession {
  sessionToken: string;
  /** Unix 秒 */
  expiresAt: number;
  email: string;
  displayName: string;
}

export class SessionStore {
  private cache: StoredSession | null | undefined;

  constructor(private readonly kv: KeyValueStore) {}

  get(): StoredSession | null {
    if (this.cache !== undefined) return this.cache;
    const raw = readJson<Partial<StoredSession> | null>(this.kv, SESSION_KEY, null);
    const ok =
      raw &&
      typeof raw.sessionToken === 'string' &&
      raw.sessionToken !== '' &&
      typeof raw.expiresAt === 'number' &&
      typeof raw.email === 'string' &&
      typeof raw.displayName === 'string';
    this.cache = ok ? (raw as StoredSession) : null;
    return this.cache;
  }

  token(): string | null {
    return this.get()?.sessionToken ?? null;
  }

  set(s: StoredSession): void {
    this.cache = s;
    writeJson(this.kv, SESSION_KEY, s);
  }

  clear(): void {
    this.cache = null;
    this.kv.remove(SESSION_KEY);
  }
}
