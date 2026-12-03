import type { SignInResult, WhoAmI } from '@pt/contracts';
import { describe, expect, it } from 'vitest';
import { RpcError } from '../storage/rpc-error';
import { SessionStore } from '../storage/session-store';
import { MemoryKv } from '../util/kv';
import { AccountKv } from '../util/account-kv';
import { AuthController, homeLoadErrorOnSignedIn, restoreFailedText, type AuthState } from './auth-controller';

const meOf = (email: string, name = 'N'): WhoAmI => ({ email, displayName: name, role: 'student', classes: [] });

function make(opts: { whoami?: () => Promise<WhoAmI>; signOut?: () => Promise<{ ok: true }>; now?: () => number } = {}) {
  const sessionKv = new MemoryKv();
  const session = new SessionStore(sessionKv);
  const baseKv = new MemoryKv();
  const calls = { signIn: [] as string[], signOut: 0, signedOutHook: 0 };
  let n = 0;
  const auth = new AuthController({
    backend: {
      async signIn(idToken): Promise<SignInResult> {
        calls.signIn.push(idToken);
        // 假憑證：'tok:<email>'
        const email = idToken.replace('tok:', '');
        n += 1;
        return { sessionToken: `s${n}`, expiresAt: 9_999_999_999, me: meOf(email, `名字-${email}`) };
      },
    },
    raw: {
      whoami: opts.whoami ?? (async () => meOf('restored@example.test')),
      signOut:
        opts.signOut ??
        (async () => {
          calls.signOut += 1;
          return { ok: true };
        }),
    },
    storage: { whoami: opts.whoami ?? (async () => meOf('a@example.test')) },
    session,
    baseKv,
    onSignedOut: () => void (calls.signedOutHook += 1),
    ...(opts.now ? { now: opts.now } : {}),
  });
  const states: AuthState[] = [];
  auth.subscribe((s) => states.push(s));
  return { auth, session, sessionKv, baseKv, calls, states };
}

describe('AuthController：登入', () => {
  it('signInWithIdToken：Session 存進 sessionStorage 的 KV（不在 localStorage），email 轉小寫，狀態 signed-in', async () => {
    const { auth, session, sessionKv, baseKv } = make();
    const me = await auth.signInWithIdToken('tok:Student-A@Example.test');
    expect(me.email).toBe('student-a@example.test');
    expect(auth.state).toMatchObject({ status: 'signed-in' });
    expect(session.token()).toBe('s1');
    expect(sessionKv.get('pt.session.v1')).toContain('s1');
    expect(baseKv.get('pt.session.v1')).toBeNull();
    expect(auth.email).toBe('student-a@example.test');
  });

  it('登入失敗（TOKEN_INVALID）→ 丟出，狀態維持 signed-out', async () => {
    const { auth } = make();
    (auth as unknown as { deps: { backend: { signIn: () => Promise<never> } } }).deps.backend.signIn = async () => {
      throw new RpcError('TOKEN_INVALID', 'x');
    };
    await expect(auth.signInWithIdToken('bad')).rejects.toMatchObject({ code: 'TOKEN_INVALID' });
    expect(auth.state.status).toBe('signed-out');
  });
});

describe('AuthController：重新整理後的 restore', () => {
  it('沒有 Session → 維持 signed-out', async () => {
    const { auth } = make();
    await auth.restore();
    expect(auth.state.status).toBe('signed-out');
  });

  it('Session 還有效 → signed-in，並用 whoami 取回班級清單', async () => {
    const { auth, session } = make({ whoami: async () => ({ ...meOf('a@example.test', '甲'), classes: [{ classId: 'c', name: 'x', myRole: 'student', alias: 'al', archived: false }] }) });
    session.set({ sessionToken: 's', expiresAt: 9_999_999_999, email: 'A@example.test', displayName: '甲' });
    await auth.restore();
    expect(auth.state).toMatchObject({ status: 'signed-in', me: { email: 'a@example.test' } });
    expect(auth.state.status === 'signed-in' && auth.state.me.classes).toHaveLength(1);
  });

  it('Session 已過期（本機時間判斷）→ 清掉、signed-out', async () => {
    const { auth, session } = make({ now: () => 2_000_000_000_000 });
    session.set({ sessionToken: 's', expiresAt: 1_000, email: 'a@example.test', displayName: 'A' });
    await auth.restore();
    expect(auth.state.status).toBe('signed-out');
    expect(session.token()).toBeNull();
  });

  it('whoami 回 AUTH_EXPIRED（伺服器端已失效）→ 清掉、signed-out；沒網路則維持登入', async () => {
    const a = make({ whoami: async () => { throw new RpcError('AUTH_EXPIRED', ''); } });
    a.session.set({ sessionToken: 's', expiresAt: 9_999_999_999, email: 'a@example.test', displayName: 'A' });
    await a.auth.restore();
    expect(a.auth.state.status).toBe('signed-out');
    expect(a.session.token()).toBeNull();

    const b = make({ whoami: async () => { throw new RpcError('NETWORK', ''); } });
    b.session.set({ sessionToken: 's', expiresAt: 9_999_999_999, email: 'a@example.test', displayName: 'A' });
    await b.auth.restore();
    expect(b.auth.state.status).toBe('signed-in');
  });
});

