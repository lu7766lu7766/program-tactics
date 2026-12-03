/**
 * 登入頁主視覺：一個「真的在動的小沙盤」。左邊是軍令（示範程式，朱筆圈點跟著走），右邊是沙盤。
 * 循環播放約 6 秒的示範重播；prefers-reduced-motion 時只顯示一張靜態畫面、不循環。
 * 純裝飾：對輔助科技只提供一句說明，內部元素全部 aria-hidden。
 */

import { buildTransition, type Transition } from '../replay/board-anim';
import { drawBoard, onBoardArtReady } from '../replay/board-canvas';
import { fitCell } from '../replay/board-geometry';
import { FrameLoop } from '../replay/frame-loop';
import { prefersReducedMotion } from '../replay/motion';
import { ReplayModel } from '../replay/replay-model';
import { ART_FILES, probeArt } from '../theme/art';
import { h } from '../ui/dom';
import { DEMO_CODE, DEMO_FRAME_MS, DEMO_GAP_MS, DEMO_HOLD_MS, buildDemoTrace, demoStillFrame } from './demo-trace';

export interface LoginHero {
  el: HTMLElement;
  dispose(): void;
}

export { prefersReducedMotion };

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
  let disposed = false;
  /** 目前這一格的動畫（走位、攻擊）；沒有就是靜態畫面 */
  let anim: Transition | null = null;
  let animT = 0;
  /** 這一格計時的起點與要停多久（rAF 時間戳）；起點 null = 下一幀才開始計時 */
  let stepStart: number | null = null;
  let dwell = DEMO_FRAME_MS;

  const drawCanvas = (): void => {
    const frame = model.frame(idx);
    const w = wrap.clientWidth || 300;
    // 示範棋盤放大：單格最大 88px、高度上限 300px（兵將是 1.15 倍格高，格子太小就看不清楚）
    const cell = fitCell(board, w, 300, 24, 88);
    const scene = anim ? anim.sample(animT) : null;
    drawBoard(canvas, { board, units: frame.units, actingUnitId: frame.actingUnitId, damage: frame.damage, cell, visuals: scene?.visuals, floaters: scene?.floaters });
  };

  const draw = (): void => {
    const frame = model.frame(idx);
    drawCanvas();
    codeLines.forEach((li, i) => li.classList.toggle('is-exec', frame.line === i + 1));
    caption.textContent = idx === 0 ? '開戰前' : `第 ${frame.turn} 回合${idx === model.length - 1 ? '・獲勝' : ''}`;
  };

  /** 換到某一格：走位與攻擊會播動畫，其他格（執行某一行）只換圈點 */
  const show = (i: number, animate: boolean): void => {
    idx = i;
    anim = animate && i > 0 ? buildTransition(model.frame(i - 1).units, model.frame(i)) : null;
    animT = 0;
    stepStart = null;
    dwell = anim ? anim.duration + DEMO_GAP_MS : DEMO_FRAME_MS;
    draw();
  };

  const loop = new FrameLoop((ts) => {
    if (disposed) return false;
    if (stepStart === null) stepStart = ts;
    const t = ts - stepStart;
    if (anim) {
      if (t >= anim.duration) {
        anim = null;
        animT = 0;
      } else {
        animT = t;
      }
      drawCanvas();
    }
    const last = idx >= model.length - 1;
    if (t >= (last ? DEMO_HOLD_MS : dwell)) {
      if (last) {
        idx = 0;
        anim = null;
        animT = 0;
        stepStart = null;
        dwell = DEMO_FRAME_MS;
        draw();
      } else {
        show(idx + 1, true);
      }
    }
    return true;
  });

  const onVisibility = (): void => {
    if (document.hidden) loop.stop();
    else if (!prefersReducedMotion() && !disposed) loop.start();
  };

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => draw()) : null;
  ro?.observe(wrap);
  // 棋盤美術圖載好時補畫一次（reduced-motion 沒有循環動畫，不補畫就會一直是佔位版）
  const offArt = onBoardArtReady(() => {
    if (!disposed) drawCanvas();
  });

  if (prefersReducedMotion()) {
    // 減少動態：只顯示一張靜態畫面，不補間、不循環
    idx = demoStillFrame(model.length);
    draw();
  } else {
    show(0, false);
    loop.start();
    document.addEventListener('visibilitychange', onVisibility);
  }

  return {
    el,
    dispose() {
      disposed = true;
      loop.dispose();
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

