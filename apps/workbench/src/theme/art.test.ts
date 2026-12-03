import { describe, expect, it } from 'vitest';
import { art2xUrl, artSrcset, artUrl, ART_FILES } from './art';

describe('美術圖網址', () => {
  it('@2x 版：副檔名前面加 @2x', () => {
    expect(art2xUrl('/art/tally-left.webp')).toBe('/art/tally-left@2x.webp');
    expect(art2xUrl('/art/tally-gold-right.webp')).toBe('/art/tally-gold-right@2x.webp');
  });
  it('srcset：1x 用原圖、2x 用 @2x 版', () => {
    expect(artSrcset(artUrl(ART_FILES.tallyLeft))).toBe('/art/tally-left.webp 1x, /art/tally-left@2x.webp 2x');
  });
});
