/**
 * 重播器 UI：棋盤、時間軸（拖曳＋上一步／下一步＋播放）、變數表、紀錄面板。
 * 程式碼行高亮由外部（app）在 onFrame 回呼裡做，這裡只負責「現在在第幾格」。
 */

import type { Trace } from '@pt/contracts';
import { translateError } from '../errors/translate';
import { h, setChildren } from '../ui/dom';
import { drawBoard, fitCell, onBoardArtReady, pointToCell } from './board-canvas';
import { buildTransition, type Transition } from './board-anim';
import { FrameLoop } from './frame-loop';
import { prefersReducedMotion } from './motion';
import { ENGINE_ERROR_PREFIX } from '@pt/contracts';
import { unitDisplayName, unitGlyph } from '../theme/units';
import { ReplayModel, describeStep, type ReplayFrame } from './replay-model';
import { renderVarValue } from './var-view';

export interface ReplayerHooks {
  onFrame(frame: ReplayFrame, model: ReplayModel): void;
  onTraceChange?(trace: Trace | null): void;
}

/** 紀錄太長（truncated）時的說明 */
export const TRUNCATED_NOTE = '後面的步驟太多，只記錄行動';
/** 結局是 timeout 時的說明 */
export const TIMEOUT_NOTE = '程式執行太久被停下來了，所以這場對戰沒有留下過程，重播只看得到開戰前的畫面。';

/** 結果橫幅下面的補充說明：超時、紀錄被截斷 */
export function resultNotes(trace: Pick<Trace, 'truncated' | 'result'>): string[] {
  const notes: string[] = [];
  if (trace.result.outcome === 'timeout') notes.push(TIMEOUT_NOTE);
  if (trace.truncated) notes.push(`${TRUNCATED_NOTE}。`);
  return notes;
}

/** 自動播放：沒有動畫的步驟（執行某一行、紀錄…）停留多久 */
export const PLAY_STEP_MS = 350;
/** 自動播放：動畫播完後再停多久才換下一步 */
export const PLAY_GAP_MS = 250;

const INSPECT_HINT = '點一下棋盤上的單位，可以看它的血量與位置。';

export const OUTCOME_LABEL: Record<Trace['result']['outcome'], string> = {
  win: '勝利',
  lose: '失敗',
  draw: '平手',
  error: '程式出錯',
  timeout: '執行太久',
};

export class Replayer {
  readonly el: HTMLElement;
  private model: ReplayModel | null = null;
  private idx = 0;
  private playing = false;
  private disposed = false;
  /** 目前這一步的動畫（只有播放、下一步、下一個行動會有；拖時間軸、上一步等直接跳過去，這裡是 null） */
  private anim: Transition | null = null;
  /** 這一步計時的起點（rAF 時間戳）；null = 下一幀才開始計時，這樣第一幀一定從 0 開始 */
  private stepStart: number | null = null;
  private animT = 0;
  /** 自動播放：這一步要停多久才換下一步 */
  private dwell = 0;
  private cell = 0;
  private hoverCell: { x: number; y: number } | null = null;
  private readonly loop = new FrameLoop((ts) => this.tick(ts));
  private resizeObserver: ResizeObserver | null = null;
  private offBoardArt: (() => void) | null = null;

  private readonly empty: HTMLElement;
  private readonly body: HTMLElement;
  private readonly canvas = h('canvas', { class: 'board-canvas', attrs: { role: 'img', 'aria-label': '戰場沙盤' } });
  private readonly canvasWrap = h('div', { class: 'board-wrap' }, this.canvas);
  private readonly caption = h('div', { class: 'replay-caption' });
  private readonly inspectBox = h('div', { class: 'replay-inspect muted', attrs: { 'aria-live': 'polite' }, text: INSPECT_HINT });
  /** 點選查看中的單位 id（換一格時沿用，單位不在了就清掉） */
  private selectedUnitId: string | null = null;
  private readonly resultBanner = h('div', { class: 'replay-result' });
  private readonly slider = h('input', { type: 'range', min: 0, max: 0, step: 1, value: '0', class: 'timeline', attrs: { 'aria-label': '時間軸' } });
  private readonly posLabel = h('span', { class: 'replay-pos' });
  private readonly varsBox = h('div', { class: 'vars-box' });
  private readonly logBox = h('div', { class: 'log-box' });
  private readonly btnPlay: HTMLButtonElement;
  private readonly btns: HTMLButtonElement[] = [];

