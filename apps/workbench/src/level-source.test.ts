import type { LevelIndex } from '@pt/contracts';
import { describe, expect, it } from 'vitest';
import { getLevel, level, listAllPublicLevels, listLevelEntries, listLevels, pickLevel, previousEntry, selectEntries, showAllLevels } from './level-source';
import { indexedLevels } from './test-support/raw-levels';

const idx = (rows: Array<Partial<LevelIndex['levels'][number]> & { id: string; unit: number }>): LevelIndex =>
  ({
    schemaVersion: 1,
    levels: rows.map((r) => ({ course: 'js', semester: 1, title: r.id, file: `${r.id}.json`, published: false, ...r })),
  }) as unknown as LevelIndex;

describe('level-source：content/levels 的 index 與各關 JSON', () => {
  const jsLevels = indexedLevels.filter((e) => e.course === 'js' && (e.semester === 1 || e.semester === 2) && e.unit >= 1);

  it('?all=1 列出 index.json 裡 JS 上、下學期的所有關卡（不寫死數量），依學期→單元排序', () => {
    const all = listLevelEntries({ all: true });
    expect(all.length).toBeGreaterThan(0);
    expect(all.map((e) => e.id)).toEqual([...jsLevels].sort((a, b) => a.semester - b.semester || a.unit - b.unit).map((e) => e.id));
    const keys = all.map((e) => e.semester * 1000 + e.unit);
    expect(keys).toEqual([...keys].sort((a, b) => a - b));
  });

  it('每一關都能載入完整內容（id 與 index 一致）', () => {
    for (const e of listLevelEntries({ all: true })) {
      const lv = getLevel(e.id);
      expect(lv?.id).toBe(e.id);
      expect(lv?.task.tests.length).toBeGreaterThan(0);
    }
    expect(listLevels({ all: true })).toHaveLength(listLevelEntries({ all: true }).length);
    expect(listAllPublicLevels().length).toBeGreaterThanOrEqual(listLevelEntries({ all: true }).length);
  });

  it('正式模式只列 published=true', () => {
    const published = listLevelEntries({ all: false });
    expect(published.every((e) => e.published)).toBe(true);
    expect(published.length).toBe(listLevelEntries({ all: true }).filter((e) => e.published).length);
  });

  it('預設關卡 level 是 U4', () => {
    expect(level.id).toBe('js-s1-u04');
  });
});

describe('selectEntries：篩選規則', () => {
  const index = idx([
    { id: 'a1', unit: 1, published: true },
    { id: 'a2', unit: 2, published: false },
    { id: 'a5', unit: 5, published: true },
    { id: 'py1', unit: 1, course: 'python' as never, published: true },
    { id: 's2u1', unit: 1, semester: 2, published: true },
  ]);

  it('只留 JS 關卡（不再以單元編號截斷；python 不列），上學期在前、下學期在後，各學期內依單元排序', () => {
    const rows = selectEntries(index, { all: true });
    expect(rows.map((e) => e.id)).toEqual(['a1', 'a2', 'a5', 's2u1']);
    expect(rows.map((e) => e.semester)).toEqual([1, 1, 1, 2]);
  });

  it('原始順序打亂也排得對：semester 升序 → unit 升序；unit < 1 的不列', () => {
    const shuffled = idx([
      { id: 's2u2', unit: 2, semester: 2, published: true },
      { id: 's1u9', unit: 9, published: true },
      { id: 's2u1', unit: 1, semester: 2, published: true },
      { id: 's1u1', unit: 1, published: true },
      { id: 's2u0', unit: 0, semester: 2, published: true },
      { id: 's3u1', unit: 1, semester: 3 as never, published: true },
    ]);
    expect(selectEntries(shuffled, { all: true }).map((e) => e.id)).toEqual(['s1u1', 's1u9', 's2u1', 's2u2']);
  });

  it('正式模式再過濾 published', () => {
    expect(selectEntries(index, { all: false }).map((e) => e.id)).toEqual(['a1', 'a5', 's2u1']);
  });

  it('沒有 index 回空清單', () => {
    expect(selectEntries(undefined, { all: true })).toEqual([]);
  });
});

describe('previousEntry：缺課「上一關」只在同學期內找', () => {
  const entries = selectEntries(
    idx([
      { id: 's1u1', unit: 1, published: true },
      { id: 's1u2', unit: 2, published: true },
      { id: 's2u1', unit: 1, semester: 2, published: true },
      { id: 's2u2', unit: 2, semester: 2, published: true },
    ]),
    { all: true },
  );

  it('同學期內回前一單元', () => {
    expect(previousEntry(entries, 's1u2')?.id).toBe('s1u1');
    expect(previousEntry(entries, 's2u2')?.id).toBe('s2u1');
  });

  it('每學期第一單元沒有上一關：s2-u01 不會回到 s1 的最後一關', () => {
    expect(previousEntry(entries, 's1u1')).toBeUndefined();
    expect(previousEntry(entries, 's2u1')).toBeUndefined();
  });

  it('找不到的關卡、空清單回 undefined', () => {
    expect(previousEntry(entries, 'nope')).toBeUndefined();
    expect(previousEntry([], 's1u1')).toBeUndefined();
  });

  it('清單被「只顯示已公開」篩過時，仍只看清單內同學期的前一筆', () => {
    const published = selectEntries(
      idx([
        { id: 's1u16', unit: 16, published: true },
        { id: 's2u1', unit: 1, semester: 2, published: true },
      ]),
      { all: false },
    );
    expect(previousEntry(published, 's2u1')).toBeUndefined();
  });
});

describe('showAllLevels／pickLevel', () => {
  it('?all=1 或本機 dev 才顯示全部', () => {
    expect(showAllLevels(new URLSearchParams('all=1'), false)).toBe(true);
    expect(showAllLevels(new URLSearchParams(''), true)).toBe(true);
    expect(showAllLevels(new URLSearchParams('all=0'), false)).toBe(false);
    expect(showAllLevels(new URLSearchParams(''), false)).toBe(false);
  });

  it('指定的關卡在清單裡就用它；不在清單裡用第一關；清單空回 null', () => {
    const entries = listLevelEntries({ all: true });
    const second = entries[1]?.id as string;
    expect(pickLevel(entries, second)?.id).toBe(second);
    expect(pickLevel(entries, 'nope')?.id).toBe(entries[0]?.id);
    expect(pickLevel(entries, null)?.id).toBe(entries[0]?.id);
    expect(pickLevel([], second)).toBeNull();
  });
});
