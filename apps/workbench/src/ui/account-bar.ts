/** 頁首右側：顯示名稱＋登出。顯示名稱用 Google 帳號的名字（不顯示 email）。 */

import { h } from './dom';

export interface AccountBarDeps {
  displayName: string;
  onSignOut: () => void;
}

export function accountBar(deps: AccountBarDeps): HTMLElement {
  return h(
    'span',
    { class: 'account-bar' },
    h('span', { class: 'chip chip-account', text: deps.displayName, title: '目前登入的帳號' }),
    h('button', { class: 'btn btn-sm', type: 'button', text: '登出', on: { click: () => deps.onSignOut() } }),
  );
}

/** 頁尾：隱私權政策連結（開新分頁，不會中斷目前的作業） */
export function privacyFooter(): HTMLElement {
  return h(
    'footer',
    { class: 'site-footer' },
    h('a', { href: '?view=privacy', target: '_blank', rel: 'noopener', text: '隱私權政策' }),
  );
}
