import { describe, expect, it } from 'vitest';
import type { Difficulty, Level, Trace } from '@pt/contracts';
import { runBattleSync, runTestsSync } from '@pt/engine';
import { BLANK_ANSWERS, NAIVE_ANSWERS, STARTER_WITHOUT_TASK_FUNCTION, applyNaive, blankAnswer } from './fixtures';
import { BLANK, levelFiles } from './load';

/**
 * 用正式引擎（@pt/engine）驗證各關：AP 換算（契約 v1.3）與 PvE 對戰平衡。
 * 與 behavior.test.ts（new Function 對照組）互相印證。
 */

const SEEDS = [1, 2, 3, 4, 5] as const;
const levels = levelFiles.map((f) => [f.level.id, f.level] as const);

const runTests = (level: Level, code: string, usedSkeleton = false) =>
  runTestsSync({ level, code, usedSkeleton });

interface Fight {
  outcome: Trace['result']['outcome'];
  turns: number;
  /** 戰鬥結束時學生單位的剩餘血量與血量上限 */
  hp: number;
  maxHp: number;
  hasError: boolean;
}

function fight(level: Level, difficulty: Difficulty, code: string, ap: number, seed: number): Fight {
  const trace = runBattleSync({ level, difficulty, code, actionPointsPerTurn: ap, seed });
  // 最後一個帶單位快照的步驟（action／enemy）就是結束時的狀態；沒有任何行動就看初始狀態
  let units = trace.initial.units;
  for (const s of trace.steps) if (s.kind === 'action' || s.kind === 'enemy') units = s.units;
  const me = units.find((u) => u.controlledByStudent);
  if (!me) throw new Error(`${level.id} 找不到學生單位`);
  return {
    outcome: trace.result.outcome,
    turns: trace.result.turns,
    hp: me.hp,
    maxHp: me.maxHp,
    hasError: trace.steps.some((s) => s.kind === 'error'),
  };
}

const fights = (level: Level, d: Difficulty, ap: number) => SEEDS.map((seed) => fight(level, d, level.solution, ap, seed));
const wins = (fs: Fight[]) => fs.filter((f) => f.outcome === 'win').length;

describe('正式引擎：AP 換算（契約 v1.3）', () => {
  it.each(levels)('%s：起始碼一題 basic 都不過，AP = 0', (_id, level) => {
    const r = runTests(level, level.starterCode);
    expect(r.basicPassed, JSON.stringify(r.results)).toBe(0);
    expect(r.actionPoints).toBe(0);
  });

  it.each(levels)('%s：標準解 basic 與 hard 全過，AP = 4', (_id, level) => {
    const r = runTests(level, level.solution);
    expect(r.results.filter((x) => !x.passed), JSON.stringify(r.results)).toEqual([]);
    expect(r.actionPoints).toBe(4);
  });

  it.each(levels)('%s：骨架填入正解後（usedSkeleton）AP = 1', (id, level) => {
    const filled = level.skeleton.code.replace(BLANK, blankAnswer(id, level.params));
    expect(filled).not.toContain(BLANK);
    const r = runTests(level, filled, true);
    expect(r.basicPassed).toBe(r.basicTotal);
    expect(r.actionPoints).toBe(1);
  });

  it.each(levels)('%s：骨架沒填空（usedSkeleton）AP = 0', (_id, level) => {
    expect(runTests(level, level.skeleton.code, true).actionPoints).toBe(0);
  });

  it.each(levels)('%s：範例錯誤 sampleBug 至少一題 basic 不過', (_id, level) => {
    const r = runTests(level, level.sampleBug.code);
    expect(r.basicPassed, JSON.stringify(r.results)).toBeLessThan(r.basicTotal);
    // basic 沒全過就不給 bonus：AP 最多 2
    expect(r.actionPoints).toBeLessThanOrEqual(2);
  });

  it.each(levels.filter(([id]) => NAIVE_ANSWERS[id]))('%s：天真解 basic 全過、hard 沒全過，AP = 3', (id, level) => {
    const naive = NAIVE_ANSWERS[id];
    if (!naive) throw new Error('unreachable');
    const r = runTests(level, applyNaive(level.solution, naive, level.params));
    expect(r.basicPassed).toBe(r.basicTotal);
    expect(r.results.filter((x) => !x.passed && level.task.tests.find((t) => t.id === x.id)?.tier === 'hard').map((x) => x.id).sort())
      .toEqual([...naive.failsHard].sort());
    expect(r.actionPoints).toBe(3);
  });
});

