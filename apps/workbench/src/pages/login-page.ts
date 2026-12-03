/**
 * 登入面板：
 *  - 正式（RPC）模式：Google 的「Sign in with Google」按鈕；
 *  - 本機（Mock）模式：假帳號表單，不連任何外部服務，只用 example.test 網域的假 email。
 * 全頁登入與「登入過期」的蓋板共用同一個面板。
 */

import { disableGoogleAutoSelect, mountGoogleButton } from '../auth/gis';
import { mockIdToken } from '../storage/mock-storage';
import { describeError } from '../storage/rpc-error';
import { h, setChildren } from '../ui/dom';

export interface LoginPanelDeps {
  kind: 'rpc' | 'mock';
  googleClientId: string | null;
  /** 把憑證交給後端換 Session；失敗請丟例外 */
  signIn: (idToken: string) => Promise<void>;
  /** 蓋板模式：只接受這個帳號時的提示（顯示用，不阻擋） */
  expectedName?: string;
}

export const MOCK_ACCOUNTS = [
  { label: '學生甲', email: 'student-a@example.test', role: 'student' as const },
  { label: '學生乙', email: 'student-b@example.test', role: 'student' as const },
  { label: '老師', email: 'teacher@example.test', role: 'teacher' as const },
];

export function buildLoginPanel(deps: LoginPanelDeps): HTMLElement {
  const msg = h('div', { class: 'login-msg', attrs: { role: 'status' } });
  const setMsg = (kind: 'info' | 'error', text: string): void => {
    msg.className = `login-msg msg-${kind}`;
    msg.textContent = text;
  };
  const submit = async (idToken: string): Promise<void> => {
    setMsg('info', '登入中…');
    try {
      await deps.signIn(idToken);
    } catch (e) {
      setMsg('error', `登入失敗：${describeError(e)}`);
    }
  };

  const panel = h('div', { class: 'login-panel' });
  if (deps.kind === 'mock') {
    const email = h('input', { class: 'input', type: 'text', value: MOCK_ACCOUNTS[0]?.email ?? '', placeholder: 'name@example.test', attrs: { 'aria-label': '假帳號 email', autocomplete: 'off' } });
    const name = h('input', { class: 'input', type: 'text', value: MOCK_ACCOUNTS[0]?.label ?? '', placeholder: '顯示名稱', attrs: { 'aria-label': '顯示名稱', autocomplete: 'off' } });
    const role = h('select', { class: 'select', attrs: { 'aria-label': '身分' } }, h('option', { value: 'student', text: '學生' }), h('option', { value: 'teacher', text: '老師' }));
    const quick = MOCK_ACCOUNTS.map((a) =>
      h('button', {
        class: 'btn btn-sm',
        type: 'button',
        text: a.label,
        dataset: { mockAccount: a.email },
        on: {
          click: () => {
            email.value = a.email;
            name.value = a.label;
            role.value = a.role;
          },
        },
      }),
    );
    setChildren(
      panel,
      h('p', { class: 'warn', text: '本機開發模式：沒有設定 VITE_GAS_API_URL，使用假帳號登入，資料只存在這個分頁。' }),
      h('div', { class: 'action-row' }, h('span', { class: 'muted', text: '快速選擇：' }), ...quick),
      h('div', { class: 'field-row' }, h('label', { class: 'field' }, h('span', { class: 'field-label', text: '假 email' }), email), h('label', { class: 'field' }, h('span', { class: 'field-label', text: '顯示名稱' }), name), h('label', { class: 'field' }, h('span', { class: 'field-label', text: '身分' }), role)),
      h('div', { class: 'action-row' }, h('button', { class: 'btn btn-primary', type: 'button', text: '假登入', dataset: { action: 'mock-sign-in' }, on: { click: () => void submit(mockIdToken(email.value, name.value, role.value === 'teacher' ? 'teacher' : 'student')) } })),
    );
  } else {
    const host = h('div', { class: 'gis-button', attrs: { 'aria-label': 'Google 登入' } });
    const note = h('p', { class: 'muted', text: '載入 Google 登入按鈕中…' });
    const retry = h('button', {
      class: 'btn btn-sm',
      type: 'button',
      text: '重新載入',
      attrs: { hidden: '' },
      on: { click: () => void mount() },
    });
    const mount = async (): Promise<void> => {
      retry.hidden = true;
      note.textContent = '載入 Google 登入按鈕中…';
      try {
        await mountGoogleButton(host, { clientId: deps.googleClientId ?? '', onCredential: (t) => void submit(t) });
        note.textContent = '按下按鈕，選擇你的 Google 帳號。';
      } catch (e) {
        note.textContent = e instanceof Error ? e.message : '無法載入 Google 登入';
        note.className = 'warn';
        retry.hidden = false;
      }
    };
    setChildren(
      panel,
      h('p', { text: '使用 Google 帳號登入。學校電腦是多人共用的，用完請記得按「登出」。' }),
      host,
      note,
      retry,
    );
    void mount();
  }
  return h('div', { class: 'login-wrap' }, panel, msg);
}

export function renderLoginPage(root: HTMLElement, deps: LoginPanelDeps, contactNotice?: string): void {
  disableGoogleAutoSelect();
  setChildren(
    root,
    h(
      'main',
      { class: 'page login-page' },
      h('h1', { text: '戰棋程式課' }),
      h('p', { class: 'muted', text: '學生工作台：寫程式、換行動點、帶你的單位打贏一場戰鬥。' }),
      h('section', { class: 'card' }, h('h2', { class: 'card-title', text: '登入' }), buildLoginPanel(deps)),
      contactNotice ? h('p', { class: 'muted', text: contactNotice }) : null,
      h('footer', { class: 'site-footer' }, h('a', { href: '?view=privacy', text: '隱私權政策' })),
    ),
  );
}
