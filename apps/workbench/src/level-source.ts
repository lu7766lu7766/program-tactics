/**
 * 關卡來源：content/levels/index.json 與各關 JSON（打包時一起 inline 進 JS）。
 *
 * 前端只拿 `PublicLevel`：`solution`（標準解）與 `teacherNotes`（老師講義）在兩個地方被剝除——
 *  1. 打包時：vite 外掛 `stripLevelSecrets`（build/strip-levels.ts）在 JSON 進入 bundle 之前就刪掉；
 *  2. 執行時：`toPublicLevel` 再保證一次（vitest 沒有套用外掛，仍然不會漏）。
 * 標準解只能由後端 `getSolution` 在老師開放後提供。
 *
 * 顯示規則：
 *  - 列出 JS 上、下學期的關卡（依 index.json，不寫死數量），排序為學期升序 → 單元升序；
 *  - 正式模式只列 published=true 的關卡；
 *  - 網址加 `?all=1`（或本機 `npm run dev`）時列出全部，方便試教前自己走一遍。
 */
import type { Level, LevelIndex, PublicLevel } from '@pt/contracts';

type IndexEntry = LevelIndex['levels'][number];

const rawIndex = import.meta.glob<LevelIndex>('../../../content/levels/index.json', { eager: true, import: 'default' });
const rawLevels = import.meta.glob<Level | PublicLevel>('../../../content/levels/js-*.json', { eager: true, import: 'default' });

/** 去掉標準解與老師講義。逐欄複製（而不是 delete），即使來源多了新的老師專用欄位也不會被帶出去。 */
export function toPublicLevel(lv: Level | PublicLevel): PublicLevel {
  const { solution: _solution, teacherNotes: _teacherNotes, ...rest } = lv as Level;
  return rest;
}

const levelByFile = new Map<string, PublicLevel>(
  Object.entries(rawLevels).map(([path, lv]) => [path.split('/').pop() as string, toPublicLevel(lv)]),
);

const indexJson: LevelIndex | undefined = Object.values(rawIndex)[0];

export interface LevelEntry {
  id: string;
  semester: 1 | 2;
  unit: number;
  title: string;
  published: boolean;
}

/** 純函式：由 index 篩出清單（測試用）。 */
export function selectEntries(index: LevelIndex | undefined, opts: { all: boolean }): LevelEntry[] {
  return (index?.levels ?? [])
    .filter((e: IndexEntry) => e.course === 'js' && (e.semester === 1 || e.semester === 2) && e.unit >= 1)
    .filter((e) => opts.all || e.published)
    .sort((a, b) => a.semester - b.semester || a.unit - b.unit)
    .map((e) => ({ id: e.id, semester: e.semester as 1 | 2, unit: e.unit, title: e.title, published: e.published }));
}

export function listLevelEntries(opts: { all: boolean }): LevelEntry[] {
  return selectEntries(indexJson, opts);
}

/**
 * 缺課學生查看的「上一關」：只在同學期內找前一單元（`js-s2-u01` 不會回到 `js-s1-u16`）。
 * entries 須已依學期→單元排序（selectEntries 的輸出）；找不到回 undefined。
 */
export function previousEntry(entries: readonly LevelEntry[], levelId: string): LevelEntry | undefined {
  const idx = entries.findIndex((e) => e.id === levelId);
  const prev = idx > 0 ? entries[idx - 1] : undefined;
  const cur = entries[idx];
  return prev && cur && prev.semester === cur.semester ? prev : undefined;
}

/** 依 index 的檔名取得關卡內容；找不到回 undefined。 */
export function getLevel(id: string): PublicLevel | undefined {
  const entry = indexJson?.levels.find((e) => e.id === id);
  return entry ? levelByFile.get(entry.file) : undefined;
}

/** 所有已打包的關卡（不受 published 篩選影響）：兵書的「全部已學」要看更早單元的 toolbox.new */
export function listAllPublicLevels(): PublicLevel[] {
  return [...levelByFile.values()];
}

/** 開發示範與測試用的固定關卡（U4：本機 Mock 的示範 AI、批次結算測試都以它的 canAttack 為準）；不代表關卡數量。 */
export const level: PublicLevel = getLevel('js-s1-u04') as PublicLevel;

/** 是否顯示全部關卡：`?all=1` 或本機開發模式。 */
export function showAllLevels(query: URLSearchParams, isDev: boolean): boolean {
  return query.get('all') === '1' || isDev;
}

/**
 * 決定要開哪一關：網址 ?level= 若在清單裡就用它，否則用清單第一關；清單是空的回 null。
 */
export function pickLevel(entries: LevelEntry[], wanted: string | null): PublicLevel | null {
  const entry = entries.find((e) => e.id === wanted) ?? entries[0];
  if (!entry) return null;
  return getLevel(entry.id) ?? null;
}

/** 老師批次結算可選的關卡（與學生選單同一份清單）。 */
export function listLevels(opts: { all: boolean }): PublicLevel[] {
  return listLevelEntries(opts)
    .map((e) => getLevel(e.id))
    .filter((l): l is PublicLevel => l !== undefined);
}
