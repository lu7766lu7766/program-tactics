/** 加入班級：輸入檢查與各種結果的中文提示（純函式）。 */

import { JOIN_CODE_ALPHABET, JOIN_CODE_LENGTH, type ClassInfo, type JoinClassResult } from '@pt/contracts';
import { describeError, isRpcError, waitMinutes } from '../storage/rpc-error';

export interface Notice {
  kind: 'ok' | 'info' | 'error';
  text: string;
}

/** 去掉空白與連字號、轉大寫（代碼不分大小寫，貼上時常帶空白） */
export function normalizeJoinCode(input: string): string {
  return input.replace(/[\s\-_]/g, '').toUpperCase();
}

/** 格式不對回傳說明，OK 回傳 null */
export function joinCodeProblem(code: string): string | null {
  if (code === '') return '請輸入老師給的加入代碼。';
  if (code.length !== JOIN_CODE_LENGTH) return `加入代碼是 ${JOIN_CODE_LENGTH} 個字元（英文與數字），你輸入了 ${code.length} 個。`;
  const bad = [...code].find((c) => !JOIN_CODE_ALPHABET.includes(c));
  if (bad !== undefined) return `加入代碼裡沒有「${bad}」這個字元（代碼不含 0、O、1、I、L），請再確認一次。`;
  return null;
}

/** joinClass 成功或業務失敗的提示 */
export function joinResultNotice(result: JoinClassResult): Notice {
  if (result.ok) return { kind: 'ok', text: `已加入「${result.class.name}」，你在這個班的匿名代號是「${result.class.alias}」。` };
  switch (result.reason) {
    case 'NOT_FOUND':
      return { kind: 'error', text: '找不到這個加入代碼，請確認有沒有打錯（不分大小寫），或請老師重新給你。' };
    case 'ARCHIVED':
      return { kind: 'error', text: '這個班級已經結束，不能再加入。如果你要加入的是新學期的班，請向老師要新的代碼。' };
    case 'FULL':
      return { kind: 'error', text: '這個班級人數已滿，請告訴老師。' };
    case 'ALREADY_MEMBER':
      return { kind: 'info', text: '你已經在這個班級了，不用再加入一次。從上面的清單進入就可以。' };
  }
}

/** joinClass 丟出例外時的提示（RATE_LIMITED 要告訴學生等幾分鐘） */
export function joinErrorNotice(e: unknown): Notice {
  if (isRpcError(e) && e.code === 'RATE_LIMITED') {
    return { kind: 'error', text: `輸入錯誤次數太多，請等 ${waitMinutes(e.retryAfterMs)} 分鐘後再試。` };
  }
  return { kind: 'error', text: `加入失敗：${describeError(e)}` };
}

/** 班級清單排序：進行中的在前，已結束的在後，同組內依名稱 */
export function sortClasses(classes: readonly ClassInfo[]): ClassInfo[] {
  return [...classes].sort((a, b) => Number(a.archived) - Number(b.archived) || a.name.localeCompare(b.name, 'zh-Hant'));
}
