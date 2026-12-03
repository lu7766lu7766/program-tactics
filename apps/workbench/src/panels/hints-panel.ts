/** 提示面板：三層提示（依序解鎖）＋保底骨架（第 18 分鐘解鎖）。 */

import type { PublicLevel } from '@pt/contracts';
import {
  HINT_TIERS,
  formatClock,
  hintStatus,
  skeletonStatus,
  type HintStatus,
  type HintTier,
  type RevealedMap,
} from '../hints/hint-state';
import { h, setChildren } from '../ui/dom';

const TIER_TITLE: Record<HintTier, string> = {
  concept: '第一層：概念提示',
  pseudo: '第二層：虛擬碼',
  fillIn: '第三層：填空版',
};

export interface HintsPanelDeps {
  level: PublicLevel;
  getElapsedMs(): number;
  getRevealed(): RevealedMap;
  onReveal(tier: HintTier): void;
  onLoadSkeleton(): void;
  usedSkeleton(): boolean;
}

export class HintsPanel {
  readonly el = h('div', { class: 'hints-panel' });
  private lastSignature = '';

  constructor(private readonly deps: HintsPanelDeps) {
    this.refresh();
  }

  private statusText(s: HintStatus): string {
    switch (s.state) {
      case 'locked-order':
        return s.needs === 'concept' ? '先看完第一層才能解鎖' : '先看完第二層才能解鎖';
      case 'locked-time':
        return `第 18 分鐘解鎖（還要 ${formatClock(s.remainingMs)}）`;
      default:
        return '';
    }
  }

  /** 每秒呼叫；狀態沒變就只更新倒數文字，不重畫（避免打斷選取文字） */
  refresh(): void {
    const elapsed = this.deps.getElapsedMs();
    const revealed = this.deps.getRevealed();
    const sk = skeletonStatus(elapsed);
    const statuses = HINT_TIERS.map((t) => hintStatus(t, elapsed, revealed));
    const sig = JSON.stringify([statuses.map((s) => s.state + (s.state === 'locked-order' ? s.needs : '')), revealed, sk.unlocked, this.deps.usedSkeleton()]);
    if (sig === this.lastSignature) {
      this.el.querySelectorAll<HTMLElement>('[data-countdown]').forEach((n) => {
        const tier = n.dataset.countdown;
        if (tier === 'skeleton') n.textContent = `第 18 分鐘解鎖（還要 ${formatClock(sk.remainingMs)}）`;
        else {
          const s = statuses[HINT_TIERS.indexOf(tier as HintTier)];
          if (s) n.textContent = this.statusText(s);
        }
      });
      return;
    }
    this.lastSignature = sig;

    const cards = HINT_TIERS.map((tier, i) => {
      const s = statuses[i] as HintStatus;
      const text = this.deps.level.hints[tier];
      const body =
        s.state === 'revealed'
          ? h('pre', { class: tier === 'fillIn' ? 'hint-code' : 'hint-text', text })
          : s.state === 'available'
            ? h('button', { class: 'btn', type: 'button', text: '看提示', on: { click: () => this.deps.onReveal(tier) } })
            : h('div', { class: 'lock-note', dataset: { countdown: tier }, text: this.statusText(s) });
      return h(
        'section',
        { class: `hint-card ${s.state === 'revealed' ? 'open' : s.state.startsWith('locked') ? 'locked' : ''}` },
        h('h4', {}, s.state.startsWith('locked') ? '🔒 ' : '', TIER_TITLE[tier]),
        body,
      );
    });

    const skeleton = h(
      'section',
      { class: `hint-card skeleton-card ${sk.unlocked ? '' : 'locked'}` },
      h('h4', {}, sk.unlocked ? '' : '🔒 ', '保底骨架'),
      h('p', {
        class: 'muted',
        text: '卡住的時候可以載入一份只留一個空格的完整程式。把空格填對、基本題全過，可以換 1 AP。',
      }),
      sk.unlocked
        ? h('button', { class: 'btn btn-warn', type: 'button', text: this.deps.usedSkeleton() ? '重新載入保底骨架' : '載入保底骨架', on: { click: () => this.deps.onLoadSkeleton() } })
        : h('div', { class: 'lock-note', dataset: { countdown: 'skeleton' }, text: `第 18 分鐘解鎖（還要 ${formatClock(sk.remainingMs)}）` }),
    );

    setChildren(this.el, ...cards, skeleton);
  }
}
