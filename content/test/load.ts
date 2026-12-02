import type { Level, LevelIndex } from '@pt/contracts';
import indexJson from '../levels/index.json';

/** 載入 content/levels/ 下所有關卡（以檔名為 key，例如 "js-s1-u01.json"） */
const rawLevels = import.meta.glob<Level>('../levels/js-*.json', { eager: true, import: 'default' });
const rawSlides = import.meta.glob<string>('../slides/*.md', { eager: true, query: '?raw', import: 'default' });

export const levelIndex = indexJson as unknown as LevelIndex;

export const levelFiles: Array<{ file: string; level: Level }> = Object.entries(rawLevels)
  .map(([p, level]) => ({ file: p.split('/').pop() as string, level }))
  .sort((a, b) => a.file.localeCompare(b.file));

/** 講稿：檔名（不含副檔名）→ 內容 */
export const slides: Record<string, string> = Object.fromEntries(
  Object.entries(rawSlides).map(([p, text]) => [(p.split('/').pop() as string).replace(/\.md$/, ''), text]),
);

export const BLANK = '/*__*/';
