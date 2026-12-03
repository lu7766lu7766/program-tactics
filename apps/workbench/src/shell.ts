/**
 * Shell：整個網站的畫面流程（登入 → 首頁 → 班級／自由練習的工作台 → 老師頁），
 * 以及「登入過期」的蓋板、登出時的清理。
 *
 *  - 一個帳號對應一個提交佇列（`SubmitQueue`，key 依帳號分開），離開工作台後仍會繼續送出；
 *  - 登入過期（任何呼叫收到 AUTH_EXPIRED）：蓋上重新登入的面板，佇列自己暫停；重新登入同一個帳號後續送；
 *  - 登出：撤銷 Session、清掉這個帳號的本機暫存，回到登入畫面。
 */

import { variantIdsOf, type Engine, type StorageApi, type WhoAmI } from '@pt/contracts';
import { WorkbenchApp } from './app';
import type { PlayContext } from './play-context';
import { AuthController, homeLoadErrorOnSignedIn, type AuthState } from './auth/auth-controller';
import type { AppConfig } from './config';
import type { EngineStatus } from './engine/workbench-engine';
import type { DevParams } from './hints/hint-state';
import { listLevelEntries, listLevels, pickLevel, type LevelEntry } from './level-source';
import { renderHome } from './pages/home-page';
import { buildLoginPanel, disposeLoginHero, renderLoginPage } from './pages/login-page';
import { describeError } from './storage/rpc-error';
import type { StorageKind } from './storage/select-storage';
import { SubmitQueue } from './submit/queue';
import { chooseVariantId } from './variants/variant-select';
import { TeacherPage } from './teacher/teacher-page';
import { h, setChildren } from './ui/dom';
import type { Notice } from './ui/join-messages';
import type { KeyValueStore } from './util/kv';

export interface ShellDeps {
  root: HTMLElement;
  config: AppConfig;
  kind: StorageKind;
  /** 已包上 AUTH 監看的儲存層 */
  storage: StorageApi;
  auth: AuthController;
  engine: Engine & EngineStatus;
  query: URLSearchParams;
  dev: DevParams;
  /** 是否列出未公開的關卡 */
  showAll: boolean;
  persistent: boolean;
  /** 開發模式才有：掛到 window.__pt 方便除錯 */
  onDebug?: (info: Record<string, unknown>) => void;
}

type Screen =
  | { name: 'home' }
  /** variant：只有老師會用（工作台的版本下拉）；null = 預設（老師 v0 或網址 ?variant=） */
  | { name: 'workbench'; ctx: PlayContext; levelId: string | null; variant?: string | null }
  | { name: 'teacher' };

const LAST_LEVEL_KEY = 'pt.lastLevel.v1';

export class Shell {
  private screen: Screen = { name: 'home' };
  private queue: SubmitQueue | null = null;
  private accountEmail: string | null = null;
  private workbench: WorkbenchApp | null = null;
  private teacher: TeacherPage | null = null;
  private overlay: HTMLElement | null = null;
  private homeNotice: Notice | null = null;
  private homeLoadError: string | null = null;
  private entries: LevelEntry[];

  constructor(private readonly deps: ShellDeps) {
    this.entries = listLevelEntries({ all: deps.showAll });
  }

  async start(): Promise<void> {
    const { root, auth } = this.deps;
    setChildren(root, h('div', { class: 'boot', text: '載入中…' }));
    await auth.restore();
    auth.subscribe((s) => this.onAuth(s));
    this.onAuth(auth.state);
  }

  // ─────────────────────────── 登入狀態 ───────────────────────────

  private onAuth(state: AuthState): void {
    switch (state.status) {
      case 'signed-out':
        this.teardownAccount();
        this.hideOverlay();
        this.showLogin();
        return;
      case 'expired':
        this.showExpiredOverlay(state);
        return;
      case 'signed-in':
        if (this.accountEmail !== state.me.email) {
          this.teardownAccount();
          this.hideOverlay();
          this.setupAccount(state.me.email);
          // 斷線後還原登入狀態失敗：首頁顯示中文提示與「重試」按鈕（班級清單此時是空的）
          this.homeLoadError = homeLoadErrorOnSignedIn({ sameAccount: false, restoreError: this.deps.auth.restoreError, current: this.homeLoadError });
          this.screen = this.deps.query.get('view') === 'teacher' && state.me.role === 'teacher' ? { name: 'teacher' } : { name: 'home' };
          this.render();
        } else {
          // 同一個帳號重新登入（過期後）或班級清單更新
          this.hideOverlay();
          // 還原失敗的原因已清掉（重新登入成功、重試成功）→ 不要殘留「無法確認登入狀態」
          this.homeLoadError = homeLoadErrorOnSignedIn({ sameAccount: true, restoreError: this.deps.auth.restoreError, current: this.homeLoadError });
          this.queue?.resume();
          if (this.screen.name === 'home') this.render();
        }
    }
  }

