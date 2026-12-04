/**
 * 「幽靈對戰／提交 AI」面板（只在幽靈關卡的「② 對戰」分頁下方出現）。
 *  - describeGhostPanel：純函式，把目前狀態整理成「哪些按鈕可按、為什麼不能按」的中文說明（可單元測試）；
 *  - GhostPanel：DOM 外殼。同學幽靈的程式碼只存在記憶體（傳給引擎當 opponentCode），畫面上絕不顯示。
 */

import type { GhostEntry } from '@pt/contracts';
import { h, setChildren } from '../ui/dom';
import { allBasicPassed, canLoadGhosts, canSubmitAi, type PlayMode } from './ghost-gate';

export interface GhostPanelInput {
  mode: PlayMode;
  /** 班級是否已結束（封存） */
  archived: boolean;
  levelId: string;
  /** 最近一次執行測資的基本題結果；還沒跑過就是 0／0 */
  basicPassed: number;
  basicTotal: number;
  /** 目前每回合行動點（來自最近一次測資） */
  actionPoints: number;
  currentCodeHash: string;
  /** 最近一次執行測資時程式碼的雜湊；還沒跑過是 null */
  testedCodeHash: string | null;
  /** 已載入的同學幽靈數量；還沒載入是 null */
  ghostCount: number | null;
  /** 是否有對戰正在跑 */
  battling: boolean;
  loading: boolean;
}

export interface GhostPanelView {
  /** 擋住時顯示的中文說明；沒有被擋住是 null */
  notice: string | null;
  canLoad: boolean;
  canChallenge: boolean;
  canSubmit: boolean;
  /** 提交按鈕旁的說明（為什麼不能按／該注意什麼） */
  submitHint: string;
}

export const GHOST_FREE_NOTICE = '自由練習不會記錄，也沒有同學的幽靈。回首頁選一個班級進入，才能挑戰同學幽靈與提交 AI。';
export const GHOST_BASIC_NOTICE = '先在「① 測資」把這一關的基本題全部通過，才能載入同學幽靈、提交 AI。';
export const GHOST_ARCHIVED_NOTICE = '這個班級已經結束：還可以載入幽靈練習挑戰，但對戰成績不會送出，也不能再提交 AI。';

