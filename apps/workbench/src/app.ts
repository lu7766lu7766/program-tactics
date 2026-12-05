/**
 * 學生工作台主程式：把編輯器、測資、對戰、重播、提示、出場單、提交佇列接在一起。
 * 只透過 contracts 的 Engine / StorageApi 與外界溝通（引擎是真引擎，?engine=fake 才用 FakeEngine；本機儲存層是 MockStorage）。
 */

import { resolveLevelVariant, variantIdsOf } from '@pt/contracts';
import type { ClassInfo, Difficulty, Engine, ExitTicketReason, GhostEntry, PublicLevel, StorageApi, Submission, TestReport, Trace } from '@pt/contracts';
import { CodeEditor } from './editor/code-editor';
import { PasteCounter } from './editor/paste';
import { COMPAT_NOTICE, type EngineStatus } from './engine/workbench-engine';
import { listAllPublicLevels, type LevelEntry } from './level-source';
import { translateError } from './errors/translate';
import { buildExitTicket, executedLines } from './exit-ticket/verify';
import { canSubmitAi, filterOtherGhosts } from './ghost/ghost-gate';
import { GhostPanel } from './ghost/ghost-panel';
import { isGhostLevel } from './ghost/ghost-levels';
import {
  FILL_IN_UNLOCK_MS,
  elapsedGameMs,
  formatClock,
  type DevParams,
  type HintTier,
  type RevealedMap,
} from './hints/hint-state';
import { ExitPanel, type ExitMode } from './panels/exit-panel';
import { HintsPanel } from './panels/hints-panel';
import { canSubmitIn, classIdOf, gateEnqueue, type PlayContext } from './play-context';
import { LeaderboardPanel } from './panels/leaderboard-panel';
import { SolutionCard } from './panels/solution-card';
import { renderTestsPanel } from './panels/tests-panel';
import { renderToolboxPanel } from './panels/toolbox-panel';
import { Replayer } from './replay/replayer';
import type { ReplayFrame, ReplayModel } from './replay/replay-model';
import {
  buildAiSubmission,
  buildBattleSubmission,
  buildExitTicketSubmission,
  buildTestsSubmission,
  codeTooLongMessage,
  type BaseInfo,
} from './submit/build';
import type { SubmitQueue, QueueSnapshot } from './submit/queue';
import { dismissMobileTip, isMobileTipDismissed, MOBILE_TIP_TEXT } from './theme/mobile-tip';
import { accountBar } from './ui/account-bar';
import { setButtonLabel } from './ui/button-label';
import { buildToolboxView, toolbox as toolboxDict } from './toolbox/toolbox-data';
import { h, setChildren } from './ui/dom';
import { levelOptionNodes } from './ui/level-options';
import { TallyBar } from './ui/tally-bar';
import { sha256Hex } from './util/sha256';
import { writeJson, type KeyValueStore } from './util/kv';
import { loadDraft, stateKeyOf } from './variants/draft';
import { variantLabel } from './variants/variant-select';

export interface AppDeps {
  root: HTMLElement;
  /** 原始關卡（含 {{key}} 佔位符與 task.variants）；傳給引擎時用它，畫面顯示用依 variantId 替換後的版本 */
  level: PublicLevel;
  /** 這位使用者這一關的題目變體 id（"v0" 是老師示範版）；由 Shell 依角色決定 */
  variantId: string;
  /** 老師專用：可切換的版本清單與切換回呼（學生沒有這兩個，不會顯示下拉選單） */
  variantChoices?: string[];
  onSelectVariant?: (variantId: string) => void
  engine: Engine;
  storage: StorageApi;
  /** 已依帳號分開的本機儲存（見 util/account-kv.ts） */
  kv: KeyValueStore;
  dev: DevParams;
  /** kv 是否真的寫進 localStorage（false 時提醒學生不要關分頁） */
  persistent: boolean;
  context: PlayContext;
  /** 整個帳號共用的提交佇列（由 Shell 持有；離開工作台後仍會繼續送出） */
  queue: SubmitQueue;
  account: { displayName: string; onSignOut: () => void; onHome: () => void };
  /** 老師身分時，頂列顯示「老師管理」入口；按下去呼叫這個函式 */
  onOpenTeacher?: () => void;
  /** 引擎模式（頁尾小字）與「相容模式」提示；沒給就不顯示 */
  engineStatus?: EngineStatus;
  /** 關卡選單：可選的關卡（依 index.json 與 published 篩選）與切換時的回呼；少於兩關時不顯示選單 */
  levels?: LevelEntry[];
  onSelectLevel?: (id: string) => void;
  /** 上一關（缺課學生查看標準解用）；第一關沒有 */
  previousLevel?: { id: string; unit: number; title: string } | null;
  now?: () => number;
}

interface SavedState {
  /** 存檔當時的起始碼：沒動過的草稿遇到新起始碼時會自動換新（見 variants/draft.ts） */
  starter: string;
  code: string;
  lastGood: string;
  pasteEvents: number;
  usedSkeleton: boolean;
  revealed: RevealedMap;
  completed: boolean;
  difficulty: Difficulty;
}

type RightTab = 'tests' | 'toolbox' | 'battle' | 'hints' | 'exit' | 'rank';
type LeftView = 'edit' | 'replay';
type TraceKind = 'battle' | 'sample' | 'ghost';

const START_TTL_MS = 3 * 60 * 60 * 1000;
const RIGHT_TABS: Array<{ id: RightTab; label: string }> = [
  { id: 'tests', label: '① 測資' },
  // 兵書：常駐分頁，不編號、不算提示
  { id: 'toolbox', label: '兵書' },
  { id: 'battle', label: '② 對戰與重播' },
  { id: 'hints', label: '③ 提示' },
  { id: 'exit', label: '④ 出場單' },
  { id: 'rank', label: '⑤ 排行榜' },
];
/** 排行榜重新載入的最短間隔（避免學生狂切分頁造成伺服器壓力） */
const RANK_REFRESH_MIN_MS = 20_000;

export class WorkbenchApp {
  /** 原始關卡：傳給引擎、提交時用（引擎依 variantId 自己選測資） */
  private readonly rawLevel: PublicLevel;
  /** 顯示版關卡：依題目變體替換佔位符後的 starterCode、提示、骨架、測資 label */
  private readonly level: PublicLevel;
  private readonly variantId: string;
  private readonly now: () => number;
  private readonly stateKey: string;
  private readonly startKey: string;

