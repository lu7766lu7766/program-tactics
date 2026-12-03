/** 測試用：一個 MockStorage ＋ 記憶體裡的 Session，可以切換「現在是誰在呼叫」。 */
import type { Role } from '@pt/contracts';
import { MockStorage, mockIdToken, type MockStorageOptions } from '../storage/mock-storage';
import { SessionStore } from '../storage/session-store';
import { MemoryKv } from '../util/kv';

export function mockWorld(opts: Partial<MockStorageOptions> & { now?: () => number } = {}) {
  const session = new SessionStore(new MemoryKv());
  const mock = new MockStorage({ session, ...opts });
  return {
    mock,
    session,
    /** 以這個帳號登入（取代目前的 Session），回傳 signIn 的結果 */
    async signInAs(email: string, name = email, role: Role = 'student') {
      const res = await mock.signIn(mockIdToken(email, name, role));
      session.set({ sessionToken: res.sessionToken, expiresAt: res.expiresAt, email: res.me.email, displayName: res.me.displayName });
      return res;
    },
  };
}