export function describeGhostPanel(input: GhostPanelInput): GhostPanelView {
  const canLoad = canLoadGhosts({ mode: input.mode, basicPassed: input.basicPassed, basicTotal: input.basicTotal });
  const canSubmit = canSubmitAi({
    mode: input.mode,
    archived: input.archived,
    levelId: input.levelId,
    basicPassed: input.basicPassed,
    basicTotal: input.basicTotal,
    currentCodeHash: input.currentCodeHash,
    testedCodeHash: input.testedCodeHash,
  });
  const basicOk = allBasicPassed(input.basicPassed, input.basicTotal);

  let notice: string | null = null;
  if (input.mode === 'free') notice = GHOST_FREE_NOTICE;
  else if (!basicOk) notice = GHOST_BASIC_NOTICE;
  else if (input.archived) notice = GHOST_ARCHIVED_NOTICE;

  let submitHint = '提交的是「目前這一份」程式；通過測資後才能提交，提交後老師批次結算會用你最新交出的那一份。';
  if (input.mode === 'free') submitHint = '自由練習不能提交 AI。';
  else if (input.archived) submitHint = '這個班級已結束，不能再提交 AI。';
  else if (!basicOk) submitHint = '基本題還沒全部通過，不能提交。';
  else if (input.testedCodeHash === null || input.currentCodeHash !== input.testedCodeHash) {
    submitHint = '你改過程式了：請再按一次「執行測資」，基本題全過之後才能提交這一份。';
  }

  return {
    notice,
    canLoad: canLoad && !input.loading,
    canChallenge: canLoad && input.ghostCount !== null && input.ghostCount > 0 && input.actionPoints > 0 && !input.battling,
    canSubmit,
    submitHint,
  };
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export interface GhostPanelOptions {
  /** 載入同學幽靈（呼叫端已排除自己）；失敗請丟例外 */
  loadGhosts: () => Promise<GhostEntry[]>;
  onChallenge: (ghost: GhostEntry) => void;
  onSubmitAi: () => void;
}

export class GhostPanel {
  readonly el = h('section', { class: 'ghost-panel', dataset: { role: 'ghost-panel' } });
  private readonly elNotice = h('div', { class: 'ghost-notice', attrs: { role: 'status' } });
  private readonly elList = h('ol', { class: 'ghost-list' });
  private readonly elListMsg = h('p', { class: 'muted ghost-msg' });
  private readonly elSubmitHint = h('p', { class: 'muted ghost-hint' });
  private readonly elSubmitMsg = h('p', { class: 'ghost-msg', attrs: { role: 'status' } });
  private readonly btnLoad = h('button', { class: 'btn', type: 'button', text: '載入同學幽靈', dataset: { action: 'load-ghosts' }, on: { click: () => void this.load() } });
  private readonly btnSubmit = h('button', { class: 'btn btn-primary', type: 'button', text: '提交我的 AI 參戰', dataset: { action: 'submit-ai' }, on: { click: () => this.opts.onSubmitAi() } });
  private ghosts: GhostEntry[] | null = null;
  private loading = false;
  private lastInput: Omit<GhostPanelInput, 'ghostCount' | 'loading'> | null = null;

  constructor(private readonly opts: GhostPanelOptions) {
    setChildren(
      this.el,
      h('div', { class: 'ghost-head' }, h('h3', { class: 'ghost-title', text: '幽靈對戰・提交 AI' }), h('span', { class: 'ghost-tag', text: '期末全班對戰' })),
      this.elNotice,
      h(
        'div',
        { class: 'ghost-block' },
        h('div', { class: 'ghost-head' }, h('h4', { class: 'ghost-sub', text: '挑戰同學幽靈' }), h('span', { class: 'ghost-tag', text: '鏡像戰場・挑戰者先手' })),
        h('p', { class: 'muted', text: '同學交出的 AI 會變成「幽靈」讓你挑戰。為了公平，固定在 1 對 1 鏡像戰場（雙方同樣的兵、點對稱站位）對戰，挑戰者先手，對手每回合的行動點和你一樣。幽靈的程式碼不會顯示。' }),
        h('div', { class: 'ghost-actions' }, this.btnLoad),
        this.elListMsg,
        this.elList,
      ),
      h(
        'div',
        { class: 'ghost-block' },
        h('h4', { class: 'ghost-sub', text: '提交我的 AI 參戰' }),
        this.elSubmitHint,
        h('div', { class: 'ghost-actions' }, this.btnSubmit),
        this.elSubmitMsg,
      ),
    );
  }

  /** 幽靈數量（供 describeGhostPanel 使用）；還沒載入是 null */
  get ghostCount(): number | null {
    return this.ghosts === null ? null : this.ghosts.length;
  }

  get isLoading(): boolean {
    return this.loading;
  }

  update(input: Omit<GhostPanelInput, 'ghostCount' | 'loading'>): void {
    this.lastInput = input;
    const v = describeGhostPanel({ ...input, ghostCount: this.ghostCount, loading: this.loading });
    this.elNotice.hidden = v.notice === null;
    this.elNotice.textContent = v.notice ?? '';
    this.btnLoad.disabled = !v.canLoad;
    this.btnSubmit.disabled = !v.canSubmit;
    this.elSubmitHint.textContent = v.submitHint;
    this.elList.querySelectorAll<HTMLButtonElement>('button[data-action="challenge"]').forEach((b) => {
      b.disabled = !v.canChallenge;
    });
    // 自由練習沒有班級：不留任何名單
    if (input.mode === 'free' && this.ghosts !== null) this.reset();
  }

  setSubmitResult(text: string): void {
    this.elSubmitMsg.textContent = text;
  }

  private reset(): void {
    this.ghosts = null;
    setChildren(this.elList);
    this.elListMsg.textContent = '';
  }

  private async load(): Promise<void> {
    if (this.loading) return;
    this.loading = true;
    this.btnLoad.disabled = true;
    this.elListMsg.textContent = '載入中…';
    try {
      this.ghosts = await this.opts.loadGhosts();
      this.renderList();
    } catch (e) {
      this.ghosts = null;
      setChildren(this.elList);
      this.elListMsg.textContent = `載入失敗：${e instanceof Error ? e.message : String(e)}。稍後再試一次。`;
    } finally {
      this.loading = false;
      // 名單數量與載入狀態變了：用最近一次的輸入重新算一次按鈕狀態
      if (this.lastInput) this.update(this.lastInput);
    }
  }

  private renderList(): void {
    const ghosts = this.ghosts ?? [];
    if (ghosts.length === 0) {
      setChildren(this.elList);
      this.elListMsg.textContent = '目前還沒有同學提交 AI。等同學交出來之後，再按一次「載入同學幽靈」。';
      return;
    }
    this.elListMsg.textContent = `找到 ${ghosts.length} 個幽靈。按「挑戰」就會立刻對戰（固定在 1 對 1 鏡像戰場，你先手）。`;
    setChildren(
      this.elList,
      ...ghosts.map((g) =>
        h(
          'li',
          { class: 'ghost-item', dataset: { alias: g.alias } },
          h('span', { class: 'ghost-alias', text: g.alias }),
          h('span', { class: 'ghost-time muted', text: formatTime(g.submittedAt) }),
          h('button', { class: 'btn btn-sm', type: 'button', text: '挑戰', dataset: { action: 'challenge' }, on: { click: () => this.opts.onChallenge(g) } }),
        ),
      ),
    );
  }
}
