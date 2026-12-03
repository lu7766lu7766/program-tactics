/**
 * 測試專用：讀取「完整」關卡（含 solution、teacherNotes）。
 * 只有 *.test.ts 可以匯入；正式程式碼一律走 level-source.ts 的 PublicLevel。
 */
import { resolveLevelVariant, variantIdsOf, type Level, type LevelIndex } from '@pt/contracts';

const raw = import.meta.glob<Level>('../../../../content/levels/js-*.json', { eager: true, import: 'default' });
const rawIndex = import.meta.glob<LevelIndex>('../../../../content/levels/index.json', { eager: true, import: 'default' });

export const rawLevels: Level[] = Object.values(raw);

/** content/levels/index.json 裡的所有關卡（不寫死關卡數量，測試用它比對） */
export const indexedLevels: LevelIndex['levels'] = Object.values(rawIndex)[0]?.levels ?? [];

export function rawLevel(id: string): Level {
  const lv = rawLevels.find((l) => l.id === id);
  if (!lv) throw new Error(`找不到關卡 ${id}`);
  return lv;
}

/** 這一關的標準解（測試用）：常數型關卡的 {{key}} 以老師示範版（v0）的 params 替換 */
export function solutionOf(level: { id: string }): string {
  return resolveLevelVariant(rawLevel(level.id), 'v0').solution;
}

/** 這一關 v0 的起始碼（已替換佔位符） */
export function starterOf(level: { id: string }): string {
  return resolveLevelVariant(rawLevel(level.id), 'v0').starterCode;
}

/**
 * 洩漏掃描用的來源：原始關卡，加上「標準解替換佔位符之後」每個版本不同於原始檔的版本，
 * 這樣常數型關卡的標準解即使被展開成具體數字也一樣抓得到。
 */
export const leakLevels: Level[] = rawLevels.flatMap((lv) => {
  const out: Level[] = [lv];
  for (const vid of variantIdsOf(lv)) {
    const resolved = resolveLevelVariant(lv, vid);
    if (resolved.solution !== lv.solution) out.push({ ...lv, solution: resolved.solution });
  }
  return out;
});
