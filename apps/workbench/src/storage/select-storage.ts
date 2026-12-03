/**
 * 依設定選擇儲存層：
 *  - 有 `VITE_GAS_API_URL` → RpcStorage（正式環境，Google 登入）；
 *  - 否則 → 呼叫端提供的 MockStorage（本機開發與測試，假登入）。
 * 回傳的 `storage` 已包上 `watchAuth`：任何呼叫遇到 AUTH_EXPIRED／AUTH_REQUIRED 都會通知 onAuthError。
 */

import type { StorageApi } from '@pt/contracts';
import type { AppConfig } from '../config';
import { watchAuth } from './auth-watch';
import { RpcStorage, type SignInApi } from './rpc-storage';
import type { SessionStore } from './session-store';

export type StorageKind = 'rpc' | 'mock';

export interface SelectedStorage {
  /** 已包上 AUTH_* 監看的儲存層，給畫面與提交佇列用 */
  storage: StorageApi;
  /** 沒有監看的原始儲存層（signOut 用，避免登出時又觸發「過期」提示） */
  raw: StorageApi;
  backend: SignInApi;
  kind: StorageKind;
}

/**
 * @param makeMock 只有沒設定 GAS 網址時才會被呼叫
 */
export function selectStorage(
  cfg: AppConfig,
  session: SessionStore,
  onAuthError: (e: unknown) => void,
  makeMock: () => StorageApi & SignInApi,
  fetchFn?: typeof fetch,
): SelectedStorage {
  if (cfg.gasApiUrl) {
    const rpc = new RpcStorage({ url: cfg.gasApiUrl, session, ...(fetchFn ? { fetchFn } : {}) });
    return { storage: watchAuth(rpc, onAuthError), raw: rpc, backend: rpc, kind: 'rpc' };
  }
  const mock = makeMock();
  return { storage: watchAuth(mock, onAuthError), raw: mock, backend: mock, kind: 'mock' };
}
