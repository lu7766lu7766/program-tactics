/**
 * Google Identity Services（GIS）：「Sign in with Google」按鈕。
 *
 * 這是整個網站唯一會載入的外部腳本（https://accounts.google.com/gsi/client），而且只在需要登入的畫面才載入，
 * 隱私權政策頁等不需要登入的頁面完全不連 Google。
 *
 * 共用電腦注意：
 *  - 只用「按鈕」流程（點了才跳出 Google 的帳號選擇視窗），不呼叫 One Tap／自動登入（prompt）；
 *  - `auto_select: false`，登出時再呼叫 `disableAutoSelect()`；
 *  - ID token 只用一次（交給後端 signIn 換 Session），不存起來。
 */

export const GIS_SRC = 'https://accounts.google.com/gsi/client';

interface CredentialResponse {
  credential?: string;
}

interface GisIdApi {
  initialize(config: { client_id: string; callback: (r: CredentialResponse) => void; auto_select?: boolean; cancel_on_tap_outside?: boolean }): void;
  renderButton(parent: HTMLElement, options: Record<string, unknown>): void;
  disableAutoSelect(): void;
}

interface GisGlobal {
  google?: { accounts?: { id?: GisIdApi } };
}

let loading: Promise<GisIdApi> | null = null;
let initializedFor: string | null = null;
let currentHandler: ((credential: string) => void) | null = null;

/** 載入 GIS 腳本（只載入一次；失敗後可以重試） */
export function loadGis(doc: Document = document, env: GisGlobal = globalThis as GisGlobal, timeoutMs = 15_000): Promise<GisIdApi> {
  const existing = env.google?.accounts?.id;
  if (existing) return Promise.resolve(existing);
  if (loading) return loading;
  loading = new Promise<GisIdApi>((resolve, reject) => {
    const script = doc.createElement('script');
    const fail = (msg: string): void => {
      loading = null;
      script.remove();
      reject(new Error(msg));
    };
    const timer = setTimeout(() => fail('Google 登入元件載入逾時'), timeoutMs);
    script.src = GIS_SRC;
    script.async = true;
    script.onload = () => {
      clearTimeout(timer);
      const api = env.google?.accounts?.id;
      if (api) resolve(api);
      else fail('Google 登入元件載入失敗');
    };
    script.onerror = () => {
      clearTimeout(timer);
      fail('連不上 Google（學校網路可能擋住了 accounts.google.com）');
    };
    doc.head.appendChild(script);
  });
  return loading;
}

export interface GoogleButtonOptions {
  clientId: string;
  onCredential: (idToken: string) => void;
}

/** 在 container 裡畫出 Google 登入按鈕；載入失敗時 reject（呼叫端顯示說明） */
export async function mountGoogleButton(container: HTMLElement, opts: GoogleButtonOptions): Promise<void> {
  const api = await loadGis();
  currentHandler = opts.onCredential;
  if (initializedFor !== opts.clientId) {
    api.initialize({
      client_id: opts.clientId,
      auto_select: false,
      cancel_on_tap_outside: true,
      callback: (r) => {
        if (r.credential && currentHandler) currentHandler(r.credential);
      },
    });
    initializedFor = opts.clientId;
  }
  api.renderButton(container, { type: 'standard', theme: 'outline', size: 'large', text: 'signin_with', shape: 'rectangular', locale: 'zh-TW' });
}

/** 登出時呼叫：下次不要自動沿用上一個人的 Google 帳號 */
export function disableGoogleAutoSelect(env: GisGlobal = globalThis as GisGlobal): void {
  try {
    env.google?.accounts?.id?.disableAutoSelect();
  } catch {
    /* 忽略 */
  }
}
