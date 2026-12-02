/**
 * 依執行環境選擇儲存層：
 *  - 在 GAS HtmlService 裡（`typeof google !== 'undefined' && google.script`）→ GasStorage；
 *  - 其他（本機 `npm run dev`、單元測試）→ 呼叫端提供的 MockStorage。
 */

import type { StorageApi } from '@pt/contracts';
import { GasStorage, hasGoogleScriptRun } from './gas-storage';

export type StorageKind = 'gas' | 'mock';

export interface SelectedStorage {
  storage: StorageApi;
  kind: StorageKind;
}

/**
 * @param makeMock 只有在不是 GAS 時才會被呼叫（避免在正式環境白建一份假資料）
 * @param env 預設 globalThis；測試時傳假的全域物件
 */
export function selectStorage(makeMock: () => StorageApi, env: unknown = globalThis): SelectedStorage {
  if (hasGoogleScriptRun(env)) {
    const google = (env as { google: { script: { run: never } } }).google;
    return { storage: new GasStorage({ getRunner: () => google.script.run }), kind: 'gas' };
  }
  return { storage: makeMock(), kind: 'mock' };
}
