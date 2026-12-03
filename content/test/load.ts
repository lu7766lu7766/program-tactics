import { resolveLevelVariant, type Level, type LevelIndex, type Toolbox } from '@pt/contracts';
import indexJson from '../levels/index.json';
import toolboxJson from '../toolbox.json';

/** 載入 content/levels/ 下所有關卡（以檔名為 key，例如 "js-s1-u01.json"） */
const rawLevels = import.meta.glob<Level>('../levels/js-*.json', { eager: true, import: 'default' });
const rawSlides = import.meta.glob<string>('../slides/*.md', { eager: true, query: '?raw', import: 'default' });

export const levelIndex = indexJson as unknown as LevelIndex;

/** 原始關卡檔（保留 {{key}} 佔位符、task.variants） */
export const rawLevelFiles: Array<{ file: string; level: Level }> = Object.entries(rawLevels)
  .map(([p, level]) => ({ file: p.split('/').pop() as string, level }))
  .sort((a, b) => a.file.localeCompare(b.file));

/**
 * 預設測試用的關卡：v0（老師示範版）已替換佔位符，task.tests 是 v0 測資。
 * 想測其他變體或檢查原始檔，用 rawLevelFiles 加 resolveLevelVariant。
 */
export const levelFiles: Array<{ file: string; level: Level }> = rawLevelFiles.map(({ file, level }) => ({
  file,
  level: resolveLevelVariant(level, 'v0'),
}));

/** 兵書全域字典 */
export const toolbox = toolboxJson as unknown as Toolbox;

/** 講稿：檔名（不含副檔名）→ 內容 */
export const slides: Record<string, string> = Object.fromEntries(
  Object.entries(rawSlides).map(([p, text]) => [(p.split('/').pop() as string).replace(/\.md$/, ''), text]),
);

export const BLANK = '/*__*/';