  private setupAccount(email: string): void {
    const kv = this.deps.auth.accountKv();
    if (!kv) return;
    this.accountEmail = email;
    this.queue = new SubmitQueue({ storage: this.deps.storage, kv });
    this.queue.start();
    this.homeNotice = null;
    this.homeLoadError = null;
    this.deps.onDebug?.({ queue: this.queue });
  }

  private teardownAccount(): void {
    this.disposeScreens();
    this.queue?.dispose();
    this.queue = null;
    this.accountEmail = null;
  }

  private disposeScreens(): void {
    this.workbench?.dispose();
    this.workbench = null;
    this.teacher = null;
  }

  private kv(): KeyValueStore {
    const kv = this.deps.auth.accountKv();
    if (!kv) throw new Error('尚未登入');
    return kv;
  }

  private me(): WhoAmI | null {
    const st = this.deps.auth.state;
    return st.status === 'signed-in' ? st.me : null;
  }

  // ─────────────────────────── 畫面 ───────────────────────────

  private showLogin(): void {
    renderLoginPage(this.deps.root, {
      kind: this.deps.kind,
      googleClientId: this.deps.config.googleClientId,
      signIn: async (token) => {
        await this.deps.auth.signInWithIdToken(token);
      },
    });
  }

  private showExpiredOverlay(state: Extract<AuthState, { status: 'expired' }>): void {
    this.hideOverlay();
    const panel = buildLoginPanel({
      kind: this.deps.kind,
      googleClientId: this.deps.config.googleClientId,
      signIn: async (token) => {
        await this.deps.auth.signInWithIdToken(token);
      },
    });
    this.overlay = h(
      'div',
      { class: 'auth-overlay', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': '登入已過期' }, dataset: { overlay: 'expired' } },
      h(
        'div',
        { class: 'auth-overlay-card' },
        h('h2', { text: '登入已過期' }),
        h('p', { text: `${state.displayName}，你的登入已經過期（一次登入最多 6 小時）。請重新登入同一個帳號。` }),
        h('p', { class: 'muted', text: '你寫的程式都還在，還沒送出的成績也會保留，重新登入後會自動繼續送出。' }),
        panel,
        h('div', { class: 'action-row' }, h('button', { class: 'btn btn-sm', type: 'button', text: '登出並清除這台電腦上的資料', dataset: { action: 'sign-out' }, on: { click: () => void this.signOut(true) } })),
      ),
    );
    document.body.appendChild(this.overlay);
  }

  private hideOverlay(): void {
    this.overlay?.remove();
    this.overlay = null;
  }

  private render(): void {
    this.disposeScreens();
    disposeLoginHero();
    this.deps.root.className = '';
    const me = this.me();
    if (!me) return;
    const s = this.screen;
    if (s.name === 'home') this.renderHome(me);
    else if (s.name === 'teacher') this.renderTeacher(me);
    else void this.renderWorkbench(me, s.ctx, s.levelId, s.variant ?? null);
  }

  private go(screen: Screen): void {
    this.screen = screen;
    this.render();
  }

  private renderHome(me: WhoAmI): void {
    renderHome({
      root: this.deps.root,
      me,
      storage: this.deps.storage,
      notice: this.homeNotice,
      loadError: this.homeLoadError,
      onReload: () => void this.reloadClasses(),
      onJoined: (notice) => {
        this.homeNotice = notice;
        void this.reloadClasses();
      },
      onEnterClass: (cls) => {
        this.homeNotice = null;
        this.go({ name: 'workbench', ctx: { mode: 'class', cls }, levelId: null });
      },
      onFreePractice: () => {
        this.homeNotice = null;
        this.go({ name: 'workbench', ctx: { mode: 'free' }, levelId: null });
      },
      ...(me.role === 'teacher' ? { onOpenTeacher: () => this.go({ name: 'teacher' }) } : {}),
      onSignOut: () => void this.signOut(false),
    });
  }

  private async reloadClasses(): Promise<void> {
    try {
      await this.deps.auth.refreshMe();
      this.homeLoadError = null;
    } catch (e) {
      this.homeLoadError = `班級清單載入失敗：${describeError(e)}`;
    }
    if (this.screen.name === 'home') this.render();
  }

  private async renderWorkbench(me: WhoAmI, ctx: PlayContext, levelId: string | null, variant: string | null): Promise<void> {
    const { root, engine, dev } = this.deps;
    const kv = this.kv();
    const queue = this.queue;
    if (!queue) return;
    const wanted = levelId ?? dev.level ?? kv.get(LAST_LEVEL_KEY);
    const level = pickLevel(this.entries, wanted);
    const back = h('button', { class: 'btn', type: 'button', text: '← 回首頁', on: { click: () => this.go({ name: 'home' }) } });
    if (!level) {
      setChildren(root, h('div', { class: 'boot' }, h('p', { text: '目前沒有開放的關卡。' }), h('p', { class: 'muted', text: '請等老師通知，或舉手問老師。' }), back));
      return;
    }
    kv.set(LAST_LEVEL_KEY, level.id);
    const idx = this.entries.findIndex((e) => e.id === level.id);
    const prev = idx > 0 ? this.entries[idx - 1] : undefined;
    // 題目變體：學生依帳號雜湊固定一版；老師預設 v0，可用下拉或 ?variant= 切換（學生忽略）
    const isTeacher = me.role === 'teacher';
    const variantId = chooseVariantId({ level, email: me.email, role: me.role, requested: variant ?? this.deps.query.get('variant') });
    const app = new WorkbenchApp({
      root,
      level,
      variantId,
      ...(isTeacher
        ? { variantChoices: variantIdsOf(level), onSelectVariant: (v: string) => this.go({ name: 'workbench', ctx, levelId: level.id, variant: v }) }
        : {}),
      engine,
      engineStatus: engine,
      levels: this.entries,
      onSelectLevel: (id) => this.go({ name: 'workbench', ctx, levelId: id }),
      previousLevel: prev ? { id: prev.id, unit: prev.unit, title: prev.title } : null,
      storage: this.deps.storage,
      kv,
      dev,
      persistent: this.deps.persistent,
      context: ctx,
      queue,
      account: { displayName: me.displayName, onSignOut: () => void this.signOut(false), onHome: () => this.go({ name: 'home' }) },
      ...(me.role === 'teacher' ? { onOpenTeacher: () => this.go({ name: 'teacher' }) } : {}),
    });
    this.workbench = app;
    await app.start();
    this.deps.onDebug?.({ app });
  }

  private renderTeacher(me: WhoAmI): void {
    if (me.role !== 'teacher') {
      setChildren(
        this.deps.root,
        h('div', { class: 'boot' }, h('p', { text: '這個頁面只有老師可以使用。' }), h('button', { class: 'btn', type: 'button', text: '回首頁', on: { click: () => this.go({ name: 'home' }) } })),
      );
      return;
    }
    const page = new TeacherPage({
      root: this.deps.root,
      storage: this.deps.storage,
      engine: this.deps.engine,
      levels: listLevels({ all: this.deps.showAll }),
      kv: this.kv(),
      getClasses: () => this.me()?.classes ?? [],
      refreshClasses: async () => (await this.deps.auth.refreshMe())?.classes ?? [],
      account: { displayName: me.displayName, onSignOut: () => void this.signOut(false) },
      onBack: () => this.go({ name: 'home' }),
    });
    this.teacher = page;
    page.start();
  }

  // ─────────────────────────── 登出 ───────────────────────────

  private async signOut(fromOverlay: boolean): Promise<void> {
    const snap = this.queue?.snapshot();
    const left = (snap?.pending ?? 0) + (snap?.failed ?? 0);
    if (left > 0 && !confirm(`還有 ${left} 筆成績沒有送出。登出會把它們從這台電腦清掉，之後就找不回來了。\n\n確定要登出嗎？`)) return;
    if (fromOverlay) this.hideOverlay();
    // 先讓畫面與佇列收尾（會把還沒存的程式寫進去），再清除這個帳號的本機資料；
    // 順序不能反過來，否則收尾時又把資料寫回去
    this.disposeScreens();
    this.queue?.dispose();
    setChildren(this.deps.root, h('div', { class: 'boot', text: '登出中…' }));
    await this.deps.auth.signOut();
  }
}
