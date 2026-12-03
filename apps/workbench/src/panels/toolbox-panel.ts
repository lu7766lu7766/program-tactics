/**
 * 兵書面板：本關要用到的工具（新教的標「新」、複習的）展開，以前學過的全部摺疊在下面。
 * 只能看，不提供一鍵複製（example 是示範寫法，不是答案）。
 */
import type { ToolboxEntry } from '@pt/contracts';
import type { ToolboxView } from '../toolbox/toolbox-data';
import { h, setChildren } from '../ui/dom';

const KIND_LABEL: Record<ToolboxEntry['kind'], string> = {
  function: '函式',
  property: '屬性',
  syntax: '語法',
  operator: '運算子',
  value: '資料',
};

function entryCard(e: ToolboxEntry, opts: { isNew: boolean }): HTMLElement {
  return h(
    'section',
    { class: `toolbox-entry${opts.isNew ? ' is-new' : ''}`, dataset: { entry: e.id } },
    h(
      'h4',
      { class: 'toolbox-name' },
      h('code', { class: 'toolbox-title', text: e.name }),
      opts.isNew ? h('span', { class: 'toolbox-badge', text: '新', attrs: { 'aria-label': '本關新教' } }) : null,
      h('span', { class: 'toolbox-kind', text: KIND_LABEL[e.kind] }),
    ),
    h('p', { class: 'toolbox-desc', text: e.desc }),
    // 範例只顯示，不做「一鍵複製」按鈕（學生要自己打，才會記得）
    h('pre', { class: 'toolbox-example', text: e.example }),
    e.result ? h('div', { class: 'toolbox-result', text: e.result }) : null,
  );
}

export function renderToolboxPanel(root: HTMLElement, view: ToolboxView): void {
  const tools = [...view.newEntries.map((e) => entryCard(e, { isNew: true })), ...view.reviewEntries.map((e) => entryCard(e, { isNew: false }))];
  const learnedIds = new Set([...view.newEntries, ...view.reviewEntries].map((e) => e.id));
  // 「其他已學工具」不重複列出本關已展開的條目（標題的數字就是摺疊區裡的條目數）
  const learned = view.learned.filter((e) => !learnedIds.has(e.id));

  setChildren(
    root,
    h('p', { class: 'muted toolbox-intro', text: '兵書：寫程式會用到的工具和寫法。看不懂的字，先來這裡查。（範例只是示範，要自己改成這一關需要的樣子。）' }),
    h('h3', { class: 'toolbox-heading', text: '本關工具' }),
    tools.length > 0 ? h('div', { class: 'toolbox-list' }, ...tools) : h('p', { class: 'muted', text: '這一關沒有列出新的工具。' }),
    learned.length > 0
      ? h(
          'details',
          { class: 'toolbox-learned' },
          h('summary', { text: `其他已學工具（${learned.length}）` }),
          h('div', { class: 'toolbox-list' }, ...learned.map((e) => entryCard(e, { isNew: false }))),
        )
      : null,
  );
}
