import type { BattleSpec, Level, Trace } from '@pt/contracts';
import { runBattleSync } from '@pt/engine';
import { beforeAll, describe, expect, it } from 'vitest';
import { executedLines } from '../exit-ticket/verify';
import { FakeEngine } from '../engine/fake-engine';
import { fakeEngineLevel as level } from '../engine/fake-level';
import { getLevel } from '../level-source';
import { ReplayModel, describeStep, formatVarValue } from './replay-model';

let trace: Trace;
let model: ReplayModel;

beforeAll(async () => {
  trace = await new FakeEngine().runBattle({ level, difficulty: 'normal', code: (level as unknown as { solution: string }).solution, actionPointsPerTurn: 2, seed: 7 });
  model = new ReplayModel(trace);
});

describe('ReplayModel', () => {
  it('時間軸比步驟多一格（第 0 格＝初始盤面）', () => {
    expect(model.length).toBe(trace.steps.length + 1);
    expect(model.frame(0).step).toBeNull();
    expect(model.frame(0).units).toEqual(trace.initial.units);
    expect(model.frame(1).step).toBe(trace.steps[0]);
  });

  it('單位位置取自最近一個 action／enemy 步驟', () => {
    const idx = model.frames.findIndex((f) => f.step?.kind === 'action');
    const step = model.frame(idx).step;
    if (step?.kind !== 'action') throw new Error('x');
    expect(model.frame(idx).units).toEqual(step.units);
    // action 之後遇到 exec，單位位置不變
    const after = model.frame(idx + 1);
    expect(after.step?.kind === 'exec' ? after.units : model.frame(idx).units).toEqual(model.frame(idx).units);
  });

  it('exec 步驟：line 與 vars 對應；action／enemy 沿用上一個 exec 的 vars', () => {
    const execIdx = model.frames.findIndex((f) => f.step?.kind === 'exec' && Object.keys(f.vars).length > 0);
    const f = model.frame(execIdx);
    expect(f.line).toBe((f.step as { line: number }).line);
    expect(Object.keys(f.vars)).toContain('me');
    const actIdx = model.frames.findIndex((f2) => f2.step?.kind === 'action');
    expect(Object.keys(model.frame(actIdx).vars)).toContain('me');
    expect(model.frame(actIdx).vars).toEqual((model.frames.slice(0, actIdx).reverse().find((x) => x.step?.kind === 'exec') as { vars: unknown }).vars);
  });

  it('changedVars：新變數與值改變的變數有標出來', () => {
    const idx = model.frames.findIndex((f) => f.step?.kind === 'exec' && f.vars && 'enemy' in f.vars);
    expect(model.frame(idx).changedVars).toContain('enemy');
  });

  it('攻擊造成的傷害會記在該格（盤面浮字）', () => {
    const idx = model.frames.findIndex((f) => f.step?.kind === 'action' && f.step.action.type === 'attack' && f.step.result.ok);
    expect(model.frame(idx).damage[0]).toMatchObject({ unitId: 'slime-01', amount: 4 });
  });

  it('敵方內建 AI 沒有行號 → line 為 null', () => {
    const idx = model.frames.findIndex((f) => f.step?.kind === 'enemy');
    expect(model.frame(idx).line).toBeNull();
    expect(model.frame(idx).actingUnitId).toBe('slime-01');
  });

  it('nextAction 往前往後跳到行動格', () => {
    const first = model.nextAction(0, 1) as number;
    expect(['action', 'enemy']).toContain(model.frame(first).step?.kind);
    expect(model.nextAction(first, -1)).toBeNull();
    const second = model.nextAction(first, 1) as number;
    expect(second).toBeGreaterThan(first);
    expect(model.nextAction(second, -1)).toBe(first);
  });

  it('nearestFrameOnLine：找最近一個顯示該行的 exec／action；沒有執行過的行回 null', () => {
    const moveLine = (trace.steps.find((s) => s.kind === 'action') as { line: number }).line;
    const hit = model.nearestFrameOnLine(0, moveLine);
    expect(hit).not.toBeNull();
    expect(model.frame(hit as number).line).toBe(moveLine);
    expect(model.nearestFrameOnLine(0, 999)).toBeNull();
  });

  it('logsUpTo：只含到目前為止的 log', () => {
    const firstLog = model.frames.findIndex((f) => f.step?.kind === 'log');
    expect(model.logsUpTo(firstLog - 1)).toHaveLength(0);
    expect(model.logsUpTo(firstLog)).toHaveLength(1);
    expect(model.logsUpTo(model.length - 1).length).toBeGreaterThan(1);
  });
});

