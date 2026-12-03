/**
 * 老師頁「查看標準解」的取得邏輯（與畫面分開，方便測試）。
 * 只有成功拿到標準解才可以寫進快取；失敗（沒網路、BUSY…）的訊息只顯示、不快取，
 * 這樣收起再展開或按「重試」才會重新向後端要。
 */

import type { SolutionResult, StorageApi } from '@pt/contracts';
import { describeError } from '../storage/rpc-error';

export type SolutionLoad = { ok: true; code: string } | { ok: false; message: string };

export async function loadSolution(
  storage: Pick<StorageApi, 'getSolution'>,
  classId: string,
  levelId: string,
): Promise<SolutionLoad> {
  let res: SolutionResult;
  try {
    res = await storage.getSolution(classId, levelId);
  } catch (e) {
    return { ok: false, message: `無法取得標準解：${describeError(e)}` };
  }
  if (!res.released) return { ok: false, message: '後端沒有回傳標準解，請稍後再試。' };
  return { ok: true, code: res.code };
}