describe('AuthController：斷線時還原登入狀態失敗，要讓首頁能顯示錯誤並重試', () => {
  it('沒網路：維持登入，restoreError 記下原因；提示文字是中文並提到「重試」', async () => {
    const { auth, session } = make({ whoami: async () => { throw new RpcError('NETWORK', ''); } });
    session.set({ sessionToken: 's', expiresAt: 9_999_999_999, email: 'a@example.test', displayName: 'A' });
    await auth.restore();
    expect(auth.state.status).toBe('signed-in');
    expect(auth.restoreError).toBeInstanceOf(RpcError);
    const text = restoreFailedText(auth.restoreError);
    expect(text).toContain('無法確認登入狀態');
    expect(text).toContain('重試');
  });

  it('重試（refreshMe）成功後 restoreError 清除；沒失敗過時一直是 null', async () => {
    let online = false;
    const { auth, session } = make({
      whoami: async () => {
        if (!online) throw new RpcError('NETWORK', '');
        return { ...meOf('a@example.test', 'A'), classes: [{ classId: 'c', name: '甲班', myRole: 'student', alias: 'al', archived: false }] };
      },
    });
    session.set({ sessionToken: 's', expiresAt: 9_999_999_999, email: 'a@example.test', displayName: 'A' });
    await auth.restore();
    expect(auth.restoreError).not.toBeNull();
    await expect(auth.refreshMe()).rejects.toBeDefined(); // 仍然斷線：錯誤維持
    expect(auth.restoreError).not.toBeNull();
    online = true;
    await auth.refreshMe();
    expect(auth.restoreError).toBeNull();
    expect(auth.state.status === 'signed-in' && auth.state.me.classes).toHaveLength(1);

    const fresh = make();
    await fresh.auth.restore();
    expect(fresh.auth.restoreError).toBeNull();
  });

  it('AUTH_EXPIRED 不算「還原失敗」：直接登出，沒有 restoreError', async () => {
    const { auth, session } = make({ whoami: async () => { throw new RpcError('AUTH_EXPIRED', ''); } });
    session.set({ sessionToken: 's', expiresAt: 9_999_999_999, email: 'a@example.test', displayName: 'A' });
    await auth.restore();
    expect(auth.state.status).toBe('signed-out');
    expect(auth.restoreError).toBeNull();
  });
});

describe('還原失敗的錯誤不會殘留到登出／重新登入之後', () => {
  async function failedRestore() {
    const m = make({ whoami: async () => { throw new RpcError('NETWORK', ''); } });
    m.session.set({ sessionToken: 's', expiresAt: 9_999_999_999, email: 'a@example.test', displayName: 'A' });
    await m.auth.restore();
    expect(m.auth.restoreError).not.toBeNull();
    return m;
  }

  it('restore 失敗 → 登出 → restoreError 為 null', async () => {
    const { auth } = await failedRestore();
    await auth.signOut();
    expect(auth.state.status).toBe('signed-out');
    expect(auth.restoreError).toBeNull();
  });

  it('restore 失敗 → 換別的帳號登入成功 → restoreError 為 null', async () => {
    const { auth } = await failedRestore();
    await auth.signInWithIdToken('tok:other@example.test');
    expect(auth.state).toMatchObject({ status: 'signed-in', me: { email: 'other@example.test' } });
    expect(auth.restoreError).toBeNull();
  });

  it('restore 失敗 → 同帳號過期後重新登入 → restoreError 為 null，首頁錯誤不殘留', async () => {
    const { auth } = await failedRestore();
    let home: string | null = homeLoadErrorOnSignedIn({ sameAccount: false, restoreError: auth.restoreError, current: null });
    expect(home).toContain('無法確認登入狀態');
    auth.markExpired();
    expect(auth.state.status).toBe('expired');
    await auth.signInWithIdToken('tok:a@example.test');
    expect(auth.restoreError).toBeNull();
    home = homeLoadErrorOnSignedIn({ sameAccount: true, restoreError: auth.restoreError, current: home });
    expect(home).toBeNull();
  });
});