describe('正式引擎：程式可正常執行', () => {
  it.each(levels)('%s：標準解在 normal／hard、各 AP 下都沒有執行錯誤', (_id, level) => {
    for (const d of ['normal', 'hard'] as const) {
      for (const ap of [1, 2, 3, 4]) {
        for (const f of fights(level, d, ap)) expect(f.hasError, `${d} AP${ap}`).toBe(false);
      }
    }
  });

  it.each(levels)('%s：範例錯誤的重現參數（seed／難度／AP）能跑完整場戰鬥', (_id, level) => {
    const b = level.sampleBug;
    const t = runBattleSync({ level, difficulty: b.difficulty, code: b.code, actionPointsPerTurn: b.actionPointsPerTurn, seed: b.seed });
    expect(['win', 'lose', 'draw']).toContain(t.result.outcome);
    expect(t.steps.some((s) => s.kind === 'error')).toBe(false);
  });

  it.each(levels)('%s：範例錯誤的重播行為必須與標準解不同（學生看重播才找得到症狀）', (_id, level) => {
    const b = level.sampleBug;
    const observable = (t: Trace) => ({
      outcome: t.result.outcome,
      turns: t.result.turns,
      events: t.steps
        .filter((s) => s.kind === 'action' || s.kind === 'log')
        .map((s) =>
          s.kind === 'action'
            ? { kind: 'action', unitId: s.unitId, action: s.action, ok: s.result.ok, message: s.result.message }
            : { kind: 'log', text: s.text },
        ),
    });
    const bugTrace = runBattleSync({ level, difficulty: b.difficulty, code: b.code, actionPointsPerTurn: b.actionPointsPerTurn, seed: b.seed });
    const solTrace = runBattleSync({ level, difficulty: b.difficulty, code: level.solution, actionPointsPerTurn: b.actionPointsPerTurn, seed: b.seed });
    expect(observable(bugTrace)).not.toEqual(observable(solTrace));
  });

  it.each(levels)('%s：起始碼（什麼都沒改）在戰場上也不會當機', (_id, level) => {
    const t = runBattleSync({ level, difficulty: 'normal', code: level.starterCode, actionPointsPerTurn: 1, seed: 1 });
    // 宣告型關卡（STARTER_WITHOUT_TASK_FUNCTION，例如 U9）的起始碼 onTurn 呼叫了還沒宣告的函式，
    // 引擎回報 error 是預期的（學生還沒動手寫）；其他關卡仍然不可以 error。
    const allowed = STARTER_WITHOUT_TASK_FUNCTION.has(level.id) ? ['win', 'lose', 'draw', 'error'] : ['win', 'lose', 'draw'];
    expect(allowed).toContain(t.result.outcome);
    // 白名單關卡允許 error，但必須是「任務函式還沒宣告」造成的（raw 訊息含函式名稱），不能是別的錯
    if (t.result.outcome === 'error') {
      expect(STARTER_WITHOUT_TASK_FUNCTION.has(level.id)).toBe(true);
      const err = t.steps.find((s) => s.kind === 'error');
      expect(err && err.kind === 'error' ? err.raw : '', 'error 的原始訊息要含任務函式名稱').toContain(level.task.functionName);
    }
  });
});

describe('正式引擎：對戰平衡（標準解，seed 1–5）', () => {
  describe.each(levels)('%s normal', (id, level) => {
    it('AP 1～4 都全勝（保底骨架只給 1 AP，落後的學生不能卡關）', () => {
      for (const ap of [1, 2, 3, 4]) expect(wins(fights(level, 'normal', ap)), `AP${ap}`).toBe(SEEDS.length);
    });

    // 單位 1 是破冰關，維持寬鬆；單位 2–4 要讓多拿 AP 有感
    if (id !== 'js-s1-u01') {
      it('AP 1 險勝：贏的時候學生單位剩餘血量 ≤ 最大血量的 40%', () => {
        for (const f of fights(level, 'normal', 1)) {
          expect(f.outcome).toBe('win');
          expect(f.hp).toBeGreaterThan(0);
          expect(f.hp / f.maxHp, `剩 ${f.hp}/${f.maxHp}`).toBeLessThanOrEqual(0.4);
        }
      });

      it('AP 3 快勝：比 AP 1 少至少 2 回合，且輕鬆（剩餘血量 ≥ 60%）', () => {
        const slow = fights(level, 'normal', 1);
        const quick = fights(level, 'normal', 3);
        SEEDS.forEach((_s, i) => {
          const a = slow[i] as Fight;
          const b = quick[i] as Fight;
          expect(b.outcome).toBe('win');
          expect(b.turns, `AP1 ${a.turns} 回合、AP3 ${b.turns} 回合`).toBeLessThanOrEqual(a.turns - 2);
          expect(b.hp / b.maxHp, `剩 ${b.hp}/${b.maxHp}`).toBeGreaterThanOrEqual(0.6);
        });
      });
    }
  });

  describe.each(levels)('%s hard', (id, level) => {
    if (id !== 'js-s1-u01') {
      it('AP 1 全敗（0/5 勝）', () => {
        expect(wins(fights(level, 'hard', 1))).toBe(0);
      });

      it('AP 2 以上至少 4/5 勝', () => {
        for (const ap of [2, 3, 4]) expect(wins(fights(level, 'hard', ap)), `AP${ap}`).toBeGreaterThanOrEqual(4);
      });
    } else {
      it('單位 1（破冰關）不限制勝率，只要能分出勝負、不出錯', () => {
        for (const ap of [1, 2, 3, 4]) {
          for (const f of fights(level, 'hard', ap)) expect(f.hasError).toBe(false);
        }
      });
    }
  });
});