  private saved: SavedState;
  private startedAt = 0;
  private readonly canSubmit: boolean;
  private readonly gate: (s: Submission) => boolean;
  private rankLoadedAt = 0;
  private unsubQueue: (() => void) | undefined;

  // 狀態
  private report: TestReport | null = null;
  private reportCode = '';
  private testsRunning = false;
  private battleRunning = false;
  private lastBattle: Trace | null = null;
  /** 最近一場幽靈對戰（只用來重播；不拿來填出場單） */
  private lastGhostBattle: Trace | null = null;
  /** 最近一次執行測資時程式碼的雜湊（提交 AI 要求「目前程式就是測過的那份」） */
  private testedCodeHash: string | null = null;
  private sampleTrace: Trace | null = null;
  private viewing: TraceKind | null = null;
  private checkVersion = 0;
  private checkTimer: ReturnType<typeof setTimeout> | undefined;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private rightTab: RightTab = 'tests';
  private leftView: LeftView = 'edit';
  private paste = new PasteCounter();

  // 元件
  private editor!: CodeEditor;
  private replayCode!: CodeEditor;
  private replayer!: Replayer;
  private hints!: HintsPanel;
  private exit!: ExitPanel;
  private rank!: LeaderboardPanel;
  private solutionCard!: SolutionCard;
  /** 幽靈對戰／提交 AI 面板：只有幽靈關卡（isGhostLevel）才有 */
  private ghost: GhostPanel | null = null;

