/**
 * 端對端煙霧測試：用真引擎（createInlineEngine）把 index.json 裡每一關（不寫死數量）的學生流程完整跑一遍。
 * 測資 → 對戰 → 重播 → 出場單（一般與 sampleBug 診斷）→ 組成提交資料。
 */
import type { Level } from '@pt/contracts';
import { createInlineEngine } from '@pt/engine';
import { describe, expect, it } from 'vitest';
import { buildExitTicket, executedLines, previewExitTicketLevel } from './exit-ticket/verify';
import { getLevel, listLevelEntries } from './level-source';
import { indexedLevels, solutionOf, starterOf } from './test-support/raw-levels';
import { ReplayModel } from './replay/replay-model';
import { buildBattleSubmission, buildExitTicketSubmission, buildTestsSubmission } from './submit/build';
import { deriveSeed, runBatch } from './teacher/batch';
import { demoClassAIs } from './storage/demo-data';

const engine = createInlineEngine();
const levels = listLevelEntries({ all: true }).map((e) => [e.id, getLevel(e.id) as Level] as const);
const info = (level: Level, code: string) => ({ classId: 'c101', levelId: level.id, difficulty: 'normal' as const, code, pasteEvents: 0 });

describe('關卡來源', () => {
  it('index.json 裡 JS 上、下學期的每一關都在', () => {
    const wanted = indexedLevels
      .filter((l) => l.course === 'js' && (l.semester === 1 || l.semester === 2))
      .sort((a, b) => a.semester - b.semester || a.unit - b.unit)
      .map((l) => l.id);
    expect(wanted.length).toBeGreaterThan(0);
    expect(levels.map(([id]) => id)).toEqual(wanted);
  });
});

