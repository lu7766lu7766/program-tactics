/** 建置時的環境變數（Vercel 專案設定）。純函式，方便測試。 */

export interface AppConfig {
  gasApiUrl: string | null;
  googleClientId: string | null;
  contactEmail: string | null;
}

export interface RawEnv {
  VITE_GAS_API_URL?: string;
  VITE_GOOGLE_CLIENT_ID?: string;
  VITE_CONTACT_EMAIL?: string;
}

function clean(v: string | undefined): string | null {
  const t = (v ?? '').trim();
  return t === '' ? null : t;
}

export function readConfig(env: RawEnv): AppConfig {
  return {
    gasApiUrl: clean(env.VITE_GAS_API_URL),
    googleClientId: clean(env.VITE_GOOGLE_CLIENT_ID),
    contactEmail: clean(env.VITE_CONTACT_EMAIL),
  };
}

/** 設定有問題時回傳給管理者看的說明；沒問題回 null */
export function configProblem(cfg: AppConfig): string | null {
  if (cfg.gasApiUrl === null) return null; // 本機 Mock 模式，不需要其他設定
  if (!/^https:\/\//i.test(cfg.gasApiUrl)) return 'VITE_GAS_API_URL 必須是 https:// 開頭的 GAS Web App 網址。';
  if (cfg.googleClientId === null) return '已設定 VITE_GAS_API_URL，但缺少 VITE_GOOGLE_CLIENT_ID，無法使用 Google 登入。';
  return null;
}
