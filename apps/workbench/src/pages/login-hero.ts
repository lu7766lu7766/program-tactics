/**
 * 登入頁主視覺：一個「真的在動的小沙盤」。左邊是軍令（示範程式，朱筆圈點跟著走），右邊是沙盤。
 * 循環播放約 6 秒的示範重播；prefers-reduced-motion 時只顯示一張靜態畫面、不循環。
 * 純裝飾：對輔助科技只提供一句說明，內部元素全部 aria-hidden。
 */

import { drawBoard, onBoardArtReady } from '../replay/board-canvas';
import { fitCell } from '../replay/board-geometry';
import { ReplayModel } from '../replay/replay-model';
import { ART_FILES, probeArt } from '../theme/art';
import { h } from '../ui/dom';
import { DEMO_CODE, DEMO_FRAME_MS, DEMO_HOLD_MS, buildDemoTrace, demoStillFrame } from './demo-trace';

export interface LoginHero {
  el: HTMLElement;
  dispose(): void;
}

export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function buildLoginHero(): LoginHero {
  const model = new ReplayModel(buildDemoTrace());
  const board = model.trace.initial.board;
  const codeLines = DEMO_CODE.split('\n').map((text, i) =>
    h('li', { class: 'demo-line' }, h('span', { class: 'demo-no', text: String(i + 1) }), h('code', { class: 'demo-text', text: text === '' ? ' ' : text })),
  );
  const canvas = h('canvas', { class: 'board-canvas demo-canvas' });
  const wrap = h('div', { class: 'demo-board board-wrap' }, canvas);
  const caption = h('div', { class: 'demo-caption' });
  const code = h('ol', { class: 'demo-code' }, ...codeLines);
  const el = h(
    'div',
    { class: 'login-hero', attrs: { role: 'img', 'aria-label': '示範：寫好程式後，騎兵走向黃巾兵、攻擊並獲勝' } },
    h('div', { class: 'demo-pane demo-pane-code', attrs: { 'aria-hidden': 'true' } }, h('div', { class: 'demo-label', text: '軍令' }), code),
    h('div', { class: 'demo-pane demo-pane-board', attrs: { 'aria-hidden': 'true' } }, h('div', { class: 'demo-label', text: '沙盤' }), wrap, caption),
  );

  let idx = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;

  const draw = (): void => {
    const frame = model.frame(idx);
    const w = wrap.clientWidth || 300;
    const cell = fitCell(board, w, 200, 24, 64);
    drawBoard(canvas, { board, units: frame.units, actingUnitId: frame.actingUnitId, damage: frame.damage, cell });
    codeLines.forEach((li, i) => li.classList.toggle('is-exec', frame.line === i + 1));
    caption.textContent = idx === 0 ? '開戰前' : `第 ${frame.turn} 回合${idx === model.length - 1 ? '・獲勝' : ''}`;
  };

  const schedule = (): void => {
    if (disposed) return;
    const last = idx >= model.length - 1;
    timer = setTimeout(
      () => {
        idx = last ? 0 : idx + 1;
        draw();
        schedule();
      },
      last ? DEMO_HOLD_MS : DEMO_FRAME_MS,
    );
  };

  const stop = (): void => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  const onVisibility = (): void => {
    if (document.hidden) stop();
    else if (!prefersReducedMotion() && timer === undefined && !disposed) schedule();
  };

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => draw()) : null;
  ro?.observe(wrap);
  // 棋盤美術圖載好時補畫一次（reduced-motion 沒有循環動畫，不補畫就會一直是佔位版）
  const offArt = onBoardArtReady(() => {
    if (!disposed) draw();
  });

  if (prefersReducedMotion()) {
    idx = demoStillFrame(model.length);
    draw();
  } else {
    draw();
    schedule();
    document.addEventListener('visibilitychange', onVisibility);
  }

  return {
    el,
    dispose() {
      disposed = true;
      stop();
      ro?.disconnect();
      offArt();
      document.removeEventListener('visibilitychange', onVisibility);
    },
  };
}

/** 淡墨山水底圖：Hydrogen 的 bg-shanshui.webp 存在才顯示；不存在就什麼都不加 */
export function applyShanshuiBackground(target: HTMLElement): void {
  void probeArt(ART_FILES.bgShanshui).then((url) => {
    if (!url) return;
    target.style.setProperty('--bg-shanshui', `url("${url}")`);
    target.classList.add('has-shanshui');
  });
}

