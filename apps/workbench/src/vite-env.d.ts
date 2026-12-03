/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Google Identity Services 的 OAuth Client ID（Web application 類型） */
  readonly VITE_GOOGLE_CLIENT_ID?: string;
  /** GAS Web App 的 /exec 網址；沒設定就用本機的 MockStorage（假登入） */
  readonly VITE_GAS_API_URL?: string;
  /** 隱私權政策頁顯示的聯絡信箱（刪除申請對象），不要寫死在程式碼 */
  readonly VITE_CONTACT_EMAIL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