  constructor(private readonly hooks: ReplayerHooks) {
    const mk = (text: string, title: string, fn: () => void): HTMLButtonElement => {
      const b = h('button', { class: 'btn btn-sm', text, title, type: 'button', on: { click: fn } });
      this.btns.push(b);
      return b;
    };
    this.btnPlay = mk('▶ 播放', '自動播放（再按一次暫停）', () => this.togglePlay());
    const controls = h(
      'div',
      { class: 'replay-controls' },
      mk('⏮', '回到開頭', () => this.goto(0)),
      mk('◀ 上一個行動', '跳到上一個移動或攻擊', () => this.jumpAction(-1)),
      mk('◀ 上一步', '往前一步（鍵盤 ←）', () => this.step(-1)),
      mk('下一步 ▶', '往後一步（鍵盤 →）', () => this.step(1)),
      mk('下一個行動 ▶', '跳到下一個移動或攻擊', () => this.jumpAction(1)),
      mk('⏭', '跳到最後', () => this.goto(this.model ? this.model.length - 1 : 0)),
      this.btnPlay,
    );
    this.slider.addEventListener('input', () => {
      this.pause();
      this.goto(Number(this.slider.value));
    });

    this.body = h(
      'div',
      { class: 'replay-body' },
      this.resultBanner,
      h('div', { class: 'replay-stage' }, this.canvasWrap, this.caption, this.inspectBox),
      h('div', { class: 'replay-timeline' }, this.slider, this.posLabel),
      controls,
      h(
        'div',
        { class: 'replay-info' },
        h('section', { class: 'info-card' }, h('h4', { text: '變數（執行這一行之前）' }), this.varsBox),
        h('section', { class: 'info-card' }, h('h4', { text: '紀錄' }), this.logBox),
      ),
    );
    this.empty = h(
      'div',
      { class: 'empty-state' },
      h('p', { text: '還沒有對戰紀錄。' }),
      h('p', { class: 'muted', text: '先在左邊寫程式、按「執行測資」換行動點，再按「開始對戰」。' }),
    );
    this.el = h('div', { class: 'replayer', attrs: { tabindex: '0' } }, this.empty, this.body);
    this.el.addEventListener('keydown', (e) => {
      if (!this.model || (e.target as HTMLElement).tagName === 'INPUT') return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        this.step(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        this.step(-1);
      }
    });
    this.canvas.addEventListener('click', (e) => this.onBoardClick(e));
    this.canvas.addEventListener('pointermove', (e) => this.onBoardHover(e));
    this.canvas.addEventListener('pointerleave', () => this.setHover(null));
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.render());
      this.resizeObserver.observe(this.canvasWrap);
    }
    // 棋盤美術圖（地形圖塊、單位精靈）晚於第一次繪製載好時，補畫一次（否則沒在播放的棋盤會停在佔位版）
    this.offBoardArt = onBoardArtReady(() => this.drawCanvas());
    this.setTrace(null);
  }

  get trace(): Trace | null {
    return this.model?.trace ?? null;
  }
  get replayModel(): ReplayModel | null {
    return this.model;
  }
  get index(): number {
    return this.idx;
  }

  setTrace(trace: Trace | null): void {
    this.pause();
    this.anim = null;
    this.animT = 0;
    this.model = trace ? new ReplayModel(trace) : null;
    this.idx = 0;
    this.selectedUnitId = null;
    this.inspectBox.textContent = INSPECT_HINT;
    this.empty.hidden = this.model !== null;
    this.body.hidden = this.model === null;
    this.slider.max = String(Math.max(0, (this.model?.length ?? 1) - 1));
    if (trace) {
      const r = trace.result;
      this.resultBanner.className = `replay-result outcome-${r.outcome}`;
      setChildren(
        this.resultBanner,
        h('strong', { text: `${OUTCOME_LABEL[r.outcome]}：` }),
        r.reason,
        ...resultNotes(trace).map((note) => h('div', { class: 'replay-note', text: note })),
      );
    }
    this.hooks.onTraceChange?.(trace);
    this.render();
  }

  /** 直接跳到某一格（拖時間軸、上一步、回到開頭…）：停掉進行中的動畫，不播動畫 */
  goto(i: number): void {
    this.moveTo(i, false);
  }

  /**
   * 換到第 i 格。animate 為 true（播放、下一步、下一個行動）時，如果這一格是成功的移動或攻擊，就播動畫：
   * 畫面從「上一格的單位位置」演到這一格；減少動態時不播。
   */
  private moveTo(i: number, animate: boolean): void {
    if (!this.model) return;
    const prev = this.idx;
    this.idx = Math.min(Math.max(i, 0), this.model.length - 1);
    this.anim = null;
    this.animT = 0;
    this.stepStart = null;
    this.dwell = PLAY_STEP_MS;
    if (animate && this.idx > prev && !prefersReducedMotion()) {
      const tr = buildTransition(this.model.frame(this.idx - 1).units, this.model.frame(this.idx));
      if (tr) {
        this.anim = tr;
        this.dwell = tr.duration + PLAY_GAP_MS;
        this.loop.start();
      }
    }
    this.render();
  }

  step(d: 1 | -1): void {
    this.pause();
    this.moveTo(this.idx + d, d === 1);
  }

  jumpAction(d: 1 | -1): void {
    if (!this.model) return;
    this.pause();
    const t = this.model.nextAction(this.idx, d);
    this.moveTo(t ?? (d === 1 ? this.model.length - 1 : 0), d === 1 && t !== null);
  }

  togglePlay(): void {
    if (this.playing) return this.pause();
    if (!this.model) return;
    this.playing = true;
    this.btnPlay.textContent = '⏸ 暫停';
    if (this.idx >= this.model.length - 1) {
      this.goto(0);
      this.dwell = PLAY_STEP_MS; // 從頭播：先讓人看一眼開戰前的盤面
    } else if (!this.anim) {
      this.dwell = 0; // 立刻播下一步（如果正有動畫在播，就等它播完）
      this.stepStart = null;
    }
    this.loop.start();
  }

  /** 暫停自動播放；正在播的這一段動畫會自然播完（不會卡在半途） */
  pause(): void {
    this.playing = false;
    this.btnPlay.textContent = '▶ 播放';
  }

  /** 每一幀：推進動畫、重畫棋盤；自動播放時，這一步停夠久了就換下一步。回傳 true = 下一幀還要再來 */
  private tick(ts: number): boolean {
    if (this.disposed) return false;
    if (this.stepStart === null) this.stepStart = ts;
    const t = ts - this.stepStart;
    if (this.anim) {
      if (t >= this.anim.duration) {
        this.anim = null;
        this.animT = 0;
      } else {
        this.animT = t;
      }
      this.drawCanvas();
    }
    if (this.playing && t >= this.dwell) {
      if (!this.model || this.idx >= this.model.length - 1) {
        this.pause();
      } else {
        this.moveTo(this.idx + 1, true);
      }
    }
    return this.anim !== null || this.playing;
  }

  /** 點棋盤：用「點在畫面矩形上的比例」換成格子（棋盤可能被 CSS 縮小），找出那一格的單位 */
  private onBoardClick(e: MouseEvent): void {
    const model = this.model;
    if (!model) return;
    const { board } = model.trace.initial;
    const cell = pointToCell(board, this.canvas.getBoundingClientRect(), e.clientX, e.clientY);
    if (!cell) return;
    const frame = model.frame(this.idx);
    const hit = frame.units.find((u) => u.x === cell.x && u.y === cell.y && u.alive) ?? frame.units.find((u) => u.x === cell.x && u.y === cell.y);
    this.selectedUnitId = hit ? hit.id : null;
    if (!hit) {
      const wall = board.obstacles.some((o) => o.x === cell.x && o.y === cell.y);
      this.inspectBox.textContent = wall ? `(${cell.x}, ${cell.y}) 是障礙物，單位不能走進去。` : `(${cell.x}, ${cell.y}) 是空地。`;
    }
    this.render();
  }

  /** 只重畫棋盤（動畫每一幀、美術圖載好、滑鼠移動都走這裡，不動變數表與紀錄） */
  private drawCanvas(): void {
    if (this.disposed) return;
    const model = this.model;
    if (!model) return;
    if (this.cell <= 0) {
      const wrapW = this.canvasWrap.clientWidth || 420;
      const maxH = Math.max(220, Math.min(360, Math.round((globalThis.innerHeight || 720) * 0.42)));
      this.cell = fitCell(model.trace.initial.board, wrapW, maxH);
    }
    const frame = model.frame(this.idx);
    const scene = this.anim ? this.anim.sample(this.animT) : null;
    drawBoard(this.canvas, {
      board: model.trace.initial.board,
      units: frame.units,
      actingUnitId: frame.actingUnitId,
      damage: frame.damage,
      cell: this.cell,
      selectedUnitId: this.selectedUnitId,
      hoverCell: this.hoverCell,
      visuals: scene?.visuals,
      floaters: scene?.floaters,
    });
  }

  private onBoardHover(e: PointerEvent): void {
    if (!this.model || e.pointerType === 'touch') return;
    this.setHover(pointToCell(this.model.trace.initial.board, this.canvas.getBoundingClientRect(), e.clientX, e.clientY));
  }

  private setHover(cell: { x: number; y: number } | null): void {
    if (this.hoverCell?.x === cell?.x && this.hoverCell?.y === cell?.y) return;
    this.hoverCell = cell;
    if (!this.anim) this.drawCanvas(); // 動畫中每一幀都會重畫，不用另外畫
  }

  private renderInspect(frame: ReplayFrame): void {
    const u = this.selectedUnitId ? frame.units.find((x) => x.id === this.selectedUnitId) : undefined;
    if (!u) return; // 沒選單位時保留目前的文字（提示、或剛點的空地／障礙物說明）
    this.inspectBox.textContent = `${unitDisplayName(u)}（${unitGlyph(u)}・${u.team === 'player' ? '我方' : '敵方'}）　${u.alive ? `血量 ${u.hp}／${u.maxHp}` : '已陣亡'}　攻擊 ${u.atk}　射程 ${u.range}　移動 ${u.move}　位置 (${u.x}, ${u.y})`;
  }

  /** 離開關卡／重建重播器時呼叫：停掉播放、取消美術圖訂閱、中斷 ResizeObserver；之後任何重繪都不再發生 */
  dispose(): void {
    this.disposed = true;
    this.pause();
    this.anim = null;
    this.loop.dispose(); // 取消已排的 requestAnimationFrame
    this.offBoardArt?.();
    this.offBoardArt = null;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
  }

  private render(): void {
    if (this.disposed) return;
    const model = this.model;
    if (!model) return;
    const frame = model.frame(this.idx);
    const { board } = model.trace.initial;

    const wrapW = this.canvasWrap.clientWidth || 420;
    const maxH = Math.max(220, Math.min(360, Math.round((globalThis.innerHeight || 720) * 0.42)));
    this.cell = fitCell(board, wrapW, maxH);
    if (this.selectedUnitId && !frame.units.some((u) => u.id === this.selectedUnitId)) this.selectedUnitId = null;
    this.drawCanvas();
    this.canvas.setAttribute(
      'aria-label',
      `戰場沙盤，${board.width} 乘 ${board.height}：${frame.units.map((u) => `${unitDisplayName(u)}在 ${u.x},${u.y}，${u.alive ? `血量 ${u.hp}／${u.maxHp}` : '已陣亡'}`).join('；')}`,
    );
    this.renderInspect(frame);

    const turnText = frame.step ? `第 ${frame.turn} 回合` : '開戰前';
    this.caption.textContent = `${turnText}・${describeStep(model.trace, frame.step)}`;
    this.slider.value = String(this.idx);
    this.posLabel.textContent = `${this.idx} / ${model.length - 1}`;
    this.btns.forEach((b) => {
      if (b !== this.btnPlay) b.disabled = false;
    });

    // 變數
    const names = Object.keys(frame.vars);
    const pastLastExec = model.trace.truncated && this.idx > model.lastExecFrame;
    if (pastLastExec) {
      setChildren(this.varsBox, h('p', { class: 'muted', text: `${TRUNCATED_NOTE}，這裡沒有變數可以看。` }));
    } else if (names.length === 0) {
      setChildren(this.varsBox, h('p', { class: 'muted', text: '這個時間點還沒有變數。' }));
    } else {
      setChildren(
        this.varsBox,
        h(
          'table',
          { class: 'vars-table' },
          ...names.map((n) =>
            h(
              'tr',
              { class: frame.changedVars.includes(n) ? 'var-changed' : '' },
              h('th', { text: n }),
              h('td', {}, renderVarValue(frame.vars[n])),
            ),
          ),
        ),
      );
    }

    // 紀錄
    const logs = model.logsUpTo(this.idx);
    if (logs.length === 0) {
      setChildren(this.logBox, h('p', { class: 'muted', text: '還沒有紀錄。' }));
    } else {
      setChildren(
        this.logBox,
        ...logs.map((l) =>
          l.kind === 'log'
            ? h('div', { class: 'log-item' }, h('span', { class: 'log-meta', text: `回合 ${l.turn}・第 ${l.line} 行` }), l.text)
            : l.kind === 'event'
              ? h('div', { class: 'log-item log-event' }, h('span', { class: 'log-meta', text: `回合 ${l.turn}` }), `事件：${l.detail}`)
              : h(
                'div',
                { class: 'log-item log-error' },
                h('span', { class: 'log-meta', text: `回合 ${l.turn}` }),
                translateError(l.raw, l.line, { code: model.trace.code, column: l.column }).text,
                // 敵方程式的錯誤原文與學生無關，不顯示
                l.raw.startsWith(ENGINE_ERROR_PREFIX.enemy) ? null : h('div', { class: 'log-raw', text: l.raw }),
              ),
        ),
      );
      this.logBox.scrollTop = this.logBox.scrollHeight;
    }

    this.hooks.onFrame(frame, model);
  }
}
