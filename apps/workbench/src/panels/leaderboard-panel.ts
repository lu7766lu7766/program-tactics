/**
 * 排行榜面板：顯示 `leaderboard(classId)`。
 *  - 名次依伺服器回傳的順序（勝 → 和 → 負少 → alias），只顯示、不計分；
 *  - 稱號一律用文字顯示；
 *  - 學生端只呼叫自己班級（伺服器也會擋別班）。
 */

import type { LeaderboardRow } from '@pt/contracts';
import { h, setChildren } from '../ui/dom';

export interface LeaderboardRowView {
  /** 並列時同名次（勝／和／負都一樣） */
  rank: number;
  alias: string;
  wins: number;
  draws: number;
  losses: number;
  titles: string[];
  mine: boolean;
}

function nonNegInt(n: unknown): number {
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/** 純函式：把伺服器資料整理成顯示用資料（容錯：欄位缺漏不會讓畫面壞掉） */
export function toLeaderboardView(rows: readonly LeaderboardRow[], myAlias: string): LeaderboardRowView[] {
  const views: LeaderboardRowView[] = [];
  let prev: LeaderboardRowView | undefined;
  rows.forEach((r, i) => {
    const wins = nonNegInt(r.wins);
    const draws = nonNegInt(r.draws);
    const losses = nonNegInt(r.losses);
    const tie = prev !== undefined && prev.wins === wins && prev.draws === draws && prev.losses === losses;
    const view: LeaderboardRowView = {
      rank: tie && prev ? prev.rank : i + 1,
      alias: String(r.alias ?? ''),
      wins,
      draws,
      losses,
      titles: Array.isArray(r.titles) ? r.titles.filter((t): t is string => typeof t === 'string' && t !== '') : [],
      mine: myAlias !== '' && r.alias === myAlias,
    };
    views.push(view);
    prev = view;
  });
  return views;
}

export interface LeaderboardPanelOptions {
  /** 載入資料；失敗請丟例外 */
  load: () => Promise<LeaderboardRow[]>;
  myAlias: string;
  /** 沒有班級可查時顯示的說明（例如學生還沒登入） */
  unavailableMessage?: string | null;
  title?: string;
}

export class LeaderboardPanel {
  readonly el = h('div', { class: 'leaderboard' });
  private readonly body = h('div', { class: 'lb-body' });
  private readonly btnRefresh = h('button', { class: 'btn btn-sm', type: 'button', text: '重新整理', on: { click: () => void this.refresh() } });
  private loading = false;
  private myAlias: string;
  private load: () => Promise<LeaderboardRow[]>;
  private unavailable: string | null;

  constructor(opts: LeaderboardPanelOptions) {
    this.load = opts.load;
    this.myAlias = opts.myAlias;
    this.unavailable = opts.unavailableMessage ?? null;
    setChildren(
      this.el,
      h('div', { class: 'lb-head' }, h('strong', { text: opts.title ?? '班級排行榜' }), this.btnRefresh),
      h('p', { class: 'muted lb-note', text: '勝負只是紀錄，不計入成績。名字是匿名代號。' }),
      this.body,
    );
    this.renderEmpty('按「重新整理」載入排行榜。');
  }

  /** 換班級（老師頁）時重設資料來源 */
  setSource(load: () => Promise<LeaderboardRow[]>, unavailableMessage: string | null = null): void {
    this.load = load;
    this.unavailable = unavailableMessage;
  }

  setMyAlias(alias: string): void {
    this.myAlias = alias;
  }

  async refresh(): Promise<void> {
    if (this.loading) return;
    if (this.unavailable) {
      this.renderEmpty(this.unavailable);
      return;
    }
    this.loading = true;
    this.btnRefresh.disabled = true;
    this.renderEmpty('載入中…');
    try {
      const rows = await this.load();
      this.render(toLeaderboardView(rows, this.myAlias));
    } catch (e) {
      this.renderEmpty(`排行榜載入失敗：${e instanceof Error ? e.message : String(e)}。請稍後按「重新整理」再試。`, true);
    } finally {
      this.loading = false;
      this.btnRefresh.disabled = false;
    }
  }

  private renderEmpty(text: string, isError = false): void {
    setChildren(this.body, h('p', { class: isError ? 'lb-empty warn' : 'lb-empty muted', text }));
  }

  private render(views: LeaderboardRowView[]): void {
    if (views.length === 0) {
      this.renderEmpty('還沒有對戰紀錄。老師做完批次結算後，這裡就會出現排名。');
      return;
    }
    const head = h(
      'tr',
      {},
      ...['名次', '匿名代號', '勝', '和', '負', '稱號'].map((t) => h('th', { text: t })),
    );
    const rows = views.map((v) =>
      h(
        'tr',
        { class: v.mine ? 'lb-mine' : '' },
        h('td', { class: 'num', text: String(v.rank) }),
        h('td', { text: v.mine ? `${v.alias}（你）` : v.alias }),
        h('td', { class: 'num', text: String(v.wins) }),
        h('td', { class: 'num', text: String(v.draws) }),
        h('td', { class: 'num', text: String(v.losses) }),
        h('td', {}, ...(v.titles.length ? v.titles.map((t) => h('span', { class: 'lb-title', text: t })) : [h('span', { class: 'muted', text: '—' })])),
      ),
    );
    setChildren(this.body, h('div', { class: 'table-scroll' }, h('table', { class: 'lb-table' }, h('thead', {}, head), h('tbody', {}, ...rows))));
  }
}
