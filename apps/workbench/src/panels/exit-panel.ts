/** 出場單面板：在重播裡點行號 → 選錯因 → 寫一句說明 → 送出。 */

import type { ExitTicketReason } from '@pt/contracts';
import { REASON_OPTIONS, NOTE_MAX_LENGTH, validateTicketDraft } from '../exit-ticket/verify';
import { h, setChildren } from '../ui/dom';

export type ExitMode = 'battle' | 'sample';

export interface ExitSelection {
  line: number;
  stepSeq: number;
  lineText: string;
  /** 這行在這場對戰有被執行到嗎（只用來給學生提示；正式檢核在 lineVerified） */
  executed: boolean;
}

export interface ExitPanelHooks {
  onGoReplay(): void;
  onSubmit(draft: { line: number; stepSeq: number; reason: ExitTicketReason; note: string }): void;
}

export class ExitPanel {
  readonly el = h('div', { class: 'exit-panel' });
  private mode: ExitMode = 'sample';
  private ready = false;
  private selection: ExitSelection | null = null;
  private reason: ExitTicketReason | null = null;
  private note = '';
  private message: { kind: 'error' | 'ok'; text: string } | null = null;
  private submitted = false;
  private busy = false;

  constructor(private readonly hooks: ExitPanelHooks) {
    this.render();
  }

  /** mode：battle＝回顧自己的對戰；sample＝診斷範例。ready＝可點選的重播已經載入 */
  setMode(mode: ExitMode, ready: boolean): void {
    if (mode !== this.mode || ready !== this.ready) {
      this.mode = mode;
      this.ready = ready;
      this.selection = null;
      this.submitted = false;
      this.message = null;
      this.render();
    }
  }

  setSelection(sel: ExitSelection | null): void {
    this.selection = sel;
    this.submitted = false;
    this.message = null;
    this.render();
  }

  setSubmitResult(text: string): void {
    this.submitted = true;
    this.busy = false;
    this.message = { kind: 'ok', text };
    this.render();
  }

  /** 送出前就被擋下（例如程式太長）：解除忙碌並顯示原因 */
  fail(text: string): void {
    this.busy = false;
    this.message = { kind: 'error', text };
    this.render();
  }

  private render(): void {
    const sel = this.selection;
    const intro =
      this.mode === 'battle'
        ? '回頭看你這場對戰的重播：哪一行是讓結果不如預期（或最關鍵）的那一行？'
        : '你這一關還沒有過，所以改成當「除錯偵探」：下面這段範例程式有一個 bug，用重播找出它在哪一行。';

    const step1 = h(
      'section',
      { class: 'card' },
      h('h4', { text: '① 在重播裡點一下行號' }),
      h('p', { class: 'muted', text: intro }),
      h('button', { class: 'btn', type: 'button', text: this.ready ? '前往重播選行號' : this.mode === 'sample' ? '載入範例並前往重播' : '前往重播', on: { click: () => this.hooks.onGoReplay() } }),
      sel
        ? h(
            'div',
            { class: 'picked-line' },
            h('strong', { text: `第 ${sel.line} 行` }),
            h('code', { text: sel.lineText.trim() || '（空白行）' }),
            h('span', { class: 'muted', text: `重播步驟 #${sel.stepSeq}` }),
            sel.executed ? null : h('div', { class: 'warn', text: '這一行在這場重播裡沒有被執行到，確定要選它嗎？' }),
          )
        : h('p', { class: 'muted', text: '還沒選行號。' }),
    );

    const radios = REASON_OPTIONS.map((o) =>
      h(
        'label',
        { class: `reason ${this.reason === o.value ? 'selected' : ''}` },
        h('input', {
          type: 'radio',
          name: 'reason',
          value: o.value,
          checked: this.reason === o.value,
          on: {
            change: () => {
              this.reason = o.value;
              this.submitted = false;
              this.message = null;
              this.render();
            },
          },
        }),
        o.label,
      ),
    );
    const step2 = h('section', { class: 'card' }, h('h4', { text: '② 這一行的錯誤原因是？' }), h('div', { class: 'reason-grid' }, ...radios));

    const counter = h('span', { class: 'muted', text: `${this.note.length} / ${NOTE_MAX_LENGTH}` });
    const ta = h('textarea', {
      class: 'note',
      rows: 3,
      maxLength: NOTE_MAX_LENGTH,
      placeholder: '例如：距離剛好等於射程時應該要能攻擊，所以要用 <=',
      value: this.note,
      on: {
        input: (e) => {
          this.note = (e.target as HTMLTextAreaElement).value;
          counter.textContent = `${this.note.length} / ${NOTE_MAX_LENGTH}`;
          this.submitted = false;
          this.message = null;
          submit.disabled = this.busy;
        },
      },
    });
    const step3 = h('section', { class: 'card' }, h('h4', { text: '③ 用一句話說明' }), ta, counter);

    const submit = h('button', {
      class: 'btn btn-primary',
      type: 'button',
      text: this.submitted ? '已送出' : '送出出場單',
      disabled: this.busy || this.submitted,
      on: {
        click: () => {
          const err = validateTicketDraft({ line: sel?.line ?? null, stepSeq: sel?.stepSeq ?? null, reason: this.reason, note: this.note });
          if (err || !sel || !this.reason) {
            this.message = { kind: 'error', text: err ?? '請完成所有欄位。' };
            this.render();
            return;
          }
          this.busy = true;
          this.hooks.onSubmit({ line: sel.line, stepSeq: sel.stepSeq, reason: this.reason, note: this.note });
        },
      },
    });

    setChildren(
      this.el,
      h('h3', { text: this.mode === 'battle' ? '出場單：回顧我的對戰' : '出場單：診斷範例 bug' }),
      step1,
      step2,
      step3,
      h('div', { class: 'exit-actions' }, submit, this.message ? h('span', { class: this.message.kind === 'error' ? 'warn' : 'ok-text', text: this.message.text }) : null),
    );
  }
}