describe('描述與格式化', () => {
  it('describeStep 一律中文', () => {
    for (const s of [null, ...trace.steps.slice(0, 30)]) expect(/[一-鿿]/.test(describeStep(trace, s))).toBe(true);
  });

  it('formatVarValue', () => {
    expect(formatVarValue(3)).toBe('3');
    expect(formatVarValue('a')).toBe('"a"');
    expect(formatVarValue(null)).toBe('null');
    expect(formatVarValue({ x: 1, y: 2 })).toBe('{x: 1, y: 2}');
    expect(formatVarValue([1, 2])).toBe('[1, 2]');
  });
});

describe('v2 生命週期 event 步驟（真引擎）：敵方回合內學生受攻擊觸發 onDamaged', () => {
  const unit = (o: object) => ({ hp: 10, atk: 2, range: 1, move: 2, ...o });
  const spec = {
    board: { width: 8, height: 5, obstacles: [] },
    units: [
      unit({ id: 'knight-01', name: '騎兵', team: 'player', hp: 20, atk: 4, move: 3, x: 0, y: 2, controlledByStudent: true }),
      unit({ id: 'slime-01', name: '黃巾兵', team: 'enemy', atk: 3, move: 1, x: 1, y: 2 }),
    ],
    enemyAI: { builtin: 'chaser' },
    enemyActionPointsPerTurn: 1,
    winCondition: { type: 'eliminate' },
    maxTurns: 2,
  } as unknown as BattleSpec;
  // 以真實的 u04 為底，換成 v2 與小戰場；onDamaged 在第 1～3 行，onTurn 在第 5～8 行
  const v2Level = { ...(getLevel('js-s1-u04') as unknown as Level), schemaVersion: 2, battles: { normal: spec, hard: spec } } as Level;
  const code = ['function onDamaged(info) {', '  const left = info.hpAfter;', "  log('hp ' + left);", '}', 'function onTurn() {', '  const me = getSelf();', '  moveTo(me.x, me.y);', '}'].join('\n');
  const t = runBattleSync({ level: v2Level, difficulty: 'normal', code, actionPointsPerTurn: 1, seed: 1 });
  const m = new ReplayModel(t);
  const kinds = t.steps.map((s) => s.kind);

  it('步驟順序：敵方 enemy → event → 回呼內 exec／log → 下一回合 onTurn 的 exec（event 穿插在 enemy 與學生 exec 之間）', () => {
    expect(t.schemaVersion).toBe(2);
    expect(kinds).toEqual(['exec', 'exec', 'action', 'enemy', 'event', 'exec', 'exec', 'log', 'exec', 'exec', 'action', 'enemy', 'event', 'exec', 'exec', 'log']);
    t.steps.forEach((s, i) => expect(s.seq).toBe(i));
    expect(m.length).toBe(t.steps.length + 1);
  });

  it('每一格 line：exec／action 對應原始碼行號；enemy 與 event 為 null，且不拿來高亮學生的程式', () => {
    const lines = m.frames.map((f) => f.line);
    expect(lines).toEqual([null, 6, 7, 7, null, null, 2, 3, 3, 6, 7, 7, null, null, 2, 3, 3]);
    for (const f of m.frames) if (f.step?.kind === 'event' || f.step?.kind === 'enemy') expect(f.line).toBeNull();
  });

  it('vars／changedVars：event 步驟沿用前一個 exec 的變數（不當成變動）；回呼內 exec 才換成回呼的區域變數', () => {
    const evIdx = kinds.indexOf('event') + 1;
    expect(Object.keys(m.frame(evIdx - 1).vars)).toEqual(['me']); // enemy 步驟沿用 onTurn 的變數
    expect(m.frame(evIdx).vars).toEqual(m.frame(evIdx - 1).vars);
    expect(m.frame(evIdx).changedVars).toEqual([]);
    expect(m.frame(evIdx + 1).changedVars).toEqual(['info']);
    expect(Object.keys(m.frame(evIdx + 1).vars)).toEqual(['info']);
    expect(m.frame(evIdx + 2).changedVars).toEqual(['left']);
    expect(Object.keys(m.frame(evIdx + 2).vars)).toEqual(['info', 'left']);
    expect(m.frame(evIdx + 2).vars.left).toBe(17);
  });

  it('actingUnitId／damage／單位血量：enemy 步驟有行動者與傷害浮字；event 與其後的 exec 不重複算傷害，單位沿用', () => {
    const enemyIdx = kinds.indexOf('enemy') + 1;
    const evIdx = enemyIdx + 1;
    expect(m.frame(enemyIdx).actingUnitId).toBe('slime-01');
    expect(m.frame(enemyIdx).damage).toEqual([{ unitId: 'knight-01', amount: 3, crit: false }]);
    expect(m.frame(enemyIdx).units.find((u) => u.id === 'knight-01')?.hp).toBe(17);
    expect(m.frame(evIdx).actingUnitId).toBeNull();
    expect(m.frame(evIdx).damage).toEqual([]);
    expect(m.frame(evIdx).units).toEqual(m.frame(enemyIdx).units);
    expect(m.frame(evIdx + 1).units).toEqual(m.frame(enemyIdx).units);
    // 第二輪：血量 14
    const enemy2 = kinds.indexOf('enemy', enemyIdx) + 1;
    expect(m.frame(enemy2).units.find((u) => u.id === 'knight-01')?.hp).toBe(14);
    expect(m.frame(enemy2 + 1).step?.kind).toBe('event');
    expect(m.frame(enemy2 + 1).turn).toBe(m.frame(enemy2).turn);
  });

  it('logsUpTo：event 與 log 依時間順序收錄（event 在回呼的 log 之前）', () => {
    const evIdx = kinds.indexOf('event') + 1;
    expect(m.logsUpTo(evIdx - 1)).toEqual([]);
    expect(m.logsUpTo(evIdx).map((l) => l.kind)).toEqual(['event']);
    expect(m.logsUpTo(evIdx + 2).map((l) => l.kind)).toEqual(['event']); // 回呼的 exec 還沒到 log
    expect(m.logsUpTo(evIdx + 3).map((l) => l.kind)).toEqual(['event', 'log']);
    const all = m.logsUpTo(m.length - 1);
    expect(all.map((l) => l.kind)).toEqual(['event', 'log', 'event', 'log']);
    const first = all[0];
    expect(first?.kind === 'event' && first.event).toBe('onDamaged');
    expect(first?.kind === 'event' && first.unitId).toBe('knight-01');
  });

  it('describeStep：event 一律「事件：…」；enemy／exec／log 說明不受影響', () => {
    const evIdx = kinds.indexOf('event') + 1;
    expect(describeStep(t, m.frame(evIdx).step)).toBe('事件：受到黃巾兵攻擊，扣 3 點傷害（剩餘 17 HP）');
    expect(describeStep(t, m.frame(evIdx - 1).step)).toBe('黃巾兵攻擊騎兵，造成 3 點傷害，騎兵剩下 17 HP');
    expect(describeStep(t, m.frame(evIdx + 1).step)).toBe('執行第 2 行');
    expect(describeStep(t, m.frame(evIdx + 3).step)).toBe('紀錄：hp 17');
  });

  it('executedLines／nearestFrameOnLine 只看 exec／action：回呼裡的行會被找到，event 與 enemy 格不會被當成目標', () => {
    const evIdx = kinds.indexOf('event') + 1;
    const hit = m.nearestFrameOnLine(evIdx, 2);
    expect(hit).toBe(evIdx + 1);
    expect(m.frame(hit as number).step?.kind).toBe('exec');
    // 從 event 格往 onTurn 的第 7 行找：離得最近的是前面的 action 格，不是 event／enemy
    const near7 = m.nearestFrameOnLine(evIdx, 7) as number;
    expect(['exec', 'action']).toContain(m.frame(near7).step?.kind);
    expect(m.frame(near7).line).toBe(7);
    // 所有 hit 都不會停在 event 格
    for (let i = 0; i < m.length; i += 1) {
      for (const line of [1, 2, 3, 6, 7]) {
        const h = m.nearestFrameOnLine(i, line);
        if (h !== null) expect(['exec', 'action']).toContain(m.frame(h).step?.kind);
      }
    }
    expect([...executedLines(t)].sort((a, b) => a - b)).toEqual([2, 3, 6, 7]); // event 不帶行號，不會被算成「執行過的行」
    expect(m.nextAction(evIdx - 2, 1)).toBe(evIdx - 1); // action → enemy 的導覽不被 event 干擾
  });
});
