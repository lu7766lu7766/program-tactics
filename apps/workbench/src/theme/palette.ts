/**
 * Canvas 用的色票：全部從 :root 的 CSS 自訂屬性（styles/tokens.css）讀，不在程式裡寫第二份顏色。
 * 沒有 DOM（單元測試）或屬性還沒載入時，用和 tokens.css 相同的預設值。
 */

export const FALLBACK_PALETTE = {
  xuan: '#EDEBE5',
  paper: '#F7F5F0',
  sand: '#D8CBB1',
  sandDeep: '#B9A988',
  ink: '#1E1B18',
  cinnabar: '#C23B22',
  azurite: '#2B5B84',
  ochre: '#C08A2E',
  bronze: '#7A6243',
  gold: '#C9A14A',
} as const;

export type Palette = Record<keyof typeof FALLBACK_PALETTE, string>;

const CSS_VAR: Record<keyof Palette, string> = {
  xuan: '--xuan',
  paper: '--paper',
  sand: '--sand',
  sandDeep: '--sand-deep',
  ink: '--ink',
  cinnabar: '--cinnabar',
  azurite: '--azurite',
  ochre: '--ochre',
  bronze: '--bronze',
  gold: '--gold',
};

let cached: Palette | null = null;

export function readPalette(): Palette {
  if (cached) return cached;
  const out: Palette = { ...FALLBACK_PALETTE };
  if (typeof document !== 'undefined' && typeof getComputedStyle === 'function') {
    const cs = getComputedStyle(document.documentElement);
    let found = 0;
    for (const key of Object.keys(CSS_VAR) as Array<keyof Palette>) {
      const v = cs.getPropertyValue(CSS_VAR[key]).trim();
      if (v) {
        out[key] = v;
        found += 1;
      }
    }
    // 樣式表還沒套用就讀不到：這次先用預設值，不快取，下次再讀
    if (found === 0) return out;
  }
  cached = out;
  return out;
}

/** 楷書字型（標題、關卡名、印章字、朱批）。內文不用 */
export const KAI_FONT = '"DFKai-SB", "BiauKai", "Kaiti TC", "STKaiti", "KaiTi", serif';
