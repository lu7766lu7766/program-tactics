/**
 * 包住任何 StorageApi：呼叫遇到 AUTH_EXPIRED／AUTH_REQUIRED 時通知 `onAuthError`（讓畫面提示重新登入），
 * 然後照原樣把錯誤丟出去。RpcStorage 與 MockStorage 共用同一套行為。
 */

import type { StorageApi } from '@pt/contracts';
import { isAuthError } from './rpc-error';

const METHODS = [
  'whoami',
  'joinClass',
  'submit',
  'listGhosts',
  'leaderboard',
  'getSolution',
  'listReleasedSolutions',
  'signOut',
  'createClass',
  'setClassArchived',
  'resetJoinCode',
  'setSolutionReleased',
  'listClassAIs',
  'submitBatchResults',
  'exportGradesCsv',
] as const satisfies ReadonlyArray<keyof StorageApi>;

export function watchAuth(inner: StorageApi, onAuthError: (e: unknown) => void): StorageApi {
  const out = {} as Record<string, unknown>;
  for (const m of METHODS) {
    out[m] = async (...args: unknown[]) => {
      try {
        return await (inner[m] as (...a: unknown[]) => Promise<unknown>)(...args);
      } catch (e) {
        if (isAuthError(e)) onAuthError(e);
        throw e;
      }
    };
  }
  return out as unknown as StorageApi;
}
