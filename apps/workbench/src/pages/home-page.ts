/**
 * 登入後的首頁：我的班級清單、輸入加入代碼、自由練習入口（老師另有「老師管理」入口）。
 * 選好班級（或自由練習）才進入關卡。
 */

import type { ClassInfo, WhoAmI } from '@pt/contracts';
import { h, setChildren } from '../ui/dom';
import { accountBar } from '../ui/account-bar';
import { joinCodeProblem, joinErrorNotice, joinResultNotice, normalizeJoinCode, sortClasses, type Notice } from '../ui/join-messages';
import type { StorageApi } from '@pt/contracts';

export interface HomeDeps {
  root: HTMLElement;
  me: WhoAmI;
  storage: Pick<StorageApi, 'joinClass'>;
  /** 加入成功後重新讀取班級清單並重畫首頁（帶著這則提示） */
  onJoined: (notice: Notice) => void;
  /** 進入首頁時要顯示的提示（例如剛剛加入班級的結果） */
  notice?: Notice | null;
  onEnterClass: (cls: ClassInfo) => void;
  onFreePractice: () => void;
  onOpenTeacher?: () => void;
  onSignOut: () => void;
  /** 載入班級清單失敗時的提示（沒網路等）；有值就顯示並提供重試 */
  loadError?: string | null;
  onReload?: () => void;
}

/** 加入代碼表單的邏輯（與畫面分開，方便測試）：回傳要顯示的提示與是否成功加入 */
export async function submitJoinCode(
  storage: Pick<StorageApi, 'joinClass'>,
  rawInput: string,
): Promise<{ notice: Notice; joined: boolean }> {
  const code = normalizeJoinCode(rawInput);
  const problem = joinCodeProblem(code);
  if (problem) return { notice: { kind: 'error', text: problem }, joined: false };
  try {
    const result = await storage.joinClass(code);
    return { notice: joinResultNotice(result), joined: result.ok };
  } catch (e) {
    return { notice: joinErrorNotice(e), joined: false };
  }
}

export function renderHome(deps: HomeDeps): void {
  const { me } = deps;
  const joinMsg = h('div', { class: 'teacher-msg', attrs: { role: 'status' } });
  const setNotice = (n: Notice | null): void => {
    joinMsg.className = n ? `teacher-msg msg-${n.kind}` : 'teacher-msg';
    joinMsg.textContent = n?.text ?? '';
  };
  const input = h('input', {
    class: 'input join-input',
    type: 'text',
    maxLength: 12,
    placeholder: 'K7M2QX',
    attrs: { 'aria-label': '加入代碼', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false' },
  });
  const btn = h('button', { class: 'btn btn-primary btn-lg', type: 'button', text: '加入班級', dataset: { action: 'join' } });
  const doJoin = async (): Promise<void> => {
    btn.disabled = true;
    setNotice({ kind: 'info', text: '加入中…' });
    const { notice, joined } = await submitJoinCode(deps.storage, input.value);
    btn.disabled = false;
    setNotice(notice);
    if (joined) {
      input.value = '';
      deps.onJoined(notice);
    }
  };
  btn.addEventListener('click', () => void doJoin());
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') void doJoin();
  });
  setNotice(deps.notice ?? null);

  const classes = sortClasses(me.classes);
  // 每個班級是一卷「竹簡名冊」：班名、匿名代號、是否已結束（已結束蓋朱砂「已結業」印）
  const classCards = classes.map((c) =>
    h(
      'article',
      { class: `class-card slip ${c.archived ? 'archived' : ''}`, dataset: { classId: c.classId } },
      h('div', { class: 'slip-cord', attrs: { 'aria-hidden': 'true' } }),
      h(
        'div',
        { class: 'class-card-main slip-main' },
        h('h3', { class: 'slip-name' }, c.name, c.myRole === 'teacher' ? h('span', { class: 'badge', text: '我開的班' }) : null),
        c.alias ? h('div', { class: 'slip-alias' }, h('span', { class: 'muted', text: '你的匿名代號' }), h('strong', { class: 'alias-name', text: c.alias })) : null,
        c.archived ? h('div', { class: 'muted slip-note', text: '已結束的班級可以練習與查看排行，但不能再送出成績。' }) : null,
      ),
      h('div', { class: 'slip-actions' }, h('button', { class: 'btn btn-lg', type: 'button', text: c.archived ? '進入（只能練習）' : '進入', dataset: { action: 'enter' }, on: { click: () => deps.onEnterClass(c) } })),
      c.archived ? h('span', { class: 'seal-stamp', text: '已結業', attrs: { role: 'img', 'aria-label': '已結業' } }) : null,
    ),
  );

  setChildren(
    deps.root,
    h(
      'header',
      { class: 'app-header' },
      h('div', { class: 'brand' }, h('strong', { class: 'brand-name', text: '戰棋程式課' }), h('span', { class: 'brand-sub', text: '首頁' })),
      h('div', { class: 'level-title' }),
      h('div', { class: 'header-chips' }, accountBar({ displayName: me.displayName, onSignOut: deps.onSignOut })),
    ),
    h(
      'main',
      { class: 'page home-page' },
      h('h1', { class: 'page-title', text: `嗨，${me.displayName}` }),
      deps.loadError
        ? h('div', { class: 'teacher-msg msg-error' }, deps.loadError, ' ', deps.onReload ? h('button', { class: 'link-btn', type: 'button', text: '重試', on: { click: () => deps.onReload?.() } }) : null)
        : null,
      h(
        'section',
        { class: 'card' },
        h('h2', { class: 'card-title', text: '我的班級' }),
        classCards.length > 0
          ? h('div', { class: 'class-list' }, ...classCards)
          : h('p', { class: 'muted', text: '你還沒有加入任何班級。向老師要「加入代碼」，在下面輸入；或先去自由練習。' }),
      ),
      h(
        'section',
        { class: 'card' },
        h('h2', { class: 'card-title', text: '輸入加入代碼' }),
        h('p', { class: 'muted', text: '老師開班後會給你一組 6 個字元的代碼（英文與數字，不分大小寫）。' }),
        h('div', { class: 'join-row' }, input, btn),
        joinMsg,
      ),
      h(
        'section',
        { class: 'card' },
        h('h2', { class: 'card-title', text: '自由練習' }),
        h('p', { class: 'muted', text: '不加入班級也可以玩所有開放的關卡，但成績、對戰、出場單都不會送出，也不會出現在排行榜。' }),
        h('div', { class: 'action-row' }, h('button', { class: 'btn btn-lg', type: 'button', text: '自由練習（不記錄）', dataset: { action: 'free' }, on: { click: () => deps.onFreePractice() } })),
      ),
      deps.onOpenTeacher
        ? h(
            'section',
            { class: 'card' },
            h('h2', { class: 'card-title', text: '老師' }),
            h('p', { class: 'muted', text: '開新班、取得加入代碼、開放標準解、批次結算與匯出成績。' }),
            h('div', { class: 'action-row' }, h('button', { class: 'btn btn-primary btn-lg', type: 'button', text: '老師管理頁', dataset: { action: 'teacher' }, on: { click: () => deps.onOpenTeacher?.() } })),
          )
        : null,
      h('footer', { class: 'site-footer' }, h('a', { href: '?view=privacy', target: '_blank', rel: 'noopener', text: '隱私權政策' })),
    ),
  );
}
