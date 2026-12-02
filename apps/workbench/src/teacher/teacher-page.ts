/**
 * 老師批次結算頁：選班級與關卡 → 載入全班 AI → 在瀏覽器兩兩對戰 → 回寫結果 → 匯出成績 CSV。
 * 邏輯在 batch.ts／csv-download.ts，這裡只負責畫面與串接。
 */

import type { BatchResultRow, ClassAIEntry, Difficulty, Engine, Level, StorageApi } from '@pt/contracts';
import { LeaderboardPanel } from '../panels/leaderboard-panel';
import { h, setChildren } from '../ui/dom';
import { readJson, writeJson, type KeyValueStore } from '../util/kv';
import {
  expectedBattleCount,
  runBatch,
  submitBatchRows,
  summarizeRows,
  type BatchProgress,
} from './batch';
import { downloadCsv, gradesFileName } from './csv-download';

export interface TeacherPageDeps {
  root: HTMLElement;
  storage: StorageApi;
  engine: Engine;
  levels: Level[];
  kv: KeyValueStore;
  /** whoami 回傳的班級，當作預設值 */
  defaultClassId: string;
  alias: string;
  /** 回學生工作台；沒給就不顯示按鈕 */
  onBack?: () => void;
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

export class TeacherPage {
  private readonly saved: Remembered;
  private ais: ClassAIEntry[] = [];
  private aisFor = ''; // 載入 AI 時的「班級|關卡」，輸入改了就要重新載入
  private pending: PendingBatch | null = null;
  private busy = false;
  private cancelRequested = false;

