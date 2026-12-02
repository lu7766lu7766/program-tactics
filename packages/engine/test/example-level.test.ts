import { describe, expect, it } from 'vitest';
import { createInlineEngine, runBattleSync, runTestsSync } from '../src';
import { exampleLevel as level } from './helpers';

const sol = level.solution;
const normal = { level, difficulty: 'normal' as const, code: sol, actionPointsPerTurn: 3, seed: 7 };

describe('範例關卡 js-s1-u04：runBattle', () => {
  it('solution 以 3 AP 打 normal 會獲勝', () => {
    const t = runBattleSync(normal);
    expect(t.result.outcome).toBe('win');
    expect(t.result.reason).toContain('擊敗了所有敵人');
    expect(t.steps.some((s) => s.kind === 'error')).toBe(false);
    expect(t.truncated).toBe(false);
  });

  it('同一個 seed 跑兩次，trace 的 JSON 完全相同', () => {
    const a = JSON.stringify(runBattleSync(normal));
    const b = JSON.stringify(runBattleSync({ ...normal }));
    expect(a).toBe(b);
  });

  it('hard（有暴擊、弓箭手 kiter）同 seed 也可重現', () => {
    const input = { ...normal, difficulty: 'hard' as const, seed: 99 };
    expect(JSON.stringify(runBattleSync(input))).toBe(JSON.stringify(runBattleSync(input)));
  });

  it('不同 seed 在有暴擊的 hard 關卡可能得到不同傷害序列（seed 真的有被使用）', () => {
    const outs = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) {
      const t = runBattleSync({ ...normal, difficulty: 'hard', seed });
      outs.add(
        t.steps
          .filter((s) => s.kind === 'action' || s.kind === 'enemy')
          .map((s) => ('damage' in s ? s.damage : ''))
          .join(','),
      );
    }
    expect(outs.size).toBeGreaterThan(1);
  });

  it('trace 結構：schemaVersion、initial、steps 的 seq 為 0 起算的連續索引', () => {
    const t = runBattleSync(normal);
    expect(t.schemaVersion).toBe(1);
    expect(t.levelId).toBe('js-s1-u04');
    expect(t.initial.turn).toBe(1);
    expect(t.initial.units).toHaveLength(2);
    expect(t.code).toBe(sol);
    t.steps.forEach((s, i) => expect(s.seq).toBe(i));
  });

  it('sampleBug 用指定參數跑兩次，trace 完全相同', () => {
    const b = level.sampleBug;
    const input = { level, difficulty: b.difficulty, code: b.code, actionPointsPerTurn: b.actionPointsPerTurn, seed: b.seed };
    const t1 = runBattleSync(input);
    expect(JSON.stringify(t1)).toBe(JSON.stringify(runBattleSync(input)));
    // bug 版本（距離 < 射程）在距離 1 時不攻擊，所以不會贏
    expect(t1.result.outcome).not.toBe('win');
  });
});

describe('範例關卡 js-s1-u04：runTests', () => {
  it('solution：basic 3/3、hard 1/1、AP 4', () => {
    const r = runTestsSync({ level, code: sol, usedSkeleton: false });
    expect(r.basicPassed).toBe(3);
    expect(r.basicTotal).toBe(3);
    expect(r.hardPassed).toBe(1);
    expect(r.hardTotal).toBe(1);
    expect(r.actionPoints).toBe(4);
    expect(r.results.every((x) => x.passed)).toBe(true);
  });

  it('skeleton 空格換成 me.range、usedSkeleton=true → AP 1', () => {
    const filled = level.skeleton.code.replace('/*__*/', 'me.range');
    const r = runTestsSync({ level, code: filled, usedSkeleton: true });
    expect(r.basicPassed).toBe(3);
    expect(r.actionPoints).toBe(1);
  });

  it('skeleton 空格沒填（語法錯誤）→ 每題都有 error、AP 0', () => {
    const r = runTestsSync({ level, code: level.skeleton.code, usedSkeleton: true });
    expect(r.actionPoints).toBe(0);
    expect(r.results.every((x) => !x.passed && x.error?.raw.startsWith('SyntaxError'))).toBe(true);
  });

  it('sampleBug 至少錯一題 basic', () => {
    const r = runTestsSync({ level, code: level.sampleBug.code, usedSkeleton: false });
    expect(r.basicPassed).toBeLessThan(r.basicTotal);
    const failed = r.results.filter((x) => !x.passed);
    expect(failed.length).toBeGreaterThan(0);
    expect(failed[0]?.message).toMatch(/期望 .+，得到 .+/);
  });
});

describe('inline Engine', () => {
  it('實作 Engine 介面（runTests / runBattle / check）', async () => {
    const e = createInlineEngine();
    expect((await e.runTests({ level, code: sol, usedSkeleton: false })).actionPoints).toBe(4);
    expect((await e.runBattle(normal)).result.outcome).toBe('win');
    expect(await e.check(sol)).toEqual({ ok: true });
    const bad = await e.check('let = ;');
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.raw).toMatch(/^SyntaxError: /);
      expect(bad.line).toBe(1);
      expect(bad.column).toBeGreaterThan(0);
    }
  });
});