describe('homeLoadErrorOnSignedIn（shell 用的純判斷）', () => {
  const err = new RpcError('NETWORK', '');
  it('換帳號／剛登入：有還原失敗才顯示提示，否則清空', () => {
    expect(homeLoadErrorOnSignedIn({ sameAccount: false, restoreError: err, current: null })).toBe(restoreFailedText(err));
    expect(homeLoadErrorOnSignedIn({ sameAccount: false, restoreError: null, current: '舊的' })).toBeNull();
  });
  it('同帳號：restoreError 已清掉 → 清除首頁錯誤；仍有 restoreError → 維持目前提示', () => {
    expect(homeLoadErrorOnSignedIn({ sameAccount: true, restoreError: null, current: '無法確認登入狀態' })).toBeNull();
    expect(homeLoadErrorOnSignedIn({ sameAccount: true, restoreError: err, current: 'X' })).toBe('X');
  });
});

describe('AuthController：過期與重新登入', () => {
  it('markExpired：狀態 expired（記得是誰），失效的 token 被丟掉；只有登入中才會變 expired', async () => {
    const { auth, session } = make();
    auth.markExpired();
    expect(auth.state.status).toBe('signed-out');
    await auth.signInWithIdToken('tok:a@example.test');
    auth.markExpired();
    expect(auth.state).toMatchObject({ status: 'expired', email: 'a@example.test' });
    expect(session.token()).toBeNull();
    expect(auth.email).toBe('a@example.test');
    expect(auth.accountKv()).not.toBeNull(); // 過期不清本機資料
  });

  it('同一個帳號重新登入 → 回到 signed-in（email 不變）', async () => {
    const { auth, states } = make();
    await auth.signInWithIdToken('tok:a@example.test');
    auth.markExpired();
    await auth.signInWithIdToken('tok:a@example.test');
    expect(states.map((s) => s.status)).toEqual(['signed-in', 'expired', 'signed-in']);
  });
});

describe('AuthController：登出', () => {
  it('呼叫後端 signOut、清掉 Session 與「這個帳號」的本機資料，不動別的帳號，狀態 signed-out', async () => {
    const { auth, session, baseKv, calls } = make();
    await auth.signInWithIdToken('tok:a@example.test');
    const mine = auth.accountKv() as AccountKv;
    mine.set('pt.state.v1.js-s1-u01', '我的程式');
    mine.set('pt.submitQueue.v1', '[]');
    const other = new AccountKv(baseKv, 'b@example.test');
    other.set('pt.state.v1.js-s1-u01', 'B 的程式');

    await auth.signOut();
    expect(calls.signOut).toBe(1);
    expect(calls.signedOutHook).toBe(1);
    expect(auth.state.status).toBe('signed-out');
    expect(session.token()).toBeNull();
    expect(new AccountKv(baseKv, 'a@example.test').get('pt.state.v1.js-s1-u01')).toBeNull();
    expect(new AccountKv(baseKv, 'a@example.test').get('pt.submitQueue.v1')).toBeNull();
    expect(other.get('pt.state.v1.js-s1-u01')).toBe('B 的程式');
  });

  it('後端 signOut 失敗或沒回應也照樣登出（不能卡住共用電腦）', async () => {
    const failing = make({ signOut: async () => { throw new RpcError('NETWORK', ''); } });
    await failing.auth.signInWithIdToken('tok:a@example.test');
    await failing.auth.signOut();
    expect(failing.auth.state.status).toBe('signed-out');

    const hanging = make({ signOut: () => new Promise(() => undefined) });
    (hanging.auth as unknown as { deps: { signOutTimeoutMs: number } }).deps.signOutTimeoutMs = 20;
    await hanging.auth.signInWithIdToken('tok:a@example.test');
    await hanging.auth.signOut();
    expect(hanging.auth.state.status).toBe('signed-out');
    expect(hanging.session.token()).toBeNull();
  });

  it('登出後換另一個帳號：看不到前一個人的本機資料', async () => {
    const { auth } = make();
    await auth.signInWithIdToken('tok:a@example.test');
    auth.accountKv()?.set('pt.state.v1.js-s1-u01', 'A 的答案');
    await auth.signOut();
    await auth.signInWithIdToken('tok:b@example.test');
    expect(auth.accountKv()?.get('pt.state.v1.js-s1-u01')).toBeNull();
  });
});
