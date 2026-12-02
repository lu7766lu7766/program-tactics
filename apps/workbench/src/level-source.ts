/**
 * 關卡來源。開發期直接用 contracts 附的範例關卡；
 * 正式內容（WP4 的 content/levels/*.json）接上後在這裡換成載入器。
 */
import example from '@pt/contracts/examples/js-s1-u04.json';
import type { Level } from '@pt/contracts';

export const level: Level = example as unknown as Level;

export function loadLevel(id: string | null): Level {
  if (id !== null && id !== level.id) {
    console.warn(`找不到關卡 ${id}，改用 ${level.id}`);
  }
  return level;
}
