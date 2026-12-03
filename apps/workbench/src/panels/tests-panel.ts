/** 測資面板：每題測資的 label、通過／失敗、中文訊息，以及換到的 AP。 */

import type { PublicLevel, TestReport, VarValue } from '@pt/contracts';
import { translateError } from '../errors/translate';
import { renderVarValue } from '../replay/var-view';
import { h, setChildren } from '../ui/dom';

export interface TestsPanelState {
  /** 這位學生的題組（例如 "v3"）；顯示在面板角落，老師看得出現在是哪一版 */
  variantId?: string;
  report: TestReport | null;
  /** 跑這份報告時的程式碼（錯誤轉譯要用） */
  reportCode: string;
  running: boolean;
  /** 報告之後學生又改了程式 */
  stale: boolean;
}

export function renderTestsPanel(root: HTMLElement, level: PublicLevel, st: TestsPanelState): void {
  const fn = level.task.functionName;
  const intro = h(
    'div',
    { class: 'card' },
    h('h3', { text: `任務：完成函式 ${fn}` }),
    h('p', {
      class: 'muted',
      text: `按左邊的「執行測資」，電腦會用幾組資料檢查你的 ${fn}。答對越多，對戰時每回合能行動的次數（AP）就越多。`,
    }),
    h(
      'ul',
      { class: 'rule-list' },
      h('li', { text: '基本題：答對比例換 0～3 AP' }),
      h('li', { text: '挑戰題：全部答對再多 1 AP（最多 4 AP）' }),
      h('li', { text: '用了保底骨架：基本題全對只換 1 AP' }),
    ),
  );

  const variantTag = st.variantId ? h('div', { class: 'variant-tag', text: `題組 ${st.variantId}`, dataset: { role: 'variant-tag' } }) : null;

  if (!st.report) {
    // 還沒執行：先列出自己這個版本的題目（不顯示通過／失敗），一進關卡就知道會被考什麼
    const preview = h(
      'ul',
      { class: 'test-list', dataset: { role: 'tests-preview' } },
      ...level.task.tests.map((t) =>
        h(
          'li',
          { class: 'test-row pending', dataset: { testId: t.id } },
          h('span', { class: 'test-icon', text: '·', attrs: { role: 'img', 'aria-label': '尚未執行' } }),
          h('div', { class: 'test-main' }, h('div', { class: 'test-label' }, h('span', { class: `tier tier-${t.tier}`, text: t.tier === 'hard' ? '挑戰' : '基本' }), t.label)),
        ),
      ),
    );
    setChildren(root, variantTag, intro, h('h3', { class: 'toolbox-heading', text: '這一關的題目' }), preview, st.running ? h('p', { class: 'running', text: '測資執行中…' }) : null);
    return;
  }
  const r = st.report;
  const tierOf = new Map(level.task.tests.map((t) => [t.id, t]));

  // 所有題目是同一個錯誤（例如語法錯誤）：只顯示一則，不要洗版
  const errors = r.results.map((x) => x.error).filter((e): e is NonNullable<typeof e> => e !== undefined);
  const commonError =
    errors.length === r.results.length && errors.length > 0 && errors.every((e) => e.raw === errors[0]?.raw) ? errors[0] : undefined;

  const summary = h(
    'div',
    { class: `ap-summary ${r.actionPoints > 0 ? 'ap-ok' : 'ap-zero'}` },
    h('div', { class: 'ap-number', text: String(r.actionPoints) }),
    h(
      'div',
      { class: 'ap-detail' },
      h('strong', { text: `換到 ${r.actionPoints} 點行動點（AP）` }),
      h('div', {
        class: 'muted',
        text: `基本題 ${r.basicPassed}/${r.basicTotal}・挑戰題 ${r.hardPassed}/${r.hardTotal}${r.usedSkeleton ? '・使用保底骨架（最多 1 AP）' : ''}`,
      }),
      st.stale ? h('div', { class: 'warn', text: '你在這次測資之後又改過程式，記得重新執行。' }) : null,
    ),
  );

  const errBox = commonError
    ? h(
        'div',
        { class: 'error-box' },
        h('strong', { text: '程式無法執行' }),
        h('p', { text: translateError(commonError.raw, commonError.line, { mode: 'task', code: st.reportCode, column: commonError.column }).text }),
        h('div', { class: 'log-raw', text: commonError.raw }),
      )
    : null;

  const rows = r.results.map((x) => {
    const t = tierOf.get(x.id);
    let msg: string | HTMLElement;
    if (x.passed) msg = '通過';
    else if (x.error) msg = commonError ? '未執行' : translateError(x.error.raw, x.error.line, { mode: 'task', code: st.reportCode, column: x.error.column }).text;
    else if (t && x.actual !== undefined) {
      // 用結構化的值自己組句：undefined、NaN、函式等特殊值要和字串（有引號）看得出差別
      msg = h('span', {}, '期望 ', renderVarValue(t.expected as VarValue), '，得到 ', renderVarValue(x.actual));
    } else msg = x.message || '未通過';
    return h(
      'li',
      { class: `test-row ${x.passed ? 'pass' : 'fail'}` },
      // 朱批：通過是墨色的圈（○），沒過是朱砂的叉（✗）並附一句批註
      h('span', { class: 'test-icon', text: x.passed ? '○' : '✗', attrs: { role: 'img', 'aria-label': x.passed ? '通過' : '失敗' } }),
      h(
        'div',
        { class: 'test-main' },
        h(
          'div',
          { class: 'test-label' },
          h('span', { class: `tier tier-${t?.tier ?? 'basic'}`, text: t?.tier === 'hard' ? '挑戰' : '基本' }),
          t?.label ?? x.id,
        ),
        x.passed ? h('div', { class: 'test-msg' }, msg) : h('div', { class: 'test-msg zhupi' }, h('span', { class: 'zhupi-tag', text: '批', attrs: { 'aria-hidden': 'true' } }), msg),
      ),
    );
  });

  setChildren(root, variantTag, summary, errBox, h('ul', { class: 'test-list' }, ...rows), h('details', { class: 'card-sm' }, h('summary', { text: '任務說明' }), intro));
}
