/**
 * 兵書資料：content/toolbox.json（打包時一起 inline 進 JS，和關卡 JSON 一樣）。
 * 兵書禁止 {{key}} 佔位符、example 不是任何關卡的答案（content 測試把關），所以可以放心進前端。
 */
import type { Level, PublicLevel, Toolbox, ToolboxEntry } from '@pt/contracts';

const rawToolbox = import.meta.glob<Toolbox>('../../../../content/toolbox.json', { eager: true, import: 'default' });

export const toolbox: Toolbox = Object.values(rawToolbox)[0] ?? { schemaVersion: 1, entries: [] };

export interface ToolboxView {
  /** 本關新教的條目（依 toolbox.new 的順序） */
  newEntries: ToolboxEntry[];
  /** 本關會用、以前教過的條目 */
  reviewEntries: ToolboxEntry[];
  /** 全部已學：同課程、更早（學期較小，或同學期且 unit 較小）的所有關卡的 new 依學期→單元去重累加；下學期會累加上學期（不受 published 篩選影響） */
  learned: ToolboxEntry[];
}

type LevelLike = Pick<Level | PublicLevel, 'id' | 'course' | 'semester' | 'unit' | 'toolbox'>;

/** 純函式：由字典、本關與所有關卡組出兵書畫面要的資料。找不到的 id 直接略過（不讓一個壞 id 讓整頁掛掉）。 */
export function buildToolboxView(dict: Toolbox, level: LevelLike, allLevels: readonly LevelLike[]): ToolboxView {
  const byId = new Map(dict.entries.map((e) => [e.id, e]));
  const pick = (ids: readonly string[] | undefined): ToolboxEntry[] =>
    (ids ?? []).flatMap((id) => {
      const e = byId.get(id);
      return e ? [e] : [];
    });

  const seen = new Set<string>();
  const learned: ToolboxEntry[] = [];
  const earlier = allLevels
    .filter((l) => l.course === level.course && (l.semester < level.semester || (l.semester === level.semester && l.unit < level.unit)))
    .sort((a, b) => a.semester - b.semester || a.unit - b.unit);
  for (const l of earlier) {
    for (const e of pick(l.toolbox?.new)) {
      if (seen.has(e.id)) continue;
      seen.add(e.id);
      learned.push(e);
    }
  }
  return { newEntries: pick(level.toolbox?.new), reviewEntries: pick(level.toolbox?.review), learned };
}
