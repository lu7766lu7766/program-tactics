import { describe, expect, it } from 'vitest';
import { PASTE_THRESHOLD, PasteCounter, isLargePaste } from './paste';

describe('貼上偵測（單次 ≥ 80 字元算一次）', () => {
  it('邊界：79 不算、80 算', () => {
    expect(PASTE_THRESHOLD).toBe(80);
    expect(isLargePaste('a'.repeat(79))).toBe(false);
    expect(isLargePaste('a'.repeat(80))).toBe(true);
    expect(isLargePaste('a'.repeat(500))).toBe(true);
  });

  it('空值與 null 不算', () => {
    expect(isLargePaste('')).toBe(false);
    expect(isLargePaste(null)).toBe(false);
    expect(isLargePaste(undefined)).toBe(false);
  });

  it('中文與換行也以字元數計', () => {
    expect(isLargePaste('字'.repeat(80))).toBe(true);
    expect(isLargePaste('a\n'.repeat(40))).toBe(true);
  });

  it('PasteCounter 累計次數，小段貼上不計', () => {
    const c = new PasteCounter();
    expect(c.record('x')).toBe(false);
    expect(c.record('y'.repeat(100))).toBe(true);
    expect(c.record('z'.repeat(80))).toBe(true);
    expect(c.count).toBe(2);
    c.reset(5);
    expect(c.count).toBe(5);
  });
});
