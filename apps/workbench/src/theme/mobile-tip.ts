/**
 * 窄螢幕（< 640px）工作台頂端的提示：「手機可以瀏覽與看重播；寫程式建議用電腦或平板」。
 * 關閉狀態存在「依帳號分開」的本機儲存（見 util/account-kv.ts），所以換帳號會重新顯示。
 */

import type { KeyValueStore } from '../util/kv';

export const MOBILE_TIP_KEY = 'pt.mobileTip.dismissed.v1';
export const MOBILE_TIP_TEXT = '手機可以瀏覽與看重播；寫程式建議用電腦或平板';

export function isMobileTipDismissed(kv: KeyValueStore): boolean {
  return kv.get(MOBILE_TIP_KEY) === '1';
}

export function dismissMobileTip(kv: KeyValueStore): void {
  kv.set(MOBILE_TIP_KEY, '1');
}