  private readonly inClass = h('input', { class: 'input', type: 'text', placeholder: '例如 101', maxLength: 40 });
  private readonly selLevel = h('select', { class: 'select' });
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
  private readonly btnCsv = h('button', { class: 'btn btn-primary', type: 'button', text: '匯出成績 CSV', on: { click: () => void this.exportCsv() } });
  private readonly elAiList = h('div', { class: 'teacher-ai-list' });
  private readonly elProgress = h('div', { class: 'progress', attrs: { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0' } }, h('div', { class: 'progress-fill' }));
  private readonly elProgressText = h('div', { class: 'progress-text muted', text: '尚未開始' });
  private readonly elSummary = h('div', { class: 'teacher-summary' });
  private readonly elCsvMsg = h('div', { class: 'teacher-msg' });
  private readonly elCsvPreview = h('textarea', { class: 'csv-preview', attrs: { readonly: '', rows: '6', hidden: '' } });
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

  /** 輸入欄的班級（去掉前後空白） */
  private classId(): string {
    return this.inClass.value.trim();
  }

  private level(): Level {
    return this.deps.levels.find((l) => l.id === this.selLevel.value) ?? (this.deps.levels[0] as Level);
  }

  private difficulty(): Difficulty {
    return this.selDifficulty.value === 'hard' ? 'hard' : 'normal';
  }

  private ap(): number {
    const n = Math.floor(Number(this.inAp.value));
    return Number.isFinite(n) ? Math.min(Math.max(n, 1), 4) : 3;
  }

  start(): void {
    const { root, levels } = this.deps;
    for (const l of levels) this.selLevel.appendChild(h('option', { value: l.id, text: `第 ${l.unit} 關・${l.title}` }));
    this.inClass.value = this.saved.classId ?? this.deps.defaultClassId;
    if (this.saved.levelId && levels.some((l) => l.id === this.saved.levelId)) this.selLevel.value = this.saved.levelId;
    this.selDifficulty.value = this.saved.difficulty === 'hard' ? 'hard' : 'normal';
    this.inAp.value = String(this.saved.ap ?? 3);

    const onInputChange = (): void => {
      this.remember();
      if (`${this.classId()}|${this.level().id}` !== this.aisFor) {
        this.ais = [];
        this.pending = null;
        this.aisFor = '';
        setChildren(this.elAiList);
        this.syncButtons();
      }
    };
    this.inClass.addEventListener('input', onInputChange);
    this.selLevel.addEventListener('change', onInputChange);
    this.selDifficulty.addEventListener('change', () => this.remember());
    this.inAp.addEventListener('change', () => this.remember());

    const header = h(
      'header',
      { class: 'app-header' },
      h('div', { class: 'brand' }, h('strong', { text: '戰棋程式課' }), h('span', { class: 'muted', text: ' 老師批次結算' })),
      h('div', { class: 'level-title' }),
      h('div', { class: 'header-chips' }, h('span', { class: 'chip', text: this.deps.alias || '老師' }), this.deps.onBack ? h('button', { class: 'btn btn-sm', type: 'button', text: '← 回學生工作台', on: { click: () => this.deps.onBack?.() } }) : null),
    );

    const card = (title: string, ...kids: Array<Node | null>) => h('section', { class: 'card' }, h('h2', { class: 'card-title', text: title }), ...kids);
    const field = (label: string, el: HTMLElement) => h('label', { class: 'field' }, h('span', { class: 'field-label', text: label }), el);

    const page = h(
      'main',
      { class: 'teacher-page' },
      card(
        '批次結算',
        h('p', { class: 'muted', text: '把全班最新交出的 AI 兩兩對戰，結果回寫儲存層，並可匯出成績。對戰在這台電腦的瀏覽器裡執行，不需要學生在線。' }),
        h('div', { class: 'field-row' }, field('班級', this.inClass), field('關卡', this.selLevel), field('難度', this.selDifficulty), field('每回合行動點', this.inAp)),
        h('div', { class: 'action-row' }, this.btnLoad, this.btnRun, this.btnCancel, this.btnResend),
        this.elMsg,
        this.elAiList,
        h('div', { class: 'progress-wrap' }, this.elProgress, this.elProgressText),
        this.elSummary,
      ),
      card(
        '匯出成績',
        h('p', { class: 'muted', text: '下載整個班級的成績 CSV（每位學生每關一列），可直接用 Excel 或 Google 試算表開啟。' }),
        h('div', { class: 'action-row' }, this.btnCsv),
        this.elCsvMsg,
        this.elCsvPreview,
      ),
      card('排行榜', this.leaderboard.el),
    );

    setChildren(root, header, page);
    this.syncButtons();
    this.setProgress(0, 1, '尚未開始');
  }

  private remember(): void {
    writeJson(this.deps.kv, KV_KEY, {
      classId: this.classId(),
      levelId: this.selLevel.value,
      difficulty: this.difficulty(),
      ap: this.ap(),
    } satisfies Remembered);
  }

  private setMsg(kind: 'ok' | 'error' | 'info', text: string): void {
    this.elMsg.className = `teacher-msg msg-${kind}`;
    this.elMsg.textContent = text;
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
    this.inClass.disabled = this.busy;
    this.selLevel.disabled = this.busy;
    this.selDifficulty.disabled = this.busy;
    this.inAp.disabled = this.busy;
    this.btnCancel.hidden = !this.busy;
    this.btnResend.hidden = this.busy || this.pending === null;
  }

  // ─────────────────────────── ① 載入 AI ───────────────────────────

  private async loadAIs(): Promise<void> {
    const classId = this.classId();
    if (classId === '') {
      this.setMsg('error', '請先填班級。');
      return;
    }
    this.busy = true;
    this.syncButtons();
    this.setMsg('info', '載入中…');
    try {
      const ais = await this.deps.storage.listClassAIs(classId, this.level().id);
      this.ais = ais;
      this.aisFor = `${classId}|${this.level().id}`;
      this.pending = null;
      this.renderAIs();
      const n = ais.length;
      this.setMsg(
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
      this.setMsg('error', `載入失敗：${errText(e)}。請確認你是老師、班級代號沒打錯，再試一次。`);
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

  // ─────────────────────────── ② 批次結算 ───────────────────────────

  private async runAll(): Promise<void> {
    if (this.busy || this.ais.length < 2) return;
    const classId = this.classId();
    this.busy = true;
    this.cancelRequested = false;
    this.pending = null;
    setChildren(this.elSummary);
    this.syncButtons();
    this.setMsg('info', '對戰中…請不要關閉這個分頁。');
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
        this.setMsg('info', `已停止，沒有回寫任何結果（已完成 ${run.rows.length} 場）。`);
        return;
      }
      if (run.rows.length === 0) {
        this.setMsg('error', '沒有任何一場對戰成功，沒有結果可以回寫。');
        return;
      }
      const pending: PendingBatch = { batchId: run.batchId, rows: run.rows };
      const warn = run.failures.length > 0 ? `（另有 ${run.failures.length} 場執行失敗，未計入）` : '';
      this.renderSummary(run.rows, run.batchId, warn);
      await this.send(pending);
    } catch (e) {
      this.setMsg('error', `批次結算失敗：${errText(e)}`);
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
    this.setMsg('info', '回寫結果中…');
    const res = await submitBatchRows({
      storage: this.deps.storage,
      rows: batch.rows,
      onProgress: (sent, total) => this.setProgress(sent, total, `回寫結果 ${sent} / ${total} 列`),
    });
    if (res.ok) {
      this.pending = null;
      this.setProgress(1, 1, `完成：已回寫 ${res.sentRows} 列`);
      this.setMsg('ok', `批次結算完成，已回寫 ${res.sentRows} 列。可以到下方「排行榜」看結果，或匯出成績。`);
      void this.leaderboard.refresh();
    } else {
      this.pending = batch;
      this.setMsg('error', `結果還沒有寫進去（已寫 ${res.sentRows} / ${batch.rows.length} 列）：${res.error ?? '未知原因'}。按「重新送出結果」再試，不會重複計算。`);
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

  // ─────────────────────────── 匯出 CSV ───────────────────────────

  private async exportCsv(): Promise<void> {
    const classId = this.classId();
    if (classId === '') {
      this.elCsvMsg.className = 'teacher-msg msg-error';
      this.elCsvMsg.textContent = '請先填班級。';
      return;
    }
    this.busy = true;
    this.syncButtons();
    this.elCsvMsg.className = 'teacher-msg msg-info';
    this.elCsvMsg.textContent = '產生成績中…';
    try {
      const csv = await this.deps.storage.exportGradesCsv(classId);
      const name = gradesFileName(classId);
      const started = downloadCsv(name, csv);
      const lines = csv.split('\n').filter((l) => l.trim() !== '').length;
      this.elCsvMsg.className = 'teacher-msg msg-ok';
      this.elCsvMsg.textContent = started
        ? `已產生 ${name}（${Math.max(lines - 1, 0)} 筆資料）。如果瀏覽器沒有開始下載，請複製下面的內容貼到試算表。`
        : '瀏覽器擋住了下載，請複製下面的內容貼到試算表。';
      this.elCsvPreview.value = csv;
      this.elCsvPreview.hidden = false;
    } catch (e) {
      this.elCsvMsg.className = 'teacher-msg msg-error';
      this.elCsvMsg.textContent = `匯出失敗：${errText(e)}。請確認你是老師、班級代號沒打錯，再試一次。`;
    } finally {
      this.busy = false;
      this.syncButtons();
    }
  }
}

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
