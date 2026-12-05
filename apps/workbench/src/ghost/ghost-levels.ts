/**
 * 幽靈對戰關卡清單（凍結規格 docs/levels-u08-u15-u16-spec.md 第 1、4 節）。
 * 不新增 Level 欄位，由前端以常數定義；這三關的 hard 戰場一律是 1v1 點對稱鏡像競技場
 * （由 ghost-levels.test.ts 讀取關卡檔自動驗證）；下學期的 js-s2-u04、js-s2-u08 也是幽靈關。
 */

export const GHOST_LEVEL_IDS = ['js-s1-u08', 'js-s1-u15', 'js-s1-u16', 'js-s2-u04', 'js-s2-u08'] as const;

export type GhostLevelId = (typeof GHOST_LEVEL_IDS)[number];

export function isGhostLevel(levelId: string): boolean {
  return (GHOST_LEVEL_IDS as readonly string[]).includes(levelId);
}

/**
 * 老師批次結算：切到某一關時的預設難度。幽靈關卡用 1 對 1 鏡像的 hard 戰場，其他關保留老師目前的選擇；
 * 老師仍可手動改。
 */
export function batchDifficultyOnLevelChange(levelId: string, current: 'normal' | 'hard'): 'normal' | 'hard' {
  return isGhostLevel(levelId) ? 'hard' : current;
}