describe.each(levels)('%s 端對端', (_id, level) => {
  it('起始碼 runTests → AP 0；標準解 → AP 4', async () => {
    const starter = await engine.runTests({ level, code: starterOf(level), usedSkeleton: false });
    expect(starter.basicPassed, JSON.stringify(starter.results)).toBe(0);
    expect(starter.actionPoints).toBe(0);

    const solved = await engine.runTests({ level, code: solutionOf(level), usedSkeleton: false });
    expect(solved.results.filter((r) => !r.passed)).toEqual([]);
    expect(solved.actionPoints).toBe(4);
    expect(buildTestsSubmission(info(level, solutionOf(level)), solved).kind).toBe('tests');
  });

  it('標準解 runBattle normal（用測資換到的 AP）→ 勝利，重播能走完', async () => {
    const report = await engine.runTests({ level, code: solutionOf(level), usedSkeleton: false });
    const trace = await engine.runBattle({ level, difficulty: 'normal', code: solutionOf(level), actionPointsPerTurn: report.actionPoints, seed: 7 });
    expect(trace.result.outcome, trace.result.reason).toBe('win');
    expect(trace.steps.some((s) => s.kind === 'error')).toBe(false);
    trace.steps.forEach((s, i) => expect(s.seq).toBe(i));

    const model = new ReplayModel(trace);
    expect(model.length).toBe(trace.steps.length + 1);
    // 每一個 exec／action 的行號都落在學生程式的行數內
    const lineCount = trace.code.split('\n').length;
    for (const f of model.frames) if (f.line !== null) expect(f.line).toBeLessThanOrEqual(lineCount);

    expect(buildBattleSubmission(info(level, solutionOf(level)), trace).kind).toBe('battle');
  });

  it('出場單：選一個真的執行過的行號 → lineVerified 為 true；沒執行過的行號為 false', async () => {
    const trace = await engine.runBattle({ level, difficulty: 'normal', code: solutionOf(level), actionPointsPerTurn: 4, seed: 7 });
    const executed = [...executedLines(trace)].sort((a, b) => a - b);
    expect(executed.length).toBeGreaterThan(0);
    const model = new ReplayModel(trace);
    const line = executed[Math.floor(executed.length / 2)] as number;
    const frame = model.nearestFrameOnLine(0, line);
    expect(frame, '重播要能跳到該行').not.toBeNull();
    const stepSeq = (model.frame(frame as number).step as { seq: number }).seq;

    const ticket = buildExitTicket({ level, trace, line, stepSeq, reason: 'condition', note: '這一行的條件寫錯了所以沒有攻擊', diagnosedSample: false });
    expect(ticket.lineVerified).toBe(true);
    expect(ticket.battleSeed).toBe(7);
    expect(previewExitTicketLevel(ticket)).toBe(2);
    expect(buildExitTicketSubmission(info(level, solutionOf(level)), ticket).kind).toBe('exit-ticket');

    const unexecuted = trace.code.split('\n').length + 5;
    const bad = buildExitTicket({ level, trace, line: unexecuted, stepSeq: 0, reason: 'other', note: '亂選的一行', diagnosedSample: false });
    expect(bad.lineVerified).toBe(false);
  });

  it('sampleBug 診斷：用真引擎帶入 seed／difficulty／AP 重現，bugLine 的 lineVerified 為 true', async () => {
    const sb = level.sampleBug;
    const trace = await engine.runBattle({ level, difficulty: sb.difficulty, code: sb.code, actionPointsPerTurn: sb.actionPointsPerTurn, seed: sb.seed });
    expect(trace.seed).toBe(sb.seed);
    expect(trace.difficulty).toBe(sb.difficulty);
    expect(trace.actionPointsPerTurn).toBe(sb.actionPointsPerTurn);
    expect(trace.code).toBe(sb.code);
    expect(trace.steps.some((s) => s.kind === 'error'), '範例 bug 不能是執行錯誤').toBe(false);
    // 可重現：同樣參數再跑一次得到一樣的 trace
    const again = await engine.runBattle({ level, difficulty: sb.difficulty, code: sb.code, actionPointsPerTurn: sb.actionPointsPerTurn, seed: sb.seed });
    expect(again).toEqual(trace);
    // bug 那一行真的在重播裡出現過（學生看得到）
    expect(executedLines(trace).has(sb.bugLine), `bugLine ${sb.bugLine} 要出現在重播裡`).toBe(true);

    const model = new ReplayModel(trace);
    const frame = model.nearestFrameOnLine(0, sb.bugLine) as number;
    const ticket = buildExitTicket({
      level,
      trace,
      line: sb.bugLine,
      stepSeq: (model.frame(frame).step as { seq: number }).seq,
      reason: sb.expectedReason,
      note: '這一行的寫法讓結果不對所以要修',
      diagnosedSample: true,
    });
    expect(ticket.lineVerified).toBe(true);
    expect(ticket.reasonMatched).toBe(true);
    expect(ticket.diagnosedSample).toBe(true);
    expect(previewExitTicketLevel(ticket)).toBe(2);

    const wrongLine = buildExitTicket({ level, trace, line: sb.bugLine + 1, stepSeq: 0, reason: sb.expectedReason, note: '選到別行了所以不對', diagnosedSample: true });
    expect(wrongLine.lineVerified).toBe(false);
  });
});

describe('老師批次結算（真引擎）', () => {
  it('U4：6 份示範 AI 兩兩對戰 → 30 列，沒有失敗，同一 batchId 重跑結果相同', async () => {
    const level = getLevel('js-s1-u04') as Level;
    const base = { level, classId: 'c101', difficulty: 'normal' as const, actionPointsPerTurn: 3, yieldFn: async () => {} };
    const ais = demoClassAIs();
    const a = await runBatch({ ...base, engine, ais, batchId: 'real-run' });
    const b = await runBatch({ ...base, engine, ais, batchId: 'real-run' });
    expect(a.rows).toHaveLength(30);
    expect(a.failures).toEqual([]);
    expect(b.rows).toEqual(a.rows);
    expect(new Set(a.rows.map((r) => r.outcome)).size, '真引擎雙方都跑程式，勝負要有變化').toBeGreaterThan(1);
    expect(a.rows[0]?.seed).toBe(deriveSeed(20_260_101, level.id, a.rows[0]?.playerAlias ?? '', a.rows[0]?.opponentAlias ?? ''));
  });
});
