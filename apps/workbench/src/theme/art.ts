/**
 * 美術檔（Hydrogen 放在 public/art/ 的圖）：圖存在就用圖，不存在就維持程式畫的 SVG／CSS 佔位版。
 * 缺圖不能讓畫面壞掉，所以一律先試著載入，失敗就回 null（開發伺服器對不存在的檔案會回 index.html，
 * 這時圖片解碼失敗，同樣會走到 null）。
 */

export const ART_FILES = {
  tallyLeft: 'tally-left.webp',
  tallyRight: 'tally-right.webp',
  tallyGoldLeft: 'tally-gold-left.webp',
  tallyGoldRight: 'tally-gold-right.webp',
  bgShanshui: 'bg-shanshui.webp',
  sealGrain: 'seal-grain.webp',
  obstacleMountain: 'obstacle-mountain.webp',
  obstacleWall: 'obstacle-wall.webp',
} as const;

const cache = new Map<string, Promise<string | null>>();

export function artUrl(file: string): string {
  const base = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.BASE_URL : '/';
  return `${base}art/${file}`;
}

/** 同一張圖的 @2x 版網址（`a.webp` → `a@2x.webp`）；給 `<img srcset>` 用 */
export function art2xUrl(url: string): string {
  return url.replace(/(\.[a-z0-9]+)$/i, '@2x$1');
}

/** `<img srcset>` 的值：1x 用原圖、2x 用 @2x 版 */
export function artSrcset(url: string): string {
  return `${url} 1x, ${art2xUrl(url)} 2x`;
}

/** 圖存在（能載入）回網址，否則回 null；同一個檔只會探測一次 */
export function probeArt(file: string): Promise<string | null> {
  const hit = cache.get(file);
  if (hit) return hit;
  const p = new Promise<string | null>((resolve) => {
    if (typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    const url = artUrl(file);
    const img = new Image();
    img.onload = () => resolve(img.naturalWidth > 0 ? url : null);
    img.onerror = () => resolve(null);
    img.src = url;
  });
  cache.set(file, p);
  return p;
}
