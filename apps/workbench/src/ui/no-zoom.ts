/**
 * 手機防縮放：viewport 已設 maximum-scale=1、user-scalable=no，CSS 的 touch-action 也擋了雙擊放大，
 * 但 iOS Safari 為了無障礙會忽略 user-scalable=no，雙指仍能縮放，所以這裡再用事件擋一次。
 */
export function installNoZoom(target: Pick<Document, 'addEventListener'> = document): void {
  // iOS Safari 專有的手勢事件（雙指縮放／旋轉）
  const block = (e: Event): void => e.preventDefault();
  target.addEventListener('gesturestart', block);
  target.addEventListener('gesturechange', block);
  target.addEventListener('gestureend', block);
  // 兩指以上的觸控移動一律不讓瀏覽器縮放（單指捲動不受影響）
  target.addEventListener(
    'touchmove',
    (e: Event) => {
      const touches = (e as TouchEvent).touches;
      if (touches && touches.length > 1) e.preventDefault();
    },
    { passive: false },
  );
}
