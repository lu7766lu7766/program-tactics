/**
 * 關卡下拉選單的選項產生器（頂列關卡選單、老師批次結算選單共用）。
 *  - 清單只有單一學期：扁平 <option>（維持既有畫面與測試）；
 *  - 同時有上、下學期：以 <optgroup label="JS 上學期"> / <optgroup label="JS 下學期"> 分組。
 */
import { h } from './dom';

export const SEMESTER_LABEL: Record<1 | 2, string> = { 1: 'JS 上學期', 2: 'JS 下學期' };

interface MenuItem {
  id: string;
  semester: 1 | 2;
}

export function levelOptionNodes<T extends MenuItem>(items: readonly T[], textOf: (item: T) => string): HTMLElement[] {
  const option = (item: T): HTMLElement => h('option', { value: item.id, text: textOf(item) });
  const semesters = new Set(items.map((i) => i.semester));
  if (semesters.size < 2) return items.map(option);
  return ([1, 2] as const)
    .filter((sem) => semesters.has(sem))
    .map((sem) => h('optgroup', { attrs: { label: SEMESTER_LABEL[sem] } }, ...items.filter((i) => i.semester === sem).map(option)));
}
