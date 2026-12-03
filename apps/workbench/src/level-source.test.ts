import type { LevelIndex } from '@pt/contracts';
import { describe, expect, it } from 'vitest';
import { getLevel, level, listAllPublicLevels, listLevelEntries, listLevels, pickLevel, selectEntries, showAllLevels } from './level-source';
import { indexedLevels } from './test-support/raw-levels';

const idx = (rows: Array<Partial<LevelIndex['levels'][number]> & { id: string; unit: number }>): LevelIndex =>
  ({
    schemaVersion: 1,
    levels: rows.map((r) => ({ course: 'js', semester: 1, title: r.id, file: `${r.id}.json`, published: false, ...r })),
  }) as unknown as LevelIndex;

describe('level-source：content/levels 的 index 與各關 JSON', () => {
  const jsS1 = indexedLevels.filter((e) => e.course === 'js' && e.semester === 1);

  it('?all=1 列出 index.json 裡 JS 上學期的所有關卡（不寫死數量），依單元排序', () => {
    const all = listLevelEntries({ all: true });
    expect(all.length).toBeGreaterThan(0);
    expect(all.map((e) => e.id)).toEqual([...jsS1].sort((a, b) => a.unit - b.unit).map((e) => e.id));
    expect(all.map((e) => e.unit)).toEqual([...all.map((e) => e.unit)].sort((a, b) => a - b));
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

  it('只留 JS 上學期（不再以單元編號截斷；python、下學期都不列）', () => {
    expect(selectEntries(index, { all: true }).map((e) => e.id)).toEqual(['a1', 'a2', 'a5']);
  });

  it('正式模式再過濾 published', () => {
    expect(selectEntries(index, { all: false }).map((e) => e.id)).toEqual(['a1', 'a5']);
  });

  it('沒有 index 回空清單', () => {
    expect(selectEntries(undefined, { all: true })).toEqual([]);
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
