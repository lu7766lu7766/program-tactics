/**
 * 缺課學生的「上一關標準解」：標準解不在前端，只能在老師開放後經 `getSolution` 取得。
 *  - 自由練習沒有班級，無法查詢（要加入班級）；
 *  - 老師還沒開放 → 顯示「老師尚未開放這關的標準解」；
 *  - 已開放 → 顯示程式碼，可以複製或載入編輯器。
 */

import type { SolutionResult } from '@pt/contracts';
import { describeError } from '../storage/rpc-error';
import { copyText } from '../ui/clipboard';
import { h, setChildren } from '../ui/dom';

export const NOT_RELEASED_TEXT = '老師尚未開放這關的標準解';

export interface SolutionCardDeps {
  /** 上一關；第一關沒有 → 整張卡片不顯示 */
  previous: { id: string; unit: number; title: string } | null;
  /** 班級模式的 classId；自由練習為 null */
  classId: string | null;
  fetchSolution: (classId: string, levelId: string) => Promise<SolutionResult>;
  onLoad: (code: string) => void;
}

/** 純函式：把 getSolution 的結果變成要顯示的狀態（測試用） */
export type SolutionView = { kind: 'code'; code: string } | { kind: 'not-released'; text: string } | { kind: 'error'; text: string };

export async function loadSolutionView(
  fetchSolution: SolutionCardDeps['fetchSolution'],
  classId: string,
  levelId: string,
): Promise<SolutionView> {
  try {
    const res = await fetchSolution(classId, levelId);
    return res.released ? { kind: 'code', code: res.code } : { kind: 'not-released', text: NOT_RELEASED_TEXT };
  } catch (e) {
    return { kind: 'error', text: `無法取得標準解：${describeError(e)}` };
  }
}

export class SolutionCard {
  readonly el = h('section', { class: 'hint-card solution-card' });
  private busy = false;
  private view: SolutionView | null = null;
  private copied = false;

  constructor(private readonly deps: SolutionCardDeps) {
    this.render();
  }

  private async fetch(): Promise<void> {
    const { previous, classId } = this.deps;
    if (!previous || !classId || this.busy) return;
    this.busy = true;
    this.render();
    this.view = await loadSolutionView(this.deps.fetchSolution, classId, previous.id);
    this.busy = false;
    this.copied = false;
    this.render();
  }

  private render(): void {
    const { previous, classId } = this.deps;
    this.el.hidden = previous === null;
    if (!previous) {
      setChildren(this.el);
      return;
    }
    const title = h('h4', { text: `缺課了嗎？第 ${previous.unit} 關・${previous.title}的標準解` });
    if (!classId) {
      setChildren(this.el, title, h('p', { class: 'muted', text: '自由練習看不到標準解。加入班級後，老師開放了就可以在這裡查看。' }));
      return;
    }
    const v = this.view;
    setChildren(
      this.el,
      title,
      h('p', { class: 'muted', text: '標準解由老師決定要不要開放。先自己試試看，卡住了再來看。' }),
      h('button', { class: 'btn', type: 'button', text: this.busy ? '查詢中…' : v ? '重新查詢' : '查看上一關標準解', disabled: this.busy, dataset: { action: 'get-solution' }, on: { click: () => void this.fetch() } }),
      v?.kind === 'not-released' ? h('p', { class: 'warn', dataset: { solution: 'not-released' }, text: v.text }) : null,
      v?.kind === 'error' ? h('p', { class: 'warn', text: v.text }) : null,
      v?.kind === 'code'
        ? h(
            'div',
            { class: 'solution-body' },
            h('pre', { class: 'hint-code', dataset: { solution: 'code' }, text: v.code }),
            h(
              'div',
              { class: 'action-row' },
              h('button', {
                class: 'btn btn-sm',
                type: 'button',
                text: this.copied ? '已複製' : '複製',
                on: {
                  click: () => {
                    void copyText(v.code).then((ok) => {
                      this.copied = ok;
                      this.render();
                    });
                  },
                },
              }),
              h('button', { class: 'btn btn-sm btn-warn', type: 'button', text: '載入到編輯器', on: { click: () => this.deps.onLoad(v.code) } }),
            ),
          )
        : null,
    );
  }
}
