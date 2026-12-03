/**
 * 登入狀態：signed-out／signed-in／expired。
 *
 *  - 登入：把 Google ID token 交給後端 `signIn` 換 Session，Session 存在 sessionStorage；
 *  - 登出：呼叫後端 `signOut`（撤銷 Session），清掉 Session 與「這個帳號」的本機暫存（依帳號雜湊分開的 key）；
 *  - 過期：任何呼叫收到 AUTH_EXPIRED → `markExpired()`，畫面要求重新登入；
 *    重新登入同一個帳號時，編輯中的程式與提交佇列都留著，佇列繼續送出。
 */

import type { SignInResult, StorageApi, WhoAmI } from '@pt/contracts';
import { AccountKv } from '../util/account-kv';
import type { KeyValueStore } from '../util/kv';
import { describeError, isAuthError } from '../storage/rpc-error';
import type { SignInApi } from '../storage/rpc-storage';
import type { SessionStore } from '../storage/session-store';

export type AuthState =
  | { status: 'signed-out' }
  | { status: 'signed-in'; me: WhoAmI }
  | { status: 'expired'; email: string; displayName: string };

export interface AuthDeps {
  backend: SignInApi;
  /** 沒有 AUTH 監看的儲存層：restore／signOut 用，不會因為過期再觸發提示 */
  raw: Pick<StorageApi, 'whoami' | 'signOut'>;
  /** 有 AUTH 監看的儲存層：refreshMe 用 */
  storage: Pick<StorageApi, 'whoami'>;
  session: SessionStore;
  /** 放帳號本機資料的 localStorage（會再依帳號分開） */
  baseKv: KeyValueStore;
  now?: () => number;
  /** 登出時額外要做的事（例如 GIS disableAutoSelect） */
  onSignedOut?: () => void;
  /** 等 signOut 回應的上限（毫秒）；網路不好也不能卡住登出 */
  signOutTimeoutMs?: number;
}

/** 重新整理後還原登入狀態失敗（沒網路等）時，首頁要顯示的中文提示。 */
export function restoreFailedText(e: unknown): string {
  return `無法確認登入狀態與班級清單（可能是網路不穩）：${describeError(e)}。請按「重試」。`;
}

/**
 * 登入狀態變成 signed-in 時，首頁錯誤提示（homeLoadError）該是什麼。
 *  - 換了帳號（或剛登入）：還原失敗才顯示「無法確認登入狀態」，否則沒有錯誤；
 *  - 同一個帳號（過期後重新登入、班級清單更新）：還原失敗的原因已清掉（restoreError 為 null）就一併清掉首頁錯誤，
 *    否則維持目前的提示。
 */
export function homeLoadErrorOnSignedIn(args: { sameAccount: boolean; restoreError: unknown; current: string | null }): string | null {
  const { sameAccount, restoreError, current } = args;
  if (restoreError !== null) return sameAccount ? current : restoreFailedText(restoreError);
  return null;
}

export class AuthController {
  private st: AuthState = { status: 'signed-out' };
  private restoreErr: unknown = null;
  private listeners = new Set<(s: AuthState) => void>();
  private readonly now: () => number;

  constructor(private readonly deps: AuthDeps) {
    this.now = deps.now ?? (() => Date.now());
  }

  get state(): AuthState {
    return this.st;
  }

  subscribe(fn: (s: AuthState) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private set(s: AuthState): void {
    this.st = s;
    for (const fn of [...this.listeners]) {
      try {
        fn(s);
      } catch {
        /* 監聽者出錯不影響登入狀態 */
      }
    }
  }

  /** 開啟網頁時還原登入狀態失敗（非驗證類錯誤）的原因；沒失敗或之後已成功重新載入則為 null */
  get restoreError(): unknown {
    return this.restoreErr;
  }

  /** 目前（或剛過期）的帳號 email；未登入 null */
  get email(): string | null {
    if (this.st.status === 'signed-in') return this.st.me.email;
    if (this.st.status === 'expired') return this.st.email;
    return null;
  }

  /** 這個帳號專用的本機儲存；未登入 null */
  accountKv(): AccountKv | null {
    const email = this.email;
    return email ? new AccountKv(this.deps.baseKv, email) : null;
  }

  /** 開啟網頁時：沿用 sessionStorage 裡還沒過期的 Session（重新整理不用再登入） */
  async restore(): Promise<void> {
    this.restoreErr = null;
    const stored = this.deps.session.get();
    if (!stored) return;
    if (stored.expiresAt * 1000 <= this.now()) {
      this.deps.session.clear();
      return;
    }
    const email = stored.email.toLowerCase();
    this.set({ status: 'signed-in', me: { email, displayName: stored.displayName, role: 'student', classes: [] } });
    try {
      const me = await this.deps.raw.whoami();
      this.set({ status: 'signed-in', me: { ...me, email: me.email.toLowerCase() } });
    } catch (e) {
      if (isAuthError(e)) {
        this.deps.session.clear();
        this.set({ status: 'signed-out' });
        return;
      }
      // 其他錯誤（沒網路）：先維持登入狀態，記下原因；首頁會顯示提示與「重試」按鈕（見 restoreError）
      this.restoreErr = e;
    }
  }

  async signInWithIdToken(idToken: string): Promise<WhoAmI> {
    const res: SignInResult = await this.deps.backend.signIn(idToken);
    const me: WhoAmI = { ...res.me, email: res.me.email.toLowerCase() };
    this.deps.session.set({ sessionToken: res.sessionToken, expiresAt: res.expiresAt, email: me.email, displayName: me.displayName });
    this.restoreErr = null; // 重新登入成功：先前「還原失敗」的原因已不適用（可能換了帳號）
    this.set({ status: 'signed-in', me });
    return me;
  }

  /** 重新讀取班級清單（加入班級、開班之後） */
  async refreshMe(): Promise<WhoAmI | null> {
    if (this.st.status !== 'signed-in') return null;
    const me = await this.deps.storage.whoami();
    this.restoreErr = null;
    const next: WhoAmI = { ...me, email: me.email.toLowerCase() };
    if (this.st.status === 'signed-in') this.set({ status: 'signed-in', me: next });
    return next;
  }

  markExpired(): void {
    if (this.st.status !== 'signed-in') return;
    const { email, displayName } = this.st.me;
    this.deps.session.clear(); // 失效的 token 不再送出去，後續呼叫直接回 AUTH_REQUIRED
    this.set({ status: 'expired', email, displayName });
  }

  async signOut(): Promise<void> {
    const kv = this.accountKv();
    const hadToken = this.deps.session.token() !== null;
    if (hadToken) {
      const timeout = new Promise<void>((resolve) => setTimeout(resolve, this.deps.signOutTimeoutMs ?? 5000));
      await Promise.race([this.deps.raw.signOut().then(() => undefined, () => undefined), timeout]);
    }
    this.deps.session.clear();
    kv?.clear();
    this.deps.onSignedOut?.();
    this.restoreErr = null;
    this.set({ status: 'signed-out' });
  }
}
