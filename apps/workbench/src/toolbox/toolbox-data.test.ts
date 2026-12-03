import type { Toolbox } from '@pt/contracts';
import { describe, expect, it } from 'vitest';
import { listAllPublicLevels } from '../level-source';
import { buildToolboxView, toolbox } from './toolbox-data';

const entry = (id: string) => ({ id, name: id, kind: 'syntax' as const, desc: id, example: id, covers: [] });
const dict: Toolbox = { schemaVersion: 1, entries: ['a', 'b', 'c', 'd', 'e'].map(entry) };
const lv = (unit: number, n: string[], r: string[], extra: object = {}) => ({ id: `u${unit}`, course: 'js' as const, semester: 1 as const, unit, toolbox: { new: n, review: r }, ...extra });

describe('buildToolboxView', () => {
  const all = [lv(1, ['a', 'b'], []), lv(2, ['c'], ['a']), lv(3, ['d'], ['b', 'c']), lv(4, ['e'], [])];

  it('本關工具：new 與 review 依 toolbox 的順序', () => {
    const v = buildToolboxView(dict, all[2]!, all);
    expect(v.newEntries.map((e) => e.id)).toEqual(['d']);
    expect(v.reviewEntries.map((e) => e.id)).toEqual(['b', 'c']);
  });

  it('全部已學：同課程同學期、unit 小於本關的 new 去重累加（不含本關與之後）', () => {
    expect(buildToolboxView(dict, all[0]!, all).learned).toEqual([]);
    expect(buildToolboxView(dict, all[2]!, all).learned.map((e) => e.id)).toEqual(['a', 'b', 'c']);
    expect(buildToolboxView(dict, all[3]!, all).learned.map((e) => e.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('重複的 new 只算一次；其他課程或學期不算；與 published 無關（只看傳進來的關卡）', () => {
    const levels = [lv(1, ['a'], []), lv(2, ['a', 'b'], []), { ...lv(3, ['c'], []), course: 'gas' as const }, { ...lv(3, ['d'], []), semester: 2 as const }, lv(5, [], [])];
    expect(buildToolboxView(dict, levels[4]!, levels).learned.map((e) => e.id)).toEqual(['a', 'b']);
  });

  it('字典裡沒有的 id 略過，不讓整頁壞掉', () => {
    const v = buildToolboxView(dict, lv(2, ['a', 'zzz'], ['nope']), all);
    expect(v.newEntries.map((e) => e.id)).toEqual(['a']);
    expect(v.reviewEntries).toEqual([]);
  });

  it('關卡沒有 toolbox 欄位（舊資料）也不會丟錯', () => {
    const v = buildToolboxView(dict, { id: 'x', course: 'js', semester: 1, unit: 9 } as never, all);
    expect(v.newEntries).toEqual([]);
    expect(v.learned.map((e) => e.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });
});

describe('打包進前端的兵書資料（content/toolbox.json）', () => {
  it('載得到字典，每一關引用的條目 id 都找得到（沒有被默默略過）', () => {
    expect(toolbox.entries.length).toBeGreaterThan(60);
    const levels = listAllPublicLevels();
    expect(levels.length).toBeGreaterThan(0);
    for (const level of levels) {
      const v = buildToolboxView(toolbox, level, levels);
      expect(v.newEntries.length, level.id).toBe(level.toolbox.new.length);
      expect(v.reviewEntries.length, level.id).toBe(level.toolbox.review.length);
    }
  });

  it('越後面的關卡「全部已學」越多（累加）', () => {
    const levels = [...listAllPublicLevels()].sort((a, b) => a.unit - b.unit);
    let prev = -1;
    for (const level of levels) {
      const n = buildToolboxView(toolbox, level, levels).learned.length;
      expect(n).toBeGreaterThanOrEqual(prev);
      prev = n;
    }
  });
});
