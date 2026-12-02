/**
 * 三層提示與保底骨架的解鎖規則（純函式）。
 *  - 依序解鎖：concept（一開始就能看）→ pseudo（看過 concept 後）→ fillIn（看過 pseudo 且已過第 18 分鐘）。
 *  - 保底骨架按鈕：第 18 分鐘解鎖，與提示順序無關。
 *  - 計時從關卡開始算；可用 speed 倍率加速、用 offset 預先快轉，方便測試。
 */

export const UNLOCK_AT_MINUTES = 18;
export const FILL_IN_UNLOCK_MS = UNLOCK_AT_MINUTES * 60_000;
export const SKELETON_UNLOCK_MS = UNLOCK_AT_MINUTES * 60_000;

export type HintTier = 'concept' | 'pseudo' | 'fillIn';
export const HINT_TIERS: readonly HintTier[] = ['concept', 'pseudo', 'fillIn'];

export type HintStatus =
  | { state: 'revealed' }
  | { state: 'available' }
  /** 要先看完前一層 */
  | { state: 'locked-order'; needs: HintTier }
  /** 時間還沒到 */
  | { state: 'locked-time'; remainingMs: number };

export type RevealedMap = Record<HintTier, boolean>;

/** 遊戲內經過的時間（毫秒）：(現在 - 開始) × 倍率 + 預先快轉 */
export function elapsedGameMs(args: { startedAt: number; now: number; speed?: number; offsetMs?: number }): number {
  const { startedAt, now, speed = 1, offsetMs = 0 } = args;
  return Math.max(0, (now - startedAt) * speed + offsetMs);
}

export function hintStatus(tier: HintTier, elapsedMs: number, revealed: RevealedMap): HintStatus {
  if (revealed[tier]) return { state: 'revealed' };
  if (tier === 'concept') return { state: 'available' };
  if (tier === 'pseudo') {
    return revealed.concept ? { state: 'available' } : { state: 'locked-order', needs: 'concept' };
  }
  // fillIn：順序與時間都要滿足；順序優先提示（時間未到但順序也沒到時，先叫學生看前一層）
  if (!revealed.pseudo) return { state: 'locked-order', needs: 'pseudo' };
  if (elapsedMs < FILL_IN_UNLOCK_MS) return { state: 'locked-time', remainingMs: FILL_IN_UNLOCK_MS - elapsedMs };
  return { state: 'available' };
}

export function skeletonStatus(elapsedMs: number): { unlocked: boolean; remainingMs: number } {
  const remaining = Math.max(0, SKELETON_UNLOCK_MS - elapsedMs);
  return { unlocked: remaining === 0, remainingMs: remaining };
}

/** 毫秒 → 「mm:ss」 */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export interface DevParams {
  /** 時間倍率（?speed=60 → 現實 1 秒 = 遊戲 60 秒） */
  speed: number;
  /** 預先快轉的分鐘數（?t=17.5 → 一進關卡就已過 17.5 分鐘） */
  offsetMin: number;
  /** 指定關卡 id（?level=js-s1-u04） */
  level: string | null;
  /** ?fresh=1：忽略並清掉先前存的開始時間 */
  fresh: boolean;
}

export function parseDevParams(search: string): DevParams {
  let p: URLSearchParams;
  try {
    p = new URLSearchParams(search);
  } catch {
    p = new URLSearchParams();
  }
  const num = (key: string, fallback: number, min: number, max: number): number => {
    const raw = p.get(key);
    if (raw === null || raw.trim() === '') return fallback;
    const n = Number(raw);
    return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : fallback;
  };
  return {
    speed: num('speed', 1, 1, 100_000),
    offsetMin: num('t', 0, 0, 24 * 60),
    level: p.get('level'),
    fresh: p.get('fresh') === '1',
  };
}
