/**
 * 老師頁（以「班」為範圍）：
 *   ① 我的班級：開新班（取得加入代碼，可複製）、重設代碼、封存／解除封存；
 *   ② 選一個班，下面所有功能都只作用在這個班：
 *      標準解開放（每關一個開關，可直接查看標準解）、批次結算、匯出成績 CSV、排行榜。
 * 老師頁只顯示匿名代號與人數，不顯示任何學生的 email（CSV 匯出檔裡才有，由老師下載到自己電腦）。
 */

import type { BatchResultRow, ClassAIEntry, ClassInfo, Difficulty, Engine, PublicLevel, StorageApi } from '@pt/contracts';
import { batchDifficultyOnLevelChange, isGhostLevel } from '../ghost/ghost-levels';
import { LeaderboardPanel } from '../panels/leaderboard-panel';
import { describeError } from '../storage/rpc-error';
import { accountBar } from '../ui/account-bar';
import { copyText } from '../ui/clipboard';
import { h, setChildren } from '../ui/dom';
import { levelOptionNodes } from '../ui/level-options';
import { sortClasses } from '../ui/join-messages';
import { readJson, writeJson, type KeyValueStore } from '../util/kv';
import {
  expectedBattleCount,
  runBatch,
  submitBatchRows,
  summarizeRows,
  type BatchProgress,
} from './batch';
import { downloadCsv, gradesFileName } from './csv-download';
import { loadSolution } from './solution-view';

export interface TeacherPageDeps {
  root: HTMLElement;
  storage: StorageApi;
  engine: Engine;
  levels: PublicLevel[];
  /** 已依帳號分開的本機儲存 */
  kv: KeyValueStore;
  /** 目前的班級清單（myRole === 'teacher' 的才是自己開的班） */
  getClasses: () => ClassInfo[];
  /** 重新讀取班級清單（開班、重設代碼之後）；回傳最新清單 */
  refreshClasses: () => Promise<ClassInfo[]>;
  account: { displayName: string; onSignOut: () => void };
  /** 回首頁 */
  onBack: () => void;
}

const KV_KEY = 'pt.teacher.v1';

interface Remembered {
  classId?: string;
  levelId?: string;
  difficulty?: Difficulty;
  ap?: number;
}

/** 這一批尚未成功回寫的結果；「重新送出」會原封不動重送（同一個 batchId，伺服器去重） */
interface PendingBatch {
  batchId: string;
  rows: BatchResultRow[];
}

type MsgKind = 'ok' | 'error' | 'info';

function setMsgEl(el: HTMLElement, kind: MsgKind, text: string): void {
  el.className = `teacher-msg msg-${kind}`;
  el.textContent = text;
}

export class TeacherPage {
  private readonly saved: Remembered;
  private classes: ClassInfo[] = [];
  private selectedClassId = '';
  private released = new Set<string>();
  private releasedLoaded = false;
  private openSolutionFor: string | null = null;
  /** 只放成功取得的標準解；失敗不進這裡，才能重試 */
  private solutionCache = new Map<string, string>();
  /** 取得失敗的訊息（只顯示，不當成標準解快取） */
  private solutionErrors = new Map<string, string>();
  private ais: ClassAIEntry[] = [];
  private aisFor = ''; // 載入 AI 時的「班級|關卡」，選擇改了就要重新載入
  private pending: PendingBatch | null = null;
  private busy = false;
  private cancelRequested = false;
  private lastCsv = '';
  private lastNewClass: ClassInfo | null = null;

  // 班級區
  private readonly inNewClass = h('input', { class: 'input', type: 'text', maxLength: 40, placeholder: '例如 高一 3 班（一）', attrs: { 'aria-label': '新班級名稱' } });
  private readonly btnCreate = h('button', { class: 'btn btn-primary', type: 'button', text: '開新班', dataset: { action: 'create-class' }, on: { click: () => void this.createClass() } });
  private readonly elClassMsg = h('div', { class: 'teacher-msg' });
  private readonly elClassList = h('div', { class: 'teacher-class-list' });
  private readonly selClass = h('select', { class: 'select', attrs: { 'aria-label': '目前班級' } });

