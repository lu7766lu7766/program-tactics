import type { Level, Trace } from '@pt/contracts';
import { describe, expect, it } from 'vitest';
import { REASON_LABELS, REASON_OPTIONS, buildExitTicket, computeLineVerified, executedLines, previewExitTicketLevel, validateTicketDraft } from './verify';

const steps = [
  { seq: 0, turn: 1, kind: 'exec', line: 8, vars: {} },
  { seq: 1, turn: 1, kind: 'exec', line: 11, vars: {} },
  { seq: 2, turn: 1, kind: 'log', line: 12, text: 'hi' },
  {
    seq: 3,
    turn: 1,
    kind: 'action',
    line: 13,
    unitId: 'knight-01',
    action: { type: 'moveTo', args: [1, 2] },
    result: { ok: true, message: '', apSpent: 1 },
    units: [],
  },
  {
    seq: 4,
    turn: 1,
    kind: 'enemy',
    line: 20,
    unitId: 'slime-01',
    action: { type: 'attack', args: [] },
    result: { ok: true, message: '', apSpent: 1 },
    units: [],
  },
  { seq: 5, turn: 1, kind: 'error', line: 30, column: 1, raw: 'x' },
] as unknown as Trace['steps'];

const level = {
  sampleBug: { bugLine: 2, expectedReason: 'condition', code: '', seed: 42, difficulty: 'normal', actionPointsPerTurn: 3 },
} as unknown as Level;

describe('lineVerified（storage.ts 規則）', () => {
  it('一般出場單：只有 exec／action 的行號算數', () => {
    expect(executedLines({ steps })).toEqual(new Set([8, 11, 13]));
    expect(computeLineVerified({ diagnosedSample: false, trace: { steps }, line: 8 })).toBe(true);
    expect(computeLineVerified({ diagnosedSample: false, trace: { steps }, line: 13 })).toBe(true);
  });

  it('log、enemy、error 的行號不算（沒真的執行到學生的那一行）', () => {
    for (const line of [12, 20, 30, 1, 999]) {
      expect(computeLineVerified({ diagnosedSample: false, trace: { steps }, line })).toBe(false);
    }
  });

  it('診斷範例：line === bugLine 才算', () => {
    expect(computeLineVerified({ diagnosedSample: true, sampleBug: level.sampleBug, line: 2 })).toBe(true);
    expect(computeLineVerified({ diagnosedSample: true, sampleBug: level.sampleBug, line: 3 })).toBe(false);
  });
});

describe('buildExitTicket', () => {
  const trace = { steps, seed: 777 };

  it('一般出場單：帶入 line、stepSeq、battleSeed，不含 reasonMatched', () => {
    const t = buildExitTicket({ level, trace, line: 11, stepSeq: 1, reason: 'stale-variable', note: ' 變數沒有更新所以一直在走路 ', diagnosedSample: false });
    expect(t).toEqual({
      line: 11,
      stepSeq: 1,
      battleSeed: 777,
      reason: 'stale-variable',
      note: '變數沒有更新所以一直在走路',
      diagnosedSample: false,
      lineVerified: true,
    });
    expect('reasonMatched' in t).toBe(false);
  });

  it('診斷範例：算 lineVerified 與 reasonMatched', () => {
    const ok = buildExitTicket({ level, trace, line: 2, stepSeq: 0, reason: 'condition', note: '應該用 <= 而不是 <', diagnosedSample: true });
    expect(ok.lineVerified).toBe(true);
    expect(ok.reasonMatched).toBe(true);
    const bad = buildExitTicket({ level, trace, line: 2, stepSeq: 0, reason: 'bad-number', note: '數字不對喔喔喔', diagnosedSample: true });
    expect(bad.reasonMatched).toBe(false);
    const wrongLine = buildExitTicket({ level, trace, line: 5, stepSeq: 0, reason: 'condition', note: '應該用 <= 而不是 <', diagnosedSample: true });
    expect(wrongLine.lineVerified).toBe(false);
    expect(wrongLine.reasonMatched).toBe(true);
  });

  it('說明超過 100 字會被截斷', () => {
    const t = buildExitTicket({ level, trace, line: 8, stepSeq: 0, reason: 'other', note: '字'.repeat(150), diagnosedSample: false });
    expect(t.note).toHaveLength(100);
  });
});

describe('預覽三級制與表單檢核', () => {
  const base = { line: 8, stepSeq: 0, battleSeed: 1, reason: 'condition' as const, diagnosedSample: false, lineVerified: true };
  it('與 storage.ts 的自動初評一致', () => {
    expect(previewExitTicketLevel({ ...base, note: '一二三四五六七八' })).toBe(2);
    expect(previewExitTicketLevel({ ...base, note: '太短' })).toBe(1);
    expect(previewExitTicketLevel({ ...base, note: '一二三四五六七八', lineVerified: false })).toBe(1);
    expect(previewExitTicketLevel({ ...base, note: '一二三四五六七八', diagnosedSample: true, reasonMatched: false })).toBe(1);
    expect(previewExitTicketLevel({ ...base, note: '一二三四五六七八', diagnosedSample: true, reasonMatched: true })).toBe(2);
  });

  it('validateTicketDraft：缺行號、缺原因、缺說明、太長', () => {
    expect(validateTicketDraft({ line: null, stepSeq: null, reason: 'other', note: 'x' })).toContain('行號');
    expect(validateTicketDraft({ line: 1, stepSeq: 0, reason: null, note: 'x' })).toContain('錯誤原因');
    expect(validateTicketDraft({ line: 1, stepSeq: 0, reason: 'other', note: '  ' })).toContain('說明');
    expect(validateTicketDraft({ line: 1, stepSeq: 0, reason: 'other', note: 'x'.repeat(101) })).toContain('100');
    expect(validateTicketDraft({ line: 1, stepSeq: 0, reason: 'other', note: '好' })).toBeNull();
  });

  it('六種錯因都有中文標籤', () => {
    expect(REASON_OPTIONS).toHaveLength(6);
    expect(REASON_LABELS.condition).toBe('條件寫錯');
    for (const o of REASON_OPTIONS) expect(/[一-鿿]/.test(o.label)).toBe(true);
  });
});
