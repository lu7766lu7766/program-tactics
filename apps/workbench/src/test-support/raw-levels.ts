/**
 * 測試專用：讀取「完整」關卡（含 solution、teacherNotes）。
 * 只有 *.test.ts 可以匯入；正式程式碼一律走 level-source.ts 的 PublicLevel。
 */
import type { Level } from '@pt/contracts';

const raw = import.meta.glob<Level>('../../../../content/levels/js-*.json', { eager: true, import: 'default' });

export const rawLevels: Level[] = Object.values(raw);

export function rawLevel(id: string): Level {
  const lv = rawLevels.find((l) => l.id === id);
  if (!lv) throw new Error(`找不到關卡 ${id}`);
  return lv;
}

/** 這一關的標準解（測試用） */
export function solutionOf(level: { id: string }): string {
  return rawLevel(level.id).solution;
}