  // DOM
  private elEngineNotice = h('div', { class: 'engine-notice', attrs: { role: 'status', hidden: '' } });
  private elFooter = h('footer', { class: 'app-footer' });
  private unsubEngine: (() => void) | undefined;
  private elTimerMain = h('span', { class: 'chip-main' });
  private elTimerSub = h('span', { class: 'chip-sub' });
  private elTimer = h('span', { class: 'chip chip-timer' }, this.elTimerMain, this.elTimerSub);
  /** 頁首的虎符行動點槽 */
  private tally = new TallyBar();
  private elRightPane!: HTMLElement;
  private elQueue = h('span', { class: 'chip chip-queue' });
  private elStatus = h('div', { class: 'status-strip' });
  private elTestsPane = h('div', { class: 'pane-scroll' });
  private elToolboxPane = h('div', { class: 'toolbox-pane' });
  private elBattleControls = h('div', { class: 'battle-controls' });
  private elBattleMsg = h('div', { class: 'battle-msg' });
  private elEditorHost = h('div', { class: 'editor-host' });
  private elReplayHost = h('div', { class: 'editor-host is-replay', attrs: { hidden: '' } });
  private elLeftTabs = h('div', { class: 'seg' });
  private elRightTabs = h('div', { class: 'tabs', attrs: { role: 'tablist' } });
  private elPanes: Record<RightTab, HTMLElement> = {
    tests: h('div', { class: 'tab-pane' }),
    toolbox: h('div', { class: 'tab-pane' }),
    battle: h('div', { class: 'tab-pane' }),
    hints: h('div', { class: 'tab-pane' }),
    exit: h('div', { class: 'tab-pane' }),
    rank: h('div', { class: 'tab-pane' }),
  };
  private btnRestore!: HTMLButtonElement;
  private btnRunTests!: HTMLButtonElement;
  private btnBattle!: HTMLButtonElement;
  private btnViewMine!: HTMLButtonElement;
  private btnViewSample!: HTMLButtonElement;
  private btnViewGhost!: HTMLButtonElement;
  private selDifficulty!: HTMLSelectElement;
  private tickTimer: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly deps: AppDeps) {
    this.rawLevel = deps.level;
    // 變體 id 不在這一關的清單裡（例如網址亂填、關卡更新）→ 退回 v0，不讓畫面壞掉
    this.variantId = variantIdsOf(deps.level).includes(deps.variantId) ? deps.variantId : 'v0';
    this.level = resolveLevelVariant(deps.level, this.variantId);
    this.canSubmit = canSubmitIn(deps.context);
    this.gate = gateEnqueue(deps.context, deps.queue);
    this.now = deps.now ?? (() => Date.now());
    // 草稿 key 帶入 variantId：學生每關只會有一個版本；老師切版時各版各存，不會互相蓋掉
    this.stateKey = stateKeyOf(this.level.id, this.variantId);
    this.startKey = `pt.start.v1.${this.level.id}`;
    const fresh: SavedState = {
      starter: this.level.starterCode,
      code: this.level.starterCode,
      lastGood: this.level.starterCode,
      pasteEvents: 0,
      usedSkeleton: false,
      revealed: { concept: false, pseudo: false, fillIn: false },
      completed: false,
      difficulty: 'normal',
    };
    const loaded = loadDraft<SavedState>(deps.kv, { level: this.rawLevel, variantId: this.variantId, starterCode: this.level.starterCode });
    this.saved = { ...fresh, ...loaded, starter: this.level.starterCode, revealed: { ...fresh.revealed, ...(loaded.revealed ?? {}) } };
    this.paste.reset(this.saved.pasteEvents);
    if (deps.dev.fresh) {
      deps.kv.remove(this.startKey);
      deps.kv.remove(this.stateKey);
      this.saved = fresh;
      this.paste.reset(0);
    }
  }

  // ─────────────────────────── 啟動 ───────────────────────────

  async start(): Promise<void> {
    const { kv } = this.deps;

    // 關卡開始時間（重新整理不會重算，免得學生用重整繞過 18 分鐘）
    const storedStart = Number(kv.get(this.startKey));
    const t = this.now();
    this.startedAt = Number.isFinite(storedStart) && storedStart > 0 && t - storedStart < START_TTL_MS ? storedStart : t;
    kv.set(this.startKey, String(this.startedAt));

    this.buildUi();
    this.unsubQueue = this.deps.queue.subscribe((s) => this.renderQueue(s));
    this.renderQueue(this.deps.queue.snapshot());

    this.tickTimer = setInterval(() => this.tick(), 1000);
    this.tick();
    this.scheduleCheck(0);
  }

  /** 班級模式的 classId；自由練習沒有 */
  private get classId(): string | null {
    return classIdOf(this.deps.context);
  }

  private get alias(): string {
    return this.deps.context.mode === 'class' ? this.deps.context.cls.alias : '';
  }

  // ─────────────────────────── UI 組裝 ───────────────────────────

  private buildUi(): void {
    const { root } = this.deps;

    // 編輯器
    this.editor = new CodeEditor({
      parent: this.elEditorHost,
      doc: this.saved.code,
      onChange: (code) => this.onCodeChange(code),
      onLargePaste: () => {
        this.paste.bump();
        this.persist();
      },
    });
    // 重播用的唯讀程式碼檢視（顯示 trace.code，點行號選出場單關鍵行）
    this.replayCode = new CodeEditor({
      parent: this.elReplayHost,
      doc: '',
      readOnly: true,
      onGutterClick: (line) => this.onReplayLineClick(line),
    });

    // 左側：分頁＋按鈕
    const segBtn = (id: LeftView, label: string) =>
      h('button', { class: 'seg-btn', type: 'button', text: label, dataset: { view: id }, on: { click: () => this.setLeftView(id) } });
    setChildren(this.elLeftTabs, segBtn('edit', '我的程式'), segBtn('replay', '重播程式碼'));

    this.btnRunTests = h('button', { class: 'btn btn-primary btn-run', type: 'button', dataset: { action: 'run-tests' }, on: { click: () => void this.runTests() } });
    setButtonLabel(this.btnRunTests, '執行測資', '領取虎符');
    this.btnRestore = h('button', {
      class: 'btn',
      type: 'button',
      title: '回到最後一次通過語法檢查的版本',
      on: { click: () => this.restoreLastGood() },
    });
    setButtonLabel(this.btnRestore, '↺ 還原上一版');
    const left = h(
      'section',
      { class: 'left-pane' },
      h('div', { class: 'pane-head' }, h('h2', { class: 'pane-title', text: '軍令' }), this.elLeftTabs, h('div', { class: 'pane-actions' }, this.btnRestore, this.btnRunTests)),
      h('div', { class: 'editor-stack' }, this.elEditorHost, this.elReplayHost),
      this.elStatus,
    );

    // 右側：分頁
    for (const t of RIGHT_TABS) {
      this.elRightTabs.appendChild(
        h('button', { class: 'tab', type: 'button', text: t.label, dataset: { tab: t.id }, attrs: { role: 'tab' }, on: { click: () => this.setRightTab(t.id) } }),
      );
    }
    this.replayer = new Replayer({ onFrame: (f, m) => this.onFrame(f, m), onTraceChange: () => this.onTraceChange() });

    this.selDifficulty = h(
      'select',
      { class: 'select', title: '難度', on: { change: () => { this.saved.difficulty = this.selDifficulty.value as Difficulty; this.persist(); } } },
      h('option', { value: 'normal', text: '一般' }),
      h('option', { value: 'hard', text: '困難（有暴擊）' }),
    );
    this.selDifficulty.value = this.saved.difficulty;
    this.btnBattle = h('button', { class: 'btn btn-primary btn-battle', type: 'button', dataset: { action: 'start-battle' }, on: { click: () => void this.startBattle() } });
    setButtonLabel(this.btnBattle, '開始對戰', '出陣');
    this.btnViewMine = h('button', { class: 'btn btn-sm', type: 'button', text: '看我的對戰', on: { click: () => this.lastBattle && this.showTrace('battle', this.lastBattle) } });
    this.btnViewSample = h('button', { class: 'btn btn-sm', type: 'button', text: '看診斷範例', on: { click: () => this.sampleTrace && this.showTrace('sample', this.sampleTrace) } });
    this.btnViewGhost = h('button', { class: 'btn btn-sm', type: 'button', text: '看幽靈對戰', on: { click: () => this.lastGhostBattle && this.showTrace('ghost', this.lastGhostBattle) } });
    this.btnViewGhost.hidden = true;
    setChildren(this.elBattleControls, this.selDifficulty, this.btnBattle, this.btnViewMine, isGhostLevel(this.level.id) ? this.btnViewGhost : null, this.btnViewSample, this.elBattleMsg);

    this.hints = new HintsPanel({
      level: this.level,
      getElapsedMs: () => this.elapsed(),
      getRevealed: () => this.saved.revealed,
      onReveal: (tier) => this.revealHint(tier),
      onLoadSkeleton: () => this.loadSkeleton(),
      usedSkeleton: () => this.saved.usedSkeleton,
    });
    this.exit = new ExitPanel({
      onGoReplay: () => void this.goReplayForExit(),
      onSubmit: (d) => this.submitExit(d),
    });
    this.solutionCard = new SolutionCard({
      previous: this.deps.previousLevel ?? null,
      classId: this.classId,
      fetchSolution: (classId, levelId) => this.deps.storage.getSolution(classId, levelId),
      onLoad: (code) => this.loadSolutionCode(code),
    });

    this.elPanes.tests.appendChild(this.elTestsPane);
    this.elPanes.toolbox.appendChild(this.elToolboxPane);
    renderToolboxPanel(this.elToolboxPane, buildToolboxView(toolboxDict, this.rawLevel, listAllPublicLevels()));
    this.elPanes.battle.append(this.elBattleControls, this.replayer.el);
    // 幽靈關（U8／U15／U16）才有：幽靈對戰與提交 AI（不干擾其他關卡）
    if (isGhostLevel(this.level.id)) {
      this.ghost = new GhostPanel({
        loadGhosts: () => this.loadGhosts(),
        onChallenge: (g) => void this.challengeGhost(g),
        onSubmitAi: () => this.submitAi(),
      });
      this.elPanes.battle.appendChild(this.ghost.el);
    }
    this.elPanes.hints.appendChild(this.hints.el);
    this.elPanes.exit.appendChild(this.exit.el);
    // 排行榜：只看這個班的（伺服器也會檢查是不是班級成員）；自由練習沒有班級
    const classId = this.classId;
    this.rank = new LeaderboardPanel({
      myAlias: this.alias,
      load: () => (classId ? this.deps.storage.leaderboard(classId) : Promise.resolve([])),
      unavailableMessage: classId ? null : '自由練習沒有排行榜。回首頁選一個班級進入，就能看到全班的排名。',
    });
    this.elPanes.rank.appendChild(this.rank.el);
    this.elPanes.hints.appendChild(this.solutionCard.el);
    const right = h('section', { class: 'right-pane' }, this.elRightTabs, h('div', { class: 'tab-panes' }, ...Object.values(this.elPanes)));
    this.elRightPane = right;

    const header = h(
      'header',
      { class: 'app-header app-header-bench' },
      h(
        'div',
        { class: 'brand' },
        h('button', { class: 'btn btn-sm btn-ghost', type: 'button', text: '← 首頁', title: '回首頁（換班級或自由練習）', dataset: { action: 'home' }, on: { click: () => this.deps.account.onHome() } }),
        h('strong', { class: 'brand-name', text: '戰棋程式課' }),
      ),
      h('div', { class: 'level-title' }, this.buildLevelMenu(), this.buildVariantMenu(), h('span', { class: 'level-concept', text: this.level.concept })),
      h('div', { class: 'header-tally' }, this.tally.el),
      h(
        'div',
        { class: 'header-chips' },
        this.elTimer,
        this.elQueue,
        this.deps.context.mode === 'class'
          ? h('span', { class: 'chip', text: this.alias, title: `你在「${this.deps.context.cls.name}」的匿名代號` })
          : null,
      ),
      h(
        'div',
        { class: 'header-account' },
        this.deps.onOpenTeacher
          ? h('button', { class: 'btn btn-sm btn-ghost', type: 'button', text: '老師管理', on: { click: () => this.deps.onOpenTeacher?.() } })
          : null,
        accountBar({ displayName: this.deps.account.displayName, onSignOut: this.deps.account.onSignOut }),
      ),
    );

    root.classList.add('is-workbench');
    setChildren(root, header, this.buildMobileTip(), this.buildContextBanner(), this.elEngineNotice, h('main', { class: 'app-main' }, left, right), this.elFooter);
    this.renderEngineStatus();
    this.unsubEngine = this.deps.engineStatus?.subscribe(() => this.renderEngineStatus());
    this.setRightTab('tests');
    this.setLeftView('edit');
    this.renderTests();
    this.updateBlankMark();
    this.updateRestoreButton();
    this.renderBattleMsg();
    this.syncGhost();
    this.syncExitPanel();
    this.setStatus('info', '寫好程式後按「執行測資」。');
  }

  /** 窄螢幕（< 640px，由 CSS 決定何時顯示）頂端的提示；按關閉後記在這個帳號的本機儲存，不再顯示 */
  private buildMobileTip(): HTMLElement {
    const bar = h('div', { class: 'mobile-tip', attrs: { role: 'note' }, dataset: { role: 'mobile-tip' } });
    if (isMobileTipDismissed(this.deps.kv)) {
      bar.hidden = true;
      return bar;
    }
    setChildren(
      bar,
      h('span', { class: 'mobile-tip-text', text: MOBILE_TIP_TEXT }),
      h('button', {
        class: 'mobile-tip-close',
        type: 'button',
        text: '關閉',
        attrs: { 'aria-label': '關閉提示' },
        dataset: { action: 'dismiss-mobile-tip' },
        on: {
          click: () => {
            dismissMobileTip(this.deps.kv);
            bar.hidden = true;
          },
        },
      }),
    );
    return bar;
  }

  /** 標示目前是哪個班、還是自由練習（不記錄） */
  private buildContextBanner(): HTMLElement {
    const ctx = this.deps.context;
    if (ctx.mode === 'free') {
      return h('div', { class: 'context-banner banner-free', dataset: { mode: 'free' }, attrs: { role: 'status' } }, h('strong', { text: '自由練習（不記錄）' }), '　成績、對戰與出場單都不會送出，也不會出現在排行榜。');
    }
    if (ctx.cls.archived) {
      return h('div', { class: 'context-banner banner-ended', dataset: { mode: 'ended' }, attrs: { role: 'status' } }, h('strong', { text: `${ctx.cls.name}（已結束）` }), '　這個班級已經結束，可以練習和查看排行榜，但不能再送出成績。');
    }
    return h('div', { class: 'context-banner banner-class', dataset: { mode: 'class' } }, h('strong', { text: ctx.cls.name }), h('span', { class: 'muted', text: '　成績會自動送出給老師' }));
  }

  /** 把標準解載入編輯器（取代目前程式，先確認） */
  private loadSolutionCode(code: string): void {
    const ok = this.editor.getCode() === this.saved.lastGood || confirm('載入標準解會取代目前編輯器裡的程式。\n（之後可以按「還原上一個可執行版」或 Ctrl+Z 回來。）\n\n要載入嗎？');
    if (!ok) return;
    this.setLeftView('edit');
    this.editor.setCode(code);
    this.setStatus('info', '已載入上一關的標準解（它是上一關的答案，這一關的函式要自己寫）。');
  }

  /** 關卡選單；只有一關（或沒有提供清單）時退回純文字標題 */
  private buildLevelMenu(): HTMLElement {
    const entries = this.deps.levels ?? [];
    const label = `第 ${this.level.unit} 關・${this.level.title}`;
    if (entries.length < 2 || !this.deps.onSelectLevel) return h('strong', { text: label });
    const select = h(
      'select',
      {
        class: 'select level-select',
        title: '選擇關卡',
        attrs: { 'aria-label': '選擇關卡' },
        on: { change: () => select.value !== this.level.id && this.deps.onSelectLevel?.(select.value) },
      },
      ...levelOptionNodes(entries, (e) => `第 ${e.unit} 關・${e.title}${e.published ? '' : '（未公開）'}`),
    );
    select.value = this.level.id;
    return select;
  }

  /** 老師專用的題組版本選單（v0 示範版、v1…vN）；學生沒有 */
  private buildVariantMenu(): HTMLElement | null {
    const choices = this.deps.variantChoices;
    if (!choices || choices.length < 2 || !this.deps.onSelectVariant) return null;
    const select = h(
      'select',
      {
        class: 'select variant-select',
        title: '題組版本（老師專用：學生看到的是各自固定的一版）',
        attrs: { 'aria-label': '題組版本' },
        dataset: { role: 'variant-select' },
        on: { change: () => select.value !== this.variantId && this.deps.onSelectVariant?.(select.value) },
      },
      ...choices.map((id) => h('option', { value: id, text: variantLabel(id) })),
    );
    select.value = this.variantId;
    return select;
  }

  /** 相容模式提示（頁首，不打擾）與頁尾的引擎模式小字 */
  private renderEngineStatus(): void {
    const st = this.deps.engineStatus;
    if (!st) {
      this.elEngineNotice.hidden = true;
      this.elFooter.hidden = true;
      return;
    }
    this.elEngineNotice.hidden = !st.compat;
    this.elEngineNotice.textContent = st.compat ? COMPAT_NOTICE : '';
    this.elFooter.hidden = false;
    this.elFooter.dataset.engineMode = st.mode;
    this.elFooter.textContent = `引擎模式：${st.mode}`;
    this.elFooter.title =
      st.mode === 'worker'
        ? 'worker＝程式在獨立的背景執行緒跑（安全模式）'
        : st.mode === 'inline'
          ? 'inline＝程式在頁面本身跑（相容模式，沒有逾時保護）'
          : 'fake＝開發用假引擎，不是真的執行程式';
  }

  private setRightTab(tab: RightTab): void {
    this.rightTab = tab;
    this.elRightTabs.querySelectorAll<HTMLElement>('.tab').forEach((b) => {
      const on = b.dataset.tab === tab;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', String(on));
      // 窄螢幕分頁列可以橫向捲動：讓目前這一頁的標籤留在可見範圍
      if (on) {
        const bar = this.elRightTabs;
        if (b.offsetLeft < bar.scrollLeft || b.offsetLeft + b.offsetWidth > bar.scrollLeft + bar.clientWidth) {
          bar.scrollLeft = Math.max(0, b.offsetLeft - (bar.clientWidth - b.offsetWidth) / 2);
        }
      }
    });
    (Object.keys(this.elPanes) as RightTab[]).forEach((k) => {
      this.elPanes[k].hidden = k !== tab;
    });
    if (tab === 'battle' && this.replayer.replayModel) this.replayer.goto(this.replayer.index);
    if (tab === 'rank') this.maybeRefreshRank();
  }

  private maybeRefreshRank(): void {
    const t = this.now();
    if (this.rankLoadedAt !== 0 && t - this.rankLoadedAt < RANK_REFRESH_MIN_MS) return;
    this.rankLoadedAt = t;
    void this.rank.refresh();
  }

  private setLeftView(view: LeftView): void {
    this.leftView = view;
    this.elEditorHost.hidden = view !== 'edit';
    this.elReplayHost.hidden = view !== 'replay';
    this.elLeftTabs.querySelectorAll<HTMLElement>('.seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
    this.btnRestore.disabled = view !== 'edit';
    if (view === 'edit') this.editor.focus();
  }

  // ─────────────────────────── 時間／狀態列 ───────────────────────────

  private elapsed(): number {
    return elapsedGameMs({
      startedAt: this.startedAt,
      now: this.now(),
      speed: this.deps.dev.speed,
      offsetMs: this.deps.dev.offsetMin * 60_000,
    });
  }

  private tick(): void {
    const el = this.elapsed();
    const remain = FILL_IN_UNLOCK_MS - el;
    this.elTimerMain.textContent = `⏱ ${formatClock(el)}`;
    this.elTimerSub.textContent = remain > 0 ? '（第 18 分鐘解鎖提示）' : '（提示已全部解鎖）';
    this.elTimer.classList.toggle('chip-unlocked', remain <= 0);
    this.hints.refresh();
  }

  private setStatus(kind: 'ok' | 'error' | 'info' | 'warn', text: string, extra?: Node): void {
    this.elStatus.className = `status-strip status-${kind}`;
    setChildren(this.elStatus, h('span', { text }), extra);
  }

  private renderQueue(s: QueueSnapshot): void {
    const parts: string[] = [];
    if (s.paused) parts.push('⏸ 登入已過期，重新登入後會繼續送出');
    if (s.failed > 0) parts.push(`✗ ${s.failed} 筆送出失敗`);
    if (s.pending > 0 && !s.paused) parts.push(`⟳ ${s.pending} 筆待送出`);
    if (s.pending > 0 && s.paused) parts.push(`${s.pending} 筆等待中`);
    if (parts.length === 0) parts.push(!this.canSubmit ? '○ 不記錄' : s.sent > 0 ? `✓ 已送出 ${s.sent} 筆` : '○ 尚未送出');
    this.elQueue.className = `chip chip-queue ${s.failed > 0 || s.paused ? 'chip-bad' : s.pending > 0 ? 'chip-wait' : 'chip-good'}`;
    this.elQueue.title = this.deps.persistent ? '成績會自動送出；斷線時會先存在這台電腦，稍後重試。' : '這個瀏覽器無法暫存，請先不要關閉或重新整理分頁。';
    setChildren(
      this.elQueue,
      parts.join('・'),
      s.failed > 0 ? h('button', { class: 'link-btn', type: 'button', text: '重新送出', on: { click: () => this.deps.queue.retryFailed() } }) : null,
      this.deps.persistent ? null : h('span', { class: 'warn', text: ' ⚠' }),
    );
  }

  // ─────────────────────────── 編輯器與語法檢查 ───────────────────────────

  private onCodeChange(code: string): void {
    this.saved.code = code;
    this.updateBlankMark();
    this.persist();
    this.scheduleCheck(350);
    if (this.report) this.renderTests();
    this.syncGhost();
  }

  private scheduleCheck(delay: number): void {
    if (this.checkTimer !== undefined) clearTimeout(this.checkTimer);
    this.checkTimer = setTimeout(() => void this.runCheck(), delay);
  }

  private async runCheck(): Promise<void> {
    const code = this.editor.getCode();
    const version = ++this.checkVersion;
    let res;
    try {
      res = await this.deps.engine.check(code);
    } catch {
      return;
    }
    if (version !== this.checkVersion || code !== this.editor.getCode()) return; // 已經又改過了
    if (res.ok) {
      this.editor.setError(null);
      this.saved.lastGood = code;
      this.persist();
      this.updateRestoreButton();
      this.setStatus('ok', '✓ 語法沒問題');
    } else {
      const t = translateError(res.raw, res.line, { code, column: res.column });
      this.editor.setError({ line: res.line, column: res.column, message: t.text });
      this.updateRestoreButton();
      this.setStatus('error', t.text);
    }
  }

  private updateRestoreButton(): void {
    const differs = this.saved.lastGood !== this.editor.getCode();
    this.btnRestore.disabled = !differs || this.leftView !== 'edit';
  }

  private restoreLastGood(): void {
    this.editor.setCode(this.saved.lastGood);
    this.setStatus('info', '已還原到上一個可執行的版本。');
    this.editor.focus();
  }

  private updateBlankMark(): void {
    if (!this.saved.usedSkeleton) {
      this.editor.setMarks('blank', []);
      return;
    }
    const lines = this.editor.getCode().split('\n');
    const blanks = lines.flatMap((l, i) => (l.includes('/*__*/') ? [i + 1] : []));
    this.editor.setMarks('blank', blanks);
  }

  private persist(): void {
    this.saved.pasteEvents = this.paste.count;
    if (this.saveTimer !== undefined) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => writeJson(this.deps.kv, this.stateKey, this.saved), 250);
  }

  // ─────────────────────────── 提示與骨架 ───────────────────────────

  private revealHint(tier: HintTier): void {
    this.saved.revealed[tier] = true;
    this.persist();
    this.hints.refresh();
  }

  private loadSkeleton(): void {
    const ok =
      this.editor.getCode() === this.saved.lastGood ||
      confirm('載入保底骨架會取代目前編輯器裡的程式。\n（之後可以按「還原上一個可執行版」或 Ctrl+Z 回來。）\n\n要載入嗎？');
    if (!ok) return;
    this.saved.usedSkeleton = true;
    this.persist();
    this.setLeftView('edit');
    this.editor.setCode(this.level.skeleton.code);
    this.editor.setMarks('blank', [this.level.skeleton.blankLine]);
    this.editor.scrollToLine(this.level.skeleton.blankLine);
    this.setStatus('warn', `已載入保底骨架：請把第 ${this.level.skeleton.blankLine} 行的空格 /*__*/ 填上，基本題全過可換 1 AP。`);
    this.hints.refresh();
    this.renderTests();
  }

  // ─────────────────────────── 測資 ───────────────────────────

  private renderTests(): void {
    const stale = this.report !== null && this.reportCode !== this.editor.getCode();
    renderTestsPanel(this.elTestsPane, this.level, { variantId: this.variantId, report: this.report, reportCode: this.reportCode, running: this.testsRunning, stale });
    this.tally.set(this.report);
    this.syncGhost();
  }

  private baseInfo(difficulty: Difficulty, code: string): BaseInfo {
    return { classId: this.classId ?? '', levelId: this.level.id, difficulty, code, pasteEvents: this.paste.count };
  }

  /** 自由練習與已結束的班級不送出任何東西（不呼叫 submit） */
  private enqueue(sub: Submission): void {
    this.gate(sub);
  }

  async runTests(): Promise<void> {
    if (this.testsRunning) return;
    const code = this.editor.getCode();
    const tooLong = codeTooLongMessage(code);
    if (tooLong) {
      this.setStatus('error', tooLong);
      return;
    }
    this.testsRunning = true;
    this.btnRunTests.disabled = true;
    setButtonLabel(this.btnRunTests, '執行中…');
    this.setRightTab('tests');
    this.renderTests();
    try {
      const report = await this.deps.engine.runTests({ level: this.rawLevel, code, usedSkeleton: this.saved.usedSkeleton, variantId: this.variantId });
      this.report = report;
      this.reportCode = code;
      this.testedCodeHash = sha256Hex(code);
      this.enqueue(buildTestsSubmission(this.baseInfo(this.saved.difficulty, code), report));
      const msg =
        report.actionPoints > 0
          ? `測資完成：換到 ${report.actionPoints} 點行動點，可以去「對戰」了。`
          : '這次沒有換到行動點。看看哪幾題沒過，修改後再執行一次。';
      this.setStatus(report.actionPoints > 0 ? 'ok' : 'warn', msg);
    } catch (e) {
      this.setStatus('error', `測資執行失敗：${e instanceof Error ? e.message : String(e)}。請再試一次，還是不行就舉手問老師。`);
    } finally {
      this.testsRunning = false;
      this.btnRunTests.disabled = false;
      setButtonLabel(this.btnRunTests, '執行測資', '領取虎符');
      this.renderTests();
      this.renderBattleMsg();
    }
  }

  // ─────────────────────────── 對戰 ───────────────────────────

  private renderBattleMsg(): void {
    const ap = this.report?.actionPoints ?? 0;
    this.elBattleMsg.className = `battle-msg ${ap > 0 ? '' : 'warn'}`;
    this.elBattleMsg.textContent = !this.report
      ? '先到「① 測資」按「執行測資」換行動點。'
      : ap === 0
        ? '目前沒有行動點（AP 0），單位不能行動。回去讓更多測資通過吧。'
        : `每回合 ${ap} 點行動點（AP）`;
    this.btnBattle.disabled = this.battleRunning || ap === 0;
    this.syncGhost();
  }

  // ─────────────────────────── 幽靈對戰／提交 AI（只有幽靈關卡） ───────────────────────────

  /** 目前這份測資報告的基本題結果；還沒跑過就是 0／0 */
  private basicResult(): { passed: number; total: number } {
    return { passed: this.report?.basicPassed ?? 0, total: this.report?.basicTotal ?? 0 };
  }

  private syncGhost(): void {
    if (!this.ghost || !this.editor) return;
    const basic = this.basicResult();
    const ctx = this.deps.context;
    this.ghost.update({
      mode: ctx.mode,
      archived: ctx.mode === 'class' && ctx.cls.archived,
      levelId: this.level.id,
      basicPassed: basic.passed,
      basicTotal: basic.total,
      actionPoints: this.report?.actionPoints ?? 0,
      currentCodeHash: sha256Hex(this.editor.getCode()),
      testedCodeHash: this.testedCodeHash,
      battling: this.battleRunning,
    });
  }

  /** 載入同學幽靈：自由練習沒有班級，絕不呼叫 listGhosts；自己的幽靈排除，程式碼只留在記憶體 */
  private async loadGhosts(): Promise<GhostEntry[]> {
    const classId = this.classId;
    if (!classId) throw new Error('自由練習沒有班級，沒有幽靈可以載入');
    const ghosts = await this.deps.storage.listGhosts(classId, this.level.id);
    return filterOtherGhosts(ghosts, this.alias);
  }

  /** 挑戰同學幽靈：固定 hard 鏡像戰場、挑戰者先手、對手 AP 與自己相同；打幽靈的對戰摘要帶 opponentCodeHash */
  private async challengeGhost(ghost: GhostEntry): Promise<void> {
    const ap = this.report?.actionPoints ?? 0;
    if (this.battleRunning || ap === 0) return;
    const code = this.editor.getCode();
    const tooLong = codeTooLongMessage(code);
    if (tooLong) {
      this.setStatus('error', tooLong);
      return;
    }
    this.battleRunning = true;
    setButtonLabel(this.btnBattle, '對戰中…');
    this.renderBattleMsg();
    try {
      const trace = await this.deps.engine.runBattle({
        level: this.rawLevel,
        difficulty: 'hard',
        code,
        actionPointsPerTurn: ap,
        seed: this.newSeed(),
        opponentCode: ghost.code,
        opponentActionPointsPerTurn: ap,
      });
      this.lastGhostBattle = trace;
      const queued = this.gate(buildBattleSubmission(this.baseInfo('hard', code), trace, { opponentCodeHash: ghost.codeHash }));
      this.showTrace('ghost', trace);
      const errStep = trace.steps.find((s) => s.kind === 'error');
      const tail = queued ? '' : '（這個班級已結束，這場對戰不會送出成績）';
      if (errStep && errStep.kind === 'error') {
        this.setStatus('error', translateError(errStep.raw, errStep.line, { code: trace.code, column: errStep.column }).text + tail);
      } else {
        const head = trace.result.outcome === 'win' ? '挑戰成功！' : trace.result.outcome === 'lose' ? '這次輸給幽靈了。' : '這場沒有分出勝負。';
        this.setStatus(trace.result.outcome === 'win' ? 'ok' : 'info', `${head}（鏡像戰場・你先手，對手 AP ${ap}）${trace.result.reason}。${tail}`);
      }
    } catch (e) {
      this.setStatus('error', `幽靈對戰執行失敗：${e instanceof Error ? e.message : String(e)}`);
    } finally {
      this.battleRunning = false;
      setButtonLabel(this.btnBattle, '開始對戰', '出陣');
      this.renderBattleMsg();
    }
  }

  /** 提交我的 AI 參戰：基本題全過、且目前程式就是測過的那份才行；走既有的提交佇列（kind: 'ai'） */
  private submitAi(): void {
    if (!this.ghost) return;
    this.syncGhost();
    const code = this.editor.getCode();
    const tooLong = codeTooLongMessage(code);
    if (tooLong) {
      this.ghost.setSubmitResult(tooLong);
      return;
    }
    const ctx = this.deps.context;
    const basic = this.basicResult();
    // 閘門與按鈕同一套規則（canSubmitAi），這裡再擋一次避免競態
    const ok = canSubmitAi({
      mode: ctx.mode,
      archived: ctx.mode === 'class' && ctx.cls.archived,
      levelId: this.level.id,
      basicPassed: basic.passed,
      basicTotal: basic.total,
      currentCodeHash: sha256Hex(code),
      testedCodeHash: this.testedCodeHash,
    });
    if (!ok) {
      this.ghost.setSubmitResult('現在還不能提交：請先執行測資，基本題全過後，用這一份程式提交。');
      return;
    }
    const queued = this.gate(buildAiSubmission(this.baseInfo('hard', code)));
    this.ghost.setSubmitResult(queued ? '已送出你的 AI（排入提交佇列）。之後改了程式，要重新執行測資、再提交才會更新。' : '這個班級已結束，沒有送出。');
    this.setStatus(queued ? 'ok' : 'info', queued ? '已提交我的 AI 參戰。' : '這個班級已結束，沒有送出。');
  }

  newSeed(): number {
    return Math.floor(Math.random() * 0x7fffffff);
  }

  async startBattle(): Promise<void> {
    const ap = this.report?.actionPoints ?? 0;
    if (this.battleRunning || ap === 0) return;
    const code = this.editor.getCode();
    const difficulty = this.saved.difficulty;
    this.battleRunning = true;
    setButtonLabel(this.btnBattle, '對戰中…');
    this.renderBattleMsg();
    try {
      const trace = await this.deps.engine.runBattle({ level: this.rawLevel, difficulty, code, actionPointsPerTurn: ap, seed: this.newSeed() });
      this.lastBattle = trace;
      this.enqueue(buildBattleSubmission(this.baseInfo(difficulty, code), trace));
      if (trace.result.outcome === 'win' && !this.saved.completed) {
        this.saved.completed = true;
        this.persist();
      }
      this.showTrace('battle', trace);
      const errStep = trace.steps.find((s) => s.kind === 'error');
      if (errStep && errStep.kind === 'error') {
        this.setStatus('error', translateError(errStep.raw, errStep.line, { code: trace.code, column: errStep.column }).text);
      } else {
        this.setStatus(trace.result.outcome === 'win' ? 'ok' : 'info', `對戰結束：${trace.result.reason}。拖曳時間軸看看每一步發生什麼事。`);
      }
    } catch (e) {
      this.setStatus('error', `對戰執行失敗：${e instanceof Error ? e.message : String(e)}`);
    } finally {
      this.battleRunning = false;
      setButtonLabel(this.btnBattle, '開始對戰', '出陣');
      this.renderBattleMsg();
      this.syncExitPanel();
    }
  }

  // ─────────────────────────── 重播 ───────────────────────────

  private showTrace(kind: TraceKind, trace: Trace): void {
    this.viewing = kind;
    this.exit.setSelection(null);
    this.replayCode.setCode(trace.code);
    this.replayCode.setMarks('selected', []);
    this.replayCode.setMarks('exec', []);
    this.replayer.setTrace(trace);
    this.setRightTab('battle');
    this.setLeftView('replay');
    // 窄螢幕：直接捲到棋盤（編輯器黏在上方，棋盤、時間軸和控制鈕剛好在它下面）
    this.revealRightPane(this.elRightPane.querySelector<HTMLElement>('.replay-stage') ?? this.elRightPane);
  }

  /** 窄螢幕是上下排列：重播開始、前往出場單時，把分頁區捲進畫面（桌面並排時不需要） */
  private revealRightPane(target: HTMLElement = this.elRightPane): void {
    if (typeof matchMedia !== 'function' || !matchMedia('(max-width: 1023.98px)').matches) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
  }

  private onTraceChange(): void {
    if (this.btnViewMine) {
      this.btnViewMine.hidden = this.lastBattle === null;
      this.btnViewSample.hidden = this.sampleTrace === null;
      this.btnViewGhost.hidden = this.lastGhostBattle === null;
      this.btnViewMine.classList.toggle('active', this.viewing === 'battle');
      this.btnViewSample.classList.toggle('active', this.viewing === 'sample');
      this.btnViewGhost.classList.toggle('active', this.viewing === 'ghost');
    }
    this.syncExitPanel();
  }

  private onFrame(frame: ReplayFrame, _model: ReplayModel): void {
    this.replayCode.setMarks('exec', frame.line !== null ? [frame.line] : []);
    if (frame.line !== null) this.replayCode.scrollToLine(frame.line);
  }

  /** 學生在重播程式碼點行號：跳到最近執行該行的那一步，並記成出場單的關鍵行 */
  private onReplayLineClick(line: number): void {
    const model = this.replayer.replayModel;
    const trace = this.replayer.trace;
    if (!model || !trace) return;
    const hit = model.nearestFrameOnLine(this.replayer.index, line);
    if (hit !== null) this.replayer.goto(hit);
    const frame = model.frame(hit ?? this.replayer.index);
    const stepSeq = frame.step?.seq ?? trace.steps[0]?.seq ?? 0;
    this.replayCode.setMarks('selected', [line]);
    if (this.viewing === 'ghost') {
      this.setStatus('info', `已跳到幽靈對戰中執行第 ${line} 行的步驟（幽靈對戰不計入出場單）。`);
      return;
    }
    this.exit.setSelection({
      line,
      stepSeq,
      lineText: this.replayCode.lineText(line),
      executed: executedLines(trace).has(line),
    });
    this.setStatus(
      'info',
      `已選第 ${line} 行當作出場單的關鍵行。`,
      h('button', {
        class: 'link-btn',
        type: 'button',
        text: '→ 前往填出場單',
        on: {
          click: () => {
            this.setRightTab('exit');
            this.revealRightPane();
          },
        },
      }),
    );
  }

  // ─────────────────────────── 出場單 ───────────────────────────

  private exitMode(): ExitMode {
    return this.saved.completed ? 'battle' : 'sample';
  }

  private syncExitPanel(): void {
    if (!this.exit) return;
    const mode = this.exitMode();
    this.exit.setMode(mode, this.viewing === mode && this.replayer.trace !== null);
  }

  private async goReplayForExit(): Promise<void> {
    const mode = this.exitMode();
    if (mode === 'battle') {
      if (!this.lastBattle) {
        this.setRightTab('tests');
        this.setStatus('warn', '還沒有對戰紀錄：先執行測資、再打一場對戰，才能回頭看重播。');
        return;
      }
      if (this.viewing !== 'battle') this.showTrace('battle', this.lastBattle);
      else {
        this.setRightTab('battle');
        this.setLeftView('replay');
      }
      this.setStatus('info', '在左邊的「重播程式碼」點一下行號，選出最關鍵的那一行。');
      return;
    }
    // 診斷範例：用 sampleBug 的重現參數跑出同一份 trace
    const sb = this.level.sampleBug;
    if (!this.sampleTrace) {
      try {
        this.sampleTrace = await this.deps.engine.runBattle({
          level: this.rawLevel,
          difficulty: sb.difficulty,
          code: sb.code,
          actionPointsPerTurn: sb.actionPointsPerTurn,
          seed: sb.seed,
        });
      } catch (e) {
        this.setStatus('error', `範例載入失敗：${e instanceof Error ? e.message : String(e)}`);
        return;
      }
    }
    if (this.viewing !== 'sample') this.showTrace('sample', this.sampleTrace);
    else {
      this.setRightTab('battle');
      this.setLeftView('replay');
    }
    this.setStatus('info', '這是一段有 bug 的範例。播放重播，在左邊點一下你覺得出錯的那一行行號。');
  }

  private submitExit(d: { line: number; stepSeq: number; reason: ExitTicketReason; note: string }): void {
    const mode = this.exitMode();
    const trace = mode === 'battle' ? this.lastBattle : this.sampleTrace;
    if (!trace || this.viewing !== mode) {
      this.exit.fail('請先按「前往重播」，在重播裡選行號再送出。');
      return;
    }
    const ticket = buildExitTicket({
      level: this.level,
      trace,
      line: d.line,
      stepSeq: d.stepSeq,
      reason: d.reason,
      note: d.note,
      diagnosedSample: mode === 'sample',
    });
    const codeForSubmission = trace.code;
    const tooLong = codeTooLongMessage(codeForSubmission);
    if (tooLong) {
      this.exit.fail(tooLong);
      return;
    }
    if (!this.canSubmit) {
      const why = this.deps.context.mode === 'free' ? '自由練習不記錄，出場單沒有送出。' : '這個班級已結束，出場單沒有送出。';
      this.exit.setSubmitResult(why);
      this.setStatus('info', why);
      return;
    }
    this.enqueue(buildExitTicketSubmission(this.baseInfo(trace.difficulty, codeForSubmission), ticket));
    this.exit.setSubmitResult('出場單已送出，謝謝！');
    this.setStatus('ok', '出場單已送出。');
  }

  dispose(): void {
    // 切換關卡前，把還沒存的程式寫進去
    if (this.saveTimer !== undefined) {
      clearTimeout(this.saveTimer);
      this.saveTimer = undefined;
      writeJson(this.deps.kv, this.stateKey, this.saved);
    }
    if (this.checkTimer !== undefined) clearTimeout(this.checkTimer);
    this.checkVersion += 1;
    this.unsubEngine?.();
    this.unsubQueue?.();
    if (this.tickTimer !== undefined) clearInterval(this.tickTimer);
    this.replayer?.dispose();
    this.tally.dispose();
    this.deps.root.classList.remove('is-workbench');
  }

  /** 開發模式除錯用 */
  get debug(): { queue: SubmitQueue } {
    return { queue: this.deps.queue };
  }
}