  // 班級範圍的功能區
  private readonly elScoped = h('div', { class: 'teacher-scoped' });
  private readonly elSolutionList = h('div', { class: 'solution-list' });
  private readonly elSolutionMsg = h('div', { class: 'teacher-msg' });
  private readonly selLevel = h('select', { class: 'select', attrs: { 'aria-label': '批次結算的關卡' } });
  private readonly selDifficulty = h(
    'select',
    { class: 'select' },
    h('option', { value: 'normal', text: '一般' }),
    h('option', { value: 'hard', text: '困難（有暴擊）' }),
  );
  private readonly inAp = h('input', { class: 'input input-num', type: 'number', min: 1, max: 4, step: 1, value: '3' });
  private readonly btnLoad = h('button', { class: 'btn', type: 'button', text: '① 載入全班 AI', on: { click: () => void this.loadAIs() } });
  private readonly btnRun = h('button', { class: 'btn btn-primary', type: 'button', text: '② 開始批次結算', on: { click: () => void this.runAll() } });
  private readonly btnCancel = h('button', { class: 'btn', type: 'button', text: '停止', attrs: { hidden: '' }, on: { click: () => { this.cancelRequested = true; } } });
  private readonly btnResend = h('button', { class: 'btn btn-warn', type: 'button', text: '重新送出結果', attrs: { hidden: '' }, on: { click: () => void this.resend() } });
  private readonly btnCsv = h('button', { class: 'btn btn-primary', type: 'button', text: '匯出成績 CSV', dataset: { action: 'export-csv' }, on: { click: () => void this.exportCsv() } });
  private readonly btnCopyCsv = h('button', { class: 'btn', type: 'button', text: '複製 CSV 內容', attrs: { hidden: '' }, on: { click: () => void this.copyCsv() } });
  private readonly elAiList = h('div', { class: 'teacher-ai-list' });
  private readonly elProgress = h('div', { class: 'progress', attrs: { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0' } }, h('div', { class: 'progress-fill' }));
  private readonly elProgressText = h('div', { class: 'progress-text muted', text: '尚未開始' });
  private readonly elSummary = h('div', { class: 'teacher-summary' });
  private readonly elCsvMsg = h('div', { class: 'teacher-msg' });
  private readonly elMsg = h('div', { class: 'teacher-msg' });
  private readonly leaderboard: LeaderboardPanel;

  constructor(private readonly deps: TeacherPageDeps) {
    this.saved = readJson<Remembered>(deps.kv, KV_KEY, {});
    this.leaderboard = new LeaderboardPanel({
      title: '班級排行榜（老師檢視）',
      myAlias: '',
      load: () => this.deps.storage.leaderboard(this.classId()),
    });
  }

  private classId(): string {
    return this.selectedClassId;
  }

  private current(): ClassInfo | undefined {
    return this.classes.find((c) => c.classId === this.selectedClassId);
  }

  private level(): PublicLevel {
    return this.deps.levels.find((l) => l.id === this.selLevel.value) ?? (this.deps.levels[0] as PublicLevel);
  }

  private difficulty(): Difficulty {
    return this.selDifficulty.value === 'hard' ? 'hard' : 'normal';
  }

  private ap(): number {
    const n = Math.floor(Number(this.inAp.value));
    return Number.isFinite(n) ? Math.min(Math.max(n, 1), 4) : 3;
  }

  // ─────────────────────────── 畫面 ───────────────────────────

  start(): void {
    const { root, levels } = this.deps;
    for (const node of levelOptionNodes(levels, (l) => `第 ${l.unit} 關・${l.title}`)) this.selLevel.appendChild(node);
    if (this.saved.levelId && levels.some((l) => l.id === this.saved.levelId)) this.selLevel.value = this.saved.levelId;
    this.selDifficulty.value = this.saved.difficulty === 'hard' || (this.saved.difficulty === undefined && isGhostLevel(this.selLevel.value)) ? 'hard' : 'normal';
    this.inAp.value = String(this.saved.ap ?? 3);

    this.selClass.addEventListener('change', () => {
      this.selectedClassId = this.selClass.value;
      this.onClassChanged();
    });
    this.selLevel.addEventListener('change', () => {
      // 幽靈關卡（U8／U15／U16）的批次結算用 1v1 鏡像的 hard 戰場；切到這些關預設 hard，老師仍可手動改
      this.selDifficulty.value = batchDifficultyOnLevelChange(this.selLevel.value, this.difficulty());
      this.remember();
      this.invalidateAIs();
    });
    this.selDifficulty.addEventListener('change', () => this.remember());
    this.inAp.addEventListener('change', () => this.remember());
    this.inNewClass.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') void this.createClass();
    });

    const header = h(
      'header',
      { class: 'app-header' },
      h('div', { class: 'brand' }, h('strong', { class: 'brand-name', text: '戰棋程式課' }), h('span', { class: 'brand-sub', text: '老師管理' })),
      h('div', { class: 'level-title' }),
      h('div', { class: 'header-chips' }, h('button', { class: 'btn btn-sm', type: 'button', text: '← 回首頁', dataset: { action: 'home' }, on: { click: () => this.deps.onBack() } }), accountBar(this.deps.account)),
    );

    const card = (title: string, ...kids: Array<Node | null>) => h('section', { class: 'card' }, h('h2', { class: 'card-title', text: title }), ...kids);
    const field = (label: string, el: HTMLElement) => h('label', { class: 'field' }, h('span', { class: 'field-label', text: label }), el);

    setChildren(
      this.elScoped,
      card(
        '標準解開放',
        h('p', { class: 'muted', text: '標準解只存在後端。打開開關，這個班的學生才能在「提示」分頁取得那一關的標準解（缺課補看用）；你自己隨時可以查看。' }),
        this.elSolutionList,
        this.elSolutionMsg,
      ),
      card(
        '批次結算',
        h('p', { class: 'muted', text: '把全班最新交出的 AI 兩兩對戰，結果回寫儲存層，並可匯出成績。對戰在這台電腦的瀏覽器裡執行，不需要學生在線。' }),
        h('div', { class: 'field-row' }, field('關卡', this.selLevel), field('難度', this.selDifficulty), field('每回合行動點', this.inAp)),
        h('div', { class: 'action-row' }, this.btnLoad, this.btnRun, this.btnCancel, this.btnResend),
        this.elMsg,
        this.elAiList,
        h('div', { class: 'progress-wrap' }, this.elProgress, this.elProgressText),
        this.elSummary,
      ),
      card(
        '匯出成績',
        h('p', { class: 'muted', text: '下載這個班的成績 CSV（每位學生每關一列，含 email 與匿名代號），可直接用 Excel 或 Google 試算表開啟。檔案只會存到你的電腦。' }),
        h('div', { class: 'action-row' }, this.btnCsv, this.btnCopyCsv),
        this.elCsvMsg,
      ),
      card('排行榜', this.leaderboard.el),
    );

    const page = h(
      'main',
      { class: 'teacher-page' },
      card(
        '我的班級',
        h('p', { class: 'muted', text: '開新班後會得到一組 6 碼加入代碼，把代碼給學生，學生在首頁輸入就能加入。代碼外流時可以重設，舊代碼立刻失效。' }),
        h('div', { class: 'action-row' }, this.inNewClass, this.btnCreate),
        this.elClassMsg,
        this.elClassList,
      ),
      card('目前要管理的班級', h('div', { class: 'action-row' }, this.selClass)),
      this.elScoped,
    );

    setChildren(root, header, page);
    this.setClasses(this.deps.getClasses());
    // 進頁面時重新讀一次（別台電腦開的班、剛換過代碼）
    void this.deps
      .refreshClasses()
      .then((cs) => this.setClasses(cs))
      .catch(() => undefined);
    this.setProgress(0, 1, '尚未開始');
  }

  private remember(): void {
    writeJson(this.deps.kv, KV_KEY, {
      classId: this.selectedClassId,
      levelId: this.selLevel.value,
      difficulty: this.difficulty(),
      ap: this.ap(),
    } satisfies Remembered);
  }

  private setProgress(done: number, total: number, text: string): void {
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    const fill = this.elProgress.firstElementChild as HTMLElement;
    fill.style.width = `${pct}%`;
    this.elProgress.setAttribute('aria-valuenow', String(pct));
    this.elProgressText.textContent = text;
  }

  private syncButtons(): void {
    const enough = this.ais.length >= 2;
    this.btnLoad.disabled = this.busy;
    this.btnRun.disabled = this.busy || !enough;
    this.btnCsv.disabled = this.busy;
    this.selLevel.disabled = this.busy;
    this.selClass.disabled = this.busy;
    this.selDifficulty.disabled = this.busy;
    this.inAp.disabled = this.busy;
    this.btnCancel.hidden = !this.busy;
    this.btnResend.hidden = this.busy || this.pending === null;
  }

  // ─────────────────────────── ① 班級 ───────────────────────────

  /** 只看自己開的班 */
  private setClasses(all: ClassInfo[]): void {
    this.classes = sortClasses(all.filter((c) => c.myRole === 'teacher'));
    const stillThere = this.classes.some((c) => c.classId === this.selectedClassId);
    if (!stillThere) {
      const remembered = this.saved.classId && this.classes.some((c) => c.classId === this.saved.classId) ? this.saved.classId : '';
      this.selectedClassId = remembered || (this.classes.find((c) => !c.archived) ?? this.classes[0])?.classId || '';
      this.onClassChanged(false);
    }
    this.renderClassList();
    setChildren(
      this.selClass,
      ...this.classes.map((c) => h('option', { value: c.classId, text: `${c.name}${c.archived ? '（已結束）' : ''}` })),
    );
    this.selClass.value = this.selectedClassId;
    this.elScoped.hidden = this.classes.length === 0;
    this.selClass.disabled = this.classes.length === 0;
  }

  private onClassChanged(render = true): void {
    this.remember();
    this.released = new Set();
    this.releasedLoaded = false;
    this.openSolutionFor = null;
    this.solutionCache = new Map();
    this.solutionErrors = new Map();
    this.invalidateAIs();
    this.elCsvMsg.textContent = '';
    this.elCsvMsg.className = 'teacher-msg';
    this.lastCsv = '';
    this.btnCopyCsv.hidden = true;
    this.leaderboard.setSource(() => this.deps.storage.leaderboard(this.classId()));
    if (render) {
      this.renderClassList();
      this.selClass.value = this.selectedClassId;
    }
    if (this.selectedClassId) void this.loadReleased();
    else this.renderSolutions();
  }

  private invalidateAIs(): void {
    this.ais = [];
    this.pending = null;
    this.aisFor = '';
    setChildren(this.elAiList);
    this.syncButtons();
  }

  private renderClassList(): void {
    if (this.classes.length === 0) {
      setChildren(this.elClassList, h('p', { class: 'muted', text: '你還沒有開班。在上面輸入班級名稱，按「開新班」。' }));
      return;
    }
    const rows = this.classes.map((c) => {
      const isNew = this.lastNewClass?.classId === c.classId;
      return h(
        'tr',
        { class: `${c.classId === this.selectedClassId ? 'lb-mine' : ''}`, dataset: { classId: c.classId } },
        h('td', { class: 'cell-name', dataset: { label: '班級' } }, c.name, c.archived ? h('span', { class: 'badge badge-ended', text: '已結束' }) : null, isNew ? h('span', { class: 'badge', text: '新' }) : null),
        h(
          'td',
          { dataset: { label: '加入代碼' } },
          h('code', { class: 'join-code', dataset: { role: 'join-code' }, text: c.joinCode ?? '—' }),
          ' ',
          c.joinCode ? h('button', { class: 'btn btn-sm', type: 'button', text: '複製', dataset: { action: 'copy-code' }, on: { click: () => void this.copyCode(c) } }) : null,
        ),
        h('td', { class: 'num', dataset: { label: '學生人數' }, text: `${c.memberCount ?? 0} / ${c.capacity ?? '—'}` }),
        h(
          'td',
          { class: 'cell-actions', dataset: { label: '操作' } },
          c.classId === this.selectedClassId ? h('span', { class: 'muted', text: '管理中' }) : h('button', { class: 'btn btn-sm', type: 'button', text: '管理這班', on: { click: () => this.selectClass(c.classId) } }),
          ' ',
          h('button', { class: 'btn btn-sm', type: 'button', text: '重設代碼', title: '舊代碼立刻失效', dataset: { action: 'reset-code' }, on: { click: () => void this.resetCode(c) } }),
          ' ',
          h('button', { class: 'btn btn-sm', type: 'button', text: c.archived ? '解除封存' : '封存', title: c.archived ? '重新開放加入與提交' : '學期結束時封存：不能再加入、不能再提交', dataset: { action: 'toggle-archive' }, on: { click: () => void this.toggleArchive(c) } }),
        ),
      );
    });
    setChildren(
      this.elClassList,
      h(
        'table',
        { class: 'lb-table table-cards' },
        h('thead', {}, h('tr', {}, ...['班級', '加入代碼', '學生人數', '操作'].map((t) => h('th', { text: t })))),
        h('tbody', {}, ...rows),
      ),
    );
  }

  private selectClass(classId: string): void {
    this.selectedClassId = classId;
    this.onClassChanged();
  }

  private async copyCode(c: ClassInfo): Promise<void> {
    if (!c.joinCode) return;
    const ok = await copyText(c.joinCode);
    setMsgEl(this.elClassMsg, ok ? 'ok' : 'error', ok ? `已複製「${c.name}」的加入代碼 ${c.joinCode}。` : '瀏覽器不讓我複製，請直接選取代碼。');
  }

  private replaceClass(next: ClassInfo): void {
    const others = this.classes.filter((c) => c.classId !== next.classId);
    this.setClasses([...others, next]);
  }

  private async createClass(): Promise<void> {
    const name = this.inNewClass.value.trim();
    if (name === '') {
      setMsgEl(this.elClassMsg, 'error', '請先輸入班級名稱。');
      return;
    }
    this.btnCreate.disabled = true;
    setMsgEl(this.elClassMsg, 'info', '建立中…');
    try {
      const cls = await this.deps.storage.createClass(name);
      this.lastNewClass = cls;
      this.inNewClass.value = '';
      this.selectedClassId = cls.classId;
      this.replaceClass(cls);
      this.onClassChanged();
      setMsgEl(this.elClassMsg, 'ok', `已建立「${cls.name}」。加入代碼：${cls.joinCode ?? '（讀取失敗，請重新整理）'}，請給學生。`);
      void this.deps.refreshClasses().then((cs) => this.setClasses(cs), () => undefined);
    } catch (e) {
      setMsgEl(this.elClassMsg, 'error', `開班失敗：${describeError(e)}`);
    } finally {
      this.btnCreate.disabled = false;
    }
  }

  private async resetCode(c: ClassInfo): Promise<void> {
    if (!confirm(`要重設「${c.name}」的加入代碼嗎？\n舊代碼會立刻失效，已經加入的學生不受影響。`)) return;
    try {
      const next = await this.deps.storage.resetJoinCode(c.classId);
      this.replaceClass(next);
      setMsgEl(this.elClassMsg, 'ok', `「${next.name}」的新加入代碼：${next.joinCode ?? ''}`);
    } catch (e) {
      setMsgEl(this.elClassMsg, 'error', `重設失敗：${describeError(e)}`);
    }
  }

  private async toggleArchive(c: ClassInfo): Promise<void> {
    const to = !c.archived;
    if (to && !confirm(`要封存「${c.name}」嗎？\n封存後學生不能再加入，也不能再提交成績（排行榜、匯出與標準解仍可查看）。可以隨時解除封存。`)) return;
    try {
      const next = await this.deps.storage.setClassArchived(c.classId, to);
      this.replaceClass(next);
      setMsgEl(this.elClassMsg, 'ok', to ? `已封存「${next.name}」。` : `已解除封存「${next.name}」。`);
    } catch (e) {
      setMsgEl(this.elClassMsg, 'error', `操作失敗：${describeError(e)}`);
    }
  }

  // ─────────────────────────── ② 標準解開放 ───────────────────────────

  private async loadReleased(): Promise<void> {
    const classId = this.classId();
    if (!classId) return;
    this.renderSolutions();
    try {
      const ids = await this.deps.storage.listReleasedSolutions(classId);
      if (classId !== this.classId()) return;
      this.released = new Set(ids);
      this.releasedLoaded = true;
      setMsgEl(this.elSolutionMsg, 'info', '');
    } catch (e) {
      if (classId !== this.classId()) return;
      setMsgEl(this.elSolutionMsg, 'error', `讀取開放狀態失敗：${describeError(e)}`);
    }
    this.renderSolutions();
  }

  private renderSolutions(): void {
    const classId = this.classId();
    const rows = this.deps.levels.map((l) => {
      const on = this.released.has(l.id);
      const toggle = h('input', {
        type: 'checkbox',
        checked: on,
        disabled: !this.releasedLoaded,
        dataset: { levelId: l.id, role: 'release-toggle' },
        attrs: { 'aria-label': `開放第 ${l.unit} 關標準解` },
        on: { change: () => void this.toggleRelease(l, toggle.checked, toggle) },
      });
      const open = this.openSolutionFor === l.id;
      return h(
        'div',
        { class: 'solution-row', dataset: { levelId: l.id } },
        h(
          'div',
          { class: 'solution-row-head' },
          h('label', { class: 'solution-toggle' }, toggle, h('span', { text: ` 第 ${l.unit} 關・${l.title}` })),
          h('span', { class: `badge ${on ? 'badge-on' : ''}`, text: on ? '已開放給學生' : '未開放' }),
          h('button', { class: 'btn btn-sm', type: 'button', text: open ? '收起標準解' : '查看標準解', dataset: { action: 'view-solution' }, on: { click: () => void this.toggleView(l) } }),
        ),
        open ? this.solutionBody(l.id) : null,
      );
    });
    setChildren(this.elSolutionList, ...(classId ? rows : []));
  }

  private solutionBody(levelId: string): HTMLElement {
    const code = this.solutionCache.get(levelId);
    if (code === undefined) {
      const err = this.solutionErrors.get(levelId);
      if (err === undefined) return h('p', { class: 'muted', text: '載入中…' });
      const level = this.deps.levels.find((x) => x.id === levelId);
      return h(
        'div',
        { class: 'solution-body' },
        h('p', { class: 'warn', text: err }),
        level ? h('button', { class: 'btn btn-sm', type: 'button', text: '重試', dataset: { action: 'retry-solution' }, on: { click: () => void this.fetchSolution(level) } }) : null,
      );
    }
    return h(
      'div',
      { class: 'solution-body' },
      h('pre', { class: 'hint-code', dataset: { solution: 'code' }, text: code }),
      h('button', { class: 'btn btn-sm', type: 'button', text: '複製', on: { click: () => void copyText(code) } }),
    );
  }

  private async toggleRelease(l: PublicLevel, released: boolean, box: HTMLInputElement): Promise<void> {
    const classId = this.classId();
    box.disabled = true;
    try {
      await this.deps.storage.setSolutionReleased(classId, l.id, released);
      if (released) this.released.add(l.id);
      else this.released.delete(l.id);
      setMsgEl(this.elSolutionMsg, 'ok', `第 ${l.unit} 關標準解已${released ? '開放' : '關閉'}。`);
    } catch (e) {
      setMsgEl(this.elSolutionMsg, 'error', `設定失敗：${describeError(e)}`);
    }
    this.renderSolutions();
  }

  private async toggleView(l: PublicLevel): Promise<void> {
    if (this.openSolutionFor === l.id) {
      this.openSolutionFor = null;
      this.renderSolutions();
      return;
    }
    this.openSolutionFor = l.id;
    if (this.solutionCache.has(l.id)) {
      this.renderSolutions();
      return;
    }
    await this.fetchSolution(l);
  }

  private async fetchSolution(l: PublicLevel): Promise<void> {
    const classId = this.classId();
    this.solutionErrors.delete(l.id);
    this.renderSolutions();
    const res = await loadSolution(this.deps.storage, classId, l.id);
    if (classId !== this.classId()) return; // 等待期間換了班
    if (res.ok) this.solutionCache.set(l.id, res.code);
    else this.solutionErrors.set(l.id, res.message); // 失敗不寫快取，之後才能重試
    this.renderSolutions();
  }

  // ─────────────────────────── ③ 載入 AI ───────────────────────────

  private async loadAIs(): Promise<void> {
    const classId = this.classId();
    if (classId === '') {
      setMsgEl(this.elMsg, 'error', '請先開班或選一個班級。');
      return;
    }
    this.busy = true;
    this.syncButtons();
    setMsgEl(this.elMsg, 'info', '載入中…');
    try {
      const ais = await this.deps.storage.listClassAIs(classId, this.level().id);
      this.ais = ais;
      this.aisFor = `${classId}|${this.level().id}`;
      this.pending = null;
      this.renderAIs();
      const n = ais.length;
      setMsgEl(
        this.elMsg,
        n >= 2 ? 'ok' : 'info',
        n === 0
          ? '這個班級在這一關還沒有學生交出 AI。'
          : n === 1
            ? '只有 1 份 AI，至少要 2 份才能對戰。'
            : `找到 ${n} 份 AI，兩兩對戰共 ${expectedBattleCount(n)} 場。`,
      );
    } catch (e) {
      this.ais = [];
      this.aisFor = '';
      setChildren(this.elAiList);
      setMsgEl(this.elMsg, 'error', `載入失敗：${describeError(e)}`);
    } finally {
      this.busy = false;
      this.syncButtons();
    }
  }

  private renderAIs(): void {
    if (this.ais.length === 0) {
      setChildren(this.elAiList);
      return;
    }
    const rows = this.ais.map((a) =>
      h('tr', {}, h('td', { text: a.alias }), h('td', { class: 'mono', text: a.codeHash.slice(0, 8) }), h('td', { text: formatTime(a.submittedAt) })),
    );
    setChildren(
      this.elAiList,
      h(
        'table',
        { class: 'lb-table' },
        h('thead', {}, h('tr', {}, h('th', { text: '匿名代號' }), h('th', { text: '程式碼指紋' }), h('th', { text: '最後交出' }))),
        h('tbody', {}, ...rows),
      ),
    );
  }

  // ─────────────────────────── ④ 批次結算 ───────────────────────────

  private async runAll(): Promise<void> {
    if (this.busy || this.ais.length < 2) return;
    const classId = this.classId();
    this.busy = true;
    this.cancelRequested = false;
    this.pending = null;
    setChildren(this.elSummary);
    this.syncButtons();
    setMsgEl(this.elMsg, 'info', '對戰中…請不要關閉這個分頁。');
    try {
      const total = expectedBattleCount(this.ais.length);
      this.setProgress(0, total, `準備對戰（共 ${total} 場）`);
      const run = await runBatch({
        engine: this.deps.engine,
        level: this.level(),
        classId,
        difficulty: this.difficulty(),
        actionPointsPerTurn: this.ap(),
        ais: this.ais,
        shouldCancel: () => this.cancelRequested,
        onProgress: (p) => this.onBattleProgress(p),
      });
      if (run.cancelled) {
        setMsgEl(this.elMsg, 'info', `已停止，沒有回寫任何結果（已完成 ${run.rows.length} 場）。`);
        return;
      }
      if (run.rows.length === 0) {
        setMsgEl(this.elMsg, 'error', '沒有任何一場對戰成功，沒有結果可以回寫。');
        return;
      }
      const pending: PendingBatch = { batchId: run.batchId, rows: run.rows };
      const warn = run.failures.length > 0 ? `（另有 ${run.failures.length} 場執行失敗，未計入）` : '';
      this.renderSummary(run.rows, run.batchId, warn);
      await this.send(pending);
    } catch (e) {
      setMsgEl(this.elMsg, 'error', `批次結算失敗：${describeError(e)}`);
    } finally {
      this.busy = false;
      this.syncButtons();
    }
  }

  private onBattleProgress(p: BatchProgress): void {
    const who = p.current ? `　${p.current.player} vs ${p.current.opponent}` : '';
    this.setProgress(p.done, p.total, `對戰中 ${p.done} / ${p.total} 場${who}`);
  }

  private renderSummary(rows: BatchResultRow[], batchId: string, extra: string): void {
    const s = summarizeRows(rows);
    setChildren(
      this.elSummary,
      h('p', { text: `共 ${s.battles} 場：玩家方 ${s.wins} 勝、${s.losses} 負、${s.draws} 和${s.crashed > 0 ? `（其中 ${s.crashed} 場是程式出錯或超時）` : ''}${extra}` }),
      h('p', { class: 'muted mono', text: `批次代號 ${batchId}` }),
    );
  }

  private async send(batch: PendingBatch): Promise<void> {
    setMsgEl(this.elMsg, 'info', '回寫結果中…');
    const res = await submitBatchRows({
      storage: this.deps.storage,
      rows: batch.rows,
      onProgress: (sent, total) => this.setProgress(sent, total, `回寫結果 ${sent} / ${total} 列`),
    });
    if (res.ok) {
      this.pending = null;
      this.setProgress(1, 1, `完成：已回寫 ${res.sentRows} 列`);
      setMsgEl(this.elMsg, 'ok', `批次結算完成，已回寫 ${res.sentRows} 列。可以到下方「排行榜」看結果，或匯出成績。`);
      void this.leaderboard.refresh();
    } else {
      this.pending = batch;
      setMsgEl(this.elMsg, 'error', `結果還沒有寫進去（已寫 ${res.sentRows} / ${batch.rows.length} 列）：${res.error ?? '未知原因'}${res.authExpired ? ' 重新登入後，按「重新送出結果」。' : ' 按「重新送出結果」再試，不會重複計算。'}`);
    }
  }

  private async resend(): Promise<void> {
    const batch = this.pending;
    if (!batch || this.busy) return;
    this.busy = true;
    this.syncButtons();
    try {
      await this.send(batch);
    } finally {
      this.busy = false;
      this.syncButtons();
    }
  }

  // ─────────────────────────── ⑤ 匯出 CSV ───────────────────────────

  private async exportCsv(): Promise<void> {
    const classId = this.classId();
    if (classId === '') {
      setMsgEl(this.elCsvMsg, 'error', '請先開班或選一個班級。');
      return;
    }
    this.busy = true;
    this.syncButtons();
    setMsgEl(this.elCsvMsg, 'info', '產生成績中…');
    try {
      const csv = await this.deps.storage.exportGradesCsv(classId);
      const name = gradesFileName(this.current()?.name ?? classId);
      const started = downloadCsv(name, csv);
      this.lastCsv = csv;
      this.btnCopyCsv.hidden = false;
      const lines = csv.split('\n').filter((l) => l.trim() !== '').length;
      setMsgEl(
        this.elCsvMsg,
        started ? 'ok' : 'error',
        started
          ? `已產生 ${name}（${Math.max(lines - 1, 0)} 筆資料）。如果瀏覽器沒有開始下載，按「複製 CSV 內容」貼到試算表。`
          : '瀏覽器擋住了下載，請按「複製 CSV 內容」貼到試算表。',
      );
    } catch (e) {
      setMsgEl(this.elCsvMsg, 'error', `匯出失敗：${describeError(e)}`);
    } finally {
      this.busy = false;
      this.syncButtons();
    }
  }

  private async copyCsv(): Promise<void> {
    if (this.lastCsv === '') return;
    const ok = await copyText(this.lastCsv);
    setMsgEl(this.elCsvMsg, ok ? 'ok' : 'error', ok ? '已複製 CSV 內容，貼到試算表即可。' : '瀏覽器不讓我複製，請改用下載。');
  }
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
