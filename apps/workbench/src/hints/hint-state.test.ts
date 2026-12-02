import { describe, expect, it } from 'vitest';
import { FILL_IN_UNLOCK_MS, elapsedGameMs, formatClock, hintStatus, parseDevParams, skeletonStatus } from './hint-state';

const none = { concept: false, pseudo: false, fillIn: false };
const MIN = 60_000;

describe('三層提示解鎖', () => {
  it('一開始只有 concept 可看', () => {
    expect(hintStatus('concept', 0, none)).toEqual({ state: 'available' });
    expect(hintStatus('pseudo', 0, none)).toEqual({ state: 'locked-order', needs: 'concept' });
    expect(hintStatus('fillIn', 0, none)).toEqual({ state: 'locked-order', needs: 'pseudo' });
  });

  it('看過 concept 才能看 pseudo', () => {
    expect(hintStatus('pseudo', 0, { ...none, concept: true })).toEqual({ state: 'available' });
  });

  it('fillIn：看過 pseudo 但未滿 18 分鐘 → 鎖定並回報剩餘時間', () => {
    const r = { concept: true, pseudo: true, fillIn: false };
    expect(hintStatus('fillIn', 17 * MIN + 59_000, r)).toEqual({ state: 'locked-time', remainingMs: 1000 });
    expect(hintStatus('fillIn', 0, r)).toEqual({ state: 'locked-time', remainingMs: FILL_IN_UNLOCK_MS });
  });

  it('fillIn：第 18 分鐘整才解鎖', () => {
    const r = { concept: true, pseudo: true, fillIn: false };
    expect(hintStatus('fillIn', 18 * MIN, r)).toEqual({ state: 'available' });
    expect(hintStatus('fillIn', 30 * MIN, r)).toEqual({ state: 'available' });
  });

  it('時間到了但沒看過 pseudo → 仍要先看前一層', () => {
    expect(hintStatus('fillIn', 20 * MIN, { ...none, concept: true })).toEqual({ state: 'locked-order', needs: 'pseudo' });
  });

  it('已看過的層一律是 revealed', () => {
    expect(hintStatus('fillIn', 0, { concept: true, pseudo: true, fillIn: true })).toEqual({ state: 'revealed' });
  });
});

describe('保底骨架按鈕', () => {
  it('第 18 分鐘解鎖', () => {
    expect(skeletonStatus(0)).toEqual({ unlocked: false, remainingMs: 18 * MIN });
    expect(skeletonStatus(18 * MIN - 1).unlocked).toBe(false);
    expect(skeletonStatus(18 * MIN).unlocked).toBe(true);
    expect(skeletonStatus(99 * MIN).remainingMs).toBe(0);
  });
});

describe('計時與加速參數', () => {
  it('elapsedGameMs：倍率與預先快轉', () => {
    expect(elapsedGameMs({ startedAt: 1000, now: 11_000 })).toBe(10_000);
    expect(elapsedGameMs({ startedAt: 1000, now: 11_000, speed: 60 })).toBe(600_000);
    expect(elapsedGameMs({ startedAt: 1000, now: 1000, offsetMs: 17 * MIN })).toBe(17 * MIN);
    expect(elapsedGameMs({ startedAt: 5000, now: 1000 })).toBe(0);
  });

  it('parseDevParams：speed、t、level、fresh；壞值用預設並夾在範圍內', () => {
    expect(parseDevParams('?speed=60&t=17.5&level=js-s1-u04&fresh=1')).toEqual({
      speed: 60,
      offsetMin: 17.5,
      level: 'js-s1-u04',
      fresh: true,
    });
    expect(parseDevParams('')).toEqual({ speed: 1, offsetMin: 0, level: null, fresh: false });
    expect(parseDevParams('?speed=abc&t=-5')).toMatchObject({ speed: 1, offsetMin: 0 });
    expect(parseDevParams('?speed=0')).toMatchObject({ speed: 1 });
  });

  it('formatClock', () => {
    expect(formatClock(0)).toBe('00:00');
    expect(formatClock(61_000)).toBe('01:01');
    expect(formatClock(18 * MIN)).toBe('18:00');
    expect(formatClock(1)).toBe('00:01');
  });
});
