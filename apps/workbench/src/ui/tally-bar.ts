/**
 * 虎符行動點槽（招牌元素）：頁首 4 個槽，3 個基本、1 個挑戰（金色）。
 * 每個槽一開始只有半枚虎符的「凹痕」；跑完測資拿到幾點，就有幾枚「另外半枚」依序滑入，和凹痕合起來「喀」一下合符。
 * 動畫約 300ms、每枚錯開；prefers-reduced-motion 時由 CSS 關掉動畫，直接顯示合好的樣子。
 *
 * 美術：預設是這裡用 SVG 畫的佔位版；`public/art/` 有 tally-left／tally-right（金色另有 tally-gold-*）時自動換成圖，缺圖不影響。
 */

import { ART_FILES, artSrcset, probeArt } from '../theme/art';
import { EMPTY_TALLY, TALLY_SLOTS, newlyFilled, tallyFromReport, tallyLabel, type TallyReportLike, type TallyState } from '../theme/tally';
import { h } from './dom';
import { svg } from './svg';

/** 合符動畫的長度與每枚之間的錯開（要和 styles/tally.css 的 --tally-ms、--tally-stagger 一致） */
export const TALLY_ANIM_MS = 300;
export const TALLY_STAGGER_MS = 160;

function leftHalf(): SVGSVGElement {
  return svg(
    'svg',
    { class: 'tally-svg', viewBox: '0 0 34 32', 'aria-hidden': 'true', focusable: 'false', preserveAspectRatio: 'none' },
    svg('path', { class: 'tally-body', d: 'M6 2H30L33 9L29 16L33 23L30 30H6Q2 30 2 26V6Q2 2 6 2Z' }),
    svg('path', { class: 'tally-mark', d: 'M9 8L19 13M9 15L21 20M9 22L18 26' }),
  );
}

function rightHalf(): SVGSVGElement {
  return svg(
    'svg',
    { class: 'tally-svg', viewBox: '29 0 31 32', 'aria-hidden': 'true', focusable: 'false', preserveAspectRatio: 'none' },
    svg('path', { class: 'tally-body', d: 'M30 2H54Q58 2 58 6V26Q58 30 54 30H30L33 23L29 16L33 9Z' }),
    svg('circle', { class: 'tally-mark', cx: 47, cy: 16, r: 5 }),
    svg('path', { class: 'tally-mark', d: 'M38 9L43 11M38 23L43 21' }),
  );
}

interface Slot {
  el: HTMLElement;
  left: HTMLElement;
  right: HTMLElement;
}

export class TallyBar {
  readonly el: HTMLElement;
  private readonly slots: Slot[] = [];
  private readonly count = h('span', { class: 'tally-count', attrs: { 'aria-hidden': 'true' }, text: 'AP —' });
  private state: TallyState = EMPTY_TALLY;
  private measured = false;
  private timers: Array<ReturnType<typeof setTimeout>> = [];

  constructor() {
    const slotsEl = h('div', { class: 'tally-slots' });
    for (let i = 0; i < TALLY_SLOTS; i += 1) {
      const gold = i === TALLY_SLOTS - 1;
      const left = h('span', { class: 'tally-half tally-left' }, leftHalf());
      const right = h('span', { class: 'tally-half tally-right' }, rightHalf());
      const el = h('span', { class: `tally-slot${gold ? ' is-gold' : ''}`, title: gold ? '挑戰虎符：挑戰題全部答對才會合符' : `基本虎符 ${i + 1}` }, left, right);
      slotsEl.appendChild(el);
      this.slots.push({ el, left, right });
      void this.loadArt(this.slots[i] as Slot, gold);
    }
    this.el = h('div', { class: 'tally', attrs: { role: 'img' } }, h('span', { class: 'tally-title', attrs: { 'aria-hidden': 'true' }, text: '虎符' }), slotsEl, this.count);
    this.render(true, []);
  }

  /** 圖存在就換成圖（凹痕、合符的樣子都由 CSS 控制），不存在就維持 SVG */
  private async loadArt(slot: Slot, gold: boolean): Promise<void> {
    const [l, r] = await Promise.all([
      probeArt(gold ? ART_FILES.tallyGoldLeft : ART_FILES.tallyLeft),
      probeArt(gold ? ART_FILES.tallyGoldRight : ART_FILES.tallyRight),
    ]);
    const img = (url: string): HTMLElement => h('img', { class: 'tally-img', attrs: { src: url, srcset: artSrcset(url), alt: '', draggable: 'false' } });
    if (l) slot.left.replaceChildren(img(l));
    if (r) slot.right.replaceChildren(img(r));
    if (l || r) slot.el.classList.add('has-art');
  }

  /** 傳入最新的測資報告（null＝還沒跑）。新合上的槽依序播合符動畫；變少或不變的直接更新 */
  set(report: TallyReportLike | null): void {
    const next = tallyFromReport(report);
    const fresh = newlyFilled(this.state, next);
    this.measured = report !== null;
    this.state = next;
    this.render(false, fresh);
  }

  get current(): TallyState {
    return this.state;
  }

  dispose(): void {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
  }

  private render(initial: boolean, fresh: number[]): void {
    this.el.setAttribute('aria-label', tallyLabel(this.state, this.measured));
    this.count.textContent = this.measured ? `AP ${this.state.count}` : 'AP —';
    this.slots.forEach((slot, i) => {
      const on = this.state.slots[i] === true;
      const order = fresh.indexOf(i);
      slot.el.classList.remove('is-clack');
      if (order >= 0 && !initial) {
        slot.el.style.setProperty('--tally-delay', `${order * TALLY_STAGGER_MS}ms`);
        slot.el.classList.remove('no-anim');
        slot.el.classList.add('is-on');
        // 滑入結束時「喀」一下
        this.timers.push(
          setTimeout(() => {
            slot.el.classList.add('is-clack');
          }, order * TALLY_STAGGER_MS + TALLY_ANIM_MS - 60),
        );
      } else {
        slot.el.style.removeProperty('--tally-delay');
        slot.el.classList.add('no-anim');
        slot.el.classList.toggle('is-on', on);
      }
    });
  }
}
