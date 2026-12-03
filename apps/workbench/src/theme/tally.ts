/**
 * 虎符行動點槽的邏輯（純函式）：頁首 4 個槽，前 3 個是基本題換的、第 4 個是挑戰槽。
 * 規則和引擎的 computeActionPoints 一致：基本題全過且挑戰題全過才有 +1；用了保底骨架最多 1 點（只亮第 1 槽）。
 */

export const BASIC_SLOTS = 3;
export const TALLY_SLOTS = 4;

export interface TallyReportLike {
  actionPoints: number;
  basicPassed: number;
  basicTotal: number;
  hardPassed: number;
  hardTotal: number;
  usedSkeleton: boolean;
}

export interface TallyState {
  /** 4 個槽有沒有合符（前 3 個基本、第 4 個挑戰） */
  slots: [boolean, boolean, boolean, boolean];
  /** 合符的數量（= 行動點） */
  count: number;
}

export const EMPTY_TALLY: TallyState = { slots: [false, false, false, false], count: 0 };

export function tallyFromReport(r: TallyReportLike | null): TallyState {
  if (!r) return EMPTY_TALLY;
  const ap = Math.max(0, Math.min(TALLY_SLOTS, Math.floor(r.actionPoints)));
  const challenge =
    !r.usedSkeleton && r.basicTotal > 0 && r.basicPassed === r.basicTotal && r.hardTotal > 0 && r.hardPassed === r.hardTotal && ap > 0;
  const basic = Math.max(0, Math.min(BASIC_SLOTS, challenge ? ap - 1 : ap));
  const slots: TallyState['slots'] = [basic > 0, basic > 1, basic > 2, challenge];
  return { slots, count: slots.filter(Boolean).length };
}

/** 這次比上次「新合上」的槽（要播合符動畫的），依序回傳槽的索引 */
export function newlyFilled(prev: TallyState, next: TallyState): number[] {
  const out: number[] = [];
  next.slots.forEach((on, i) => {
    if (on && !prev.slots[i]) out.push(i);
  });
  return out;
}

/** 給螢幕閱讀器的說明 */
export function tallyLabel(state: TallyState, measured: boolean): string {
  if (!measured) return '行動點：尚未執行測資';
  const basic = state.slots.slice(0, BASIC_SLOTS).filter(Boolean).length;
  return `行動點 ${state.count}：基本 ${basic}／${BASIC_SLOTS}，挑戰 ${state.slots[3] ? 1 : 0}／1`;
}
