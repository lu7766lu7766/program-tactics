/**
 * 選題目變體（設計見 docs/design-variants-toolbox.md 第 3.2 節）。
 *
 *  - 學生：index = parseInt(sha256Hex(levelId + ':' + accountHash(email)).slice(0, 8), 16) % variants.length → variants[index]
 *    同一個帳號在同一關永遠拿到同一版（不做重新抽版本）；
 *  - 老師（role === 'teacher'）：預設 v0（示範版）；可用工作台的下拉選單或 `?variant=v3` 切換；學生一律忽略 `?variant=`。
 *  規則一律看 role，正式、自由練習、本機 Mock 都一樣。
 */
import { BASE_VARIANT_ID, variantIdsOf, type PublicLevel } from '@pt/contracts';
import { accountHash } from '../util/account-kv';
import { sha256Hex } from '../util/sha256';

/** 學生的變體 index（0-based，對應 task.variants）；沒有變體時回 -1 */
export function studentVariantIndex(levelId: string, email: string, count: number): number {
  if (count <= 0) return -1;
  const n = Number.parseInt(sha256Hex(`${levelId}:${accountHash(email)}`).slice(0, 8), 16);
  return n % count;
}

export interface ChooseVariantInput {
  level: Pick<PublicLevel, 'id' | 'task'>;
  email: string;
  role: 'student' | 'teacher';
  /** 網址 ?variant=（只有老師有效） */
  requested?: string | null;
}

/** 這個帳號在這一關要用的變體 id */
export function chooseVariantId({ level, email, role, requested }: ChooseVariantInput): string {
  const ids = variantIdsOf(level);
  if (role === 'teacher') return requested && ids.includes(requested) ? requested : BASE_VARIANT_ID;
  const variants = level.task.variants ?? [];
  const i = studentVariantIndex(level.id, email, variants.length);
  return i < 0 ? BASE_VARIANT_ID : (variants[i] as { id: string }).id;
}

/** 給 UI 顯示的標籤：v0 是老師示範版 */
export function variantLabel(variantId: string): string {
  return variantId === BASE_VARIANT_ID ? '示範版 v0' : variantId;
}
