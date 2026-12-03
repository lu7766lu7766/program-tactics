/**
 * 依帳號分開的本機儲存：所有 key 都加上「帳號 email 的雜湊」前綴，不存明文 email。
 *
 * 學校電腦多人共用（還原卡），同一台電腦上不同帳號的程式存檔、提交佇列、計時開始時間都不能互相看到；
 * 登出時 `clear()` 會把這個帳號的所有 key 一次清掉。
 */

import { sha256Hex } from './sha256';
import type { KeyValueStore } from './kv';

export const ACCOUNT_KEY_ROOT = 'pt.u.';

/** email（小寫、去空白）→ 16 個十六進位字元。加鹽只是避免和別處的 sha256 撞在一起，不是安全機制。 */
export function accountHash(email: string): string {
  return sha256Hex(`pt-account\u0000${email.trim().toLowerCase()}`).slice(0, 16);
}

export function accountPrefix(email: string): string {
  return `${ACCOUNT_KEY_ROOT}${accountHash(email)}.`;
}

export class AccountKv implements KeyValueStore {
  readonly prefix: string;

  constructor(
    private readonly base: KeyValueStore,
    email: string,
  ) {
    this.prefix = accountPrefix(email);
  }

  get(key: string): string | null {
    return this.base.get(this.prefix + key);
  }

  set(key: string, value: string): boolean {
    return this.base.set(this.prefix + key, value);
  }

  remove(key: string): void {
    this.base.remove(this.prefix + key);
  }

  removePrefix(prefix: string): void {
    this.base.removePrefix(this.prefix + prefix);
  }

  /** 清掉這個帳號的所有本機資料（登出用） */
  clear(): void {
    this.base.removePrefix(this.prefix);
  }
}
