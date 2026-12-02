import type { LeaderboardRow } from '@pt/contracts';
import { describe, expect, it } from 'vitest';
import { toLeaderboardView } from './leaderboard-panel';

const row = (alias: string, wins: number, losses: number, draws: number, titles: string[] = []): LeaderboardRow => ({ alias, wins, losses, draws, titles });

describe('toLeaderboardView', () => {
  it('保留伺服器順序；勝和負都相同才並列名次', () => {
    const v = toLeaderboardView([row('A', 5, 1, 0), row('B', 3, 2, 1), row('C', 3, 2, 1), row('D', 3, 3, 1)], '');
    expect(v.map((x) => [x.alias, x.rank])).toEqual([['A', 1], ['B', 2], ['C', 2], ['D', 4]]);
  });

  it('標出自己；稱號是純文字陣列', () => {
    const v = toLeaderboardView([row('A', 2, 0, 0, ['擂主', '連勝王']), row('B', 1, 0, 0)], 'B');
    expect(v.map((x) => x.mine)).toEqual([false, true]);
    expect(v[0]?.titles).toEqual(['擂主', '連勝王']);
  });

  it('沒登入（alias 空字串）時不會誤標任何人', () => {
    expect(toLeaderboardView([row('', 1, 0, 0)], '').every((x) => !x.mine)).toBe(true);
  });

  it('伺服器資料缺漏／格式怪也不會壞：數字補 0、titles 不是陣列就當沒有', () => {
    const bad = [{ alias: 'X', wins: -3, losses: Number.NaN, draws: undefined, titles: 'oops' }] as unknown as LeaderboardRow[];
    expect(toLeaderboardView(bad, '')).toEqual([{ rank: 1, alias: 'X', wins: 0, losses: 0, draws: 0, titles: [], mine: false }]);
  });

  it('空清單', () => {
    expect(toLeaderboardView([], 'A')).toEqual([]);
  });
});
