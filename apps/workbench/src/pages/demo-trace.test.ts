import { describe, expect, it } from 'vitest';
import { buildTransition } from '../replay/board-anim';
import { ReplayModel } from '../replay/replay-model';
import { rawLevels } from '../test-support/raw-levels';
import { DEMO_CODE, DEMO_FRAME_MS, DEMO_GAP_MS, DEMO_HOLD_MS, buildDemoTrace, demoStillFrame } from './demo-trace';
import { leakCandidateLines, publicLineSet } from '../solution-leak';

describe('登入頁主視覺的示範重播', () => {
  const trace = buildDemoTrace();
  const model = new ReplayModel(trace);

  it('騎兵走向黃巾兵、攻擊、獲勝：最後一格黃巾兵倒下、騎兵還活著', () => {
    const last = model.frame(model.length - 1);
    const hero = last.units.find((u) => u.id === 'knight-01');
    const foe = last.units.find((u) => u.id === 'slime-01');
    expect(hero?.alive).toBe(true);
    expect(foe?.alive).toBe(false);
    expect(foe?.name).toBe('黃巾兵');
    expect(trace.result.outcome).toBe('win');
  });
  it('示範是 v1 形式：schemaVersion 為 1，且沒有 event 步驟', () => {
    expect(trace.schemaVersion).toBe(1);
    expect(trace.steps.some((s) => s.kind === 'event')).toBe(false);
  });
  it('騎兵確實走過去（x 變大）才攻擊', () => {
    const xs = model.frames.map((f) => f.units.find((u) => u.id === 'knight-01')?.x ?? -1);
    expect(xs[0]).toBe(0);
    expect(Math.max(...xs)).toBeGreaterThan(3);
    const firstAttack = model.frames.findIndex((f) => f.step?.kind === 'action' && f.step.action.type === 'attack');
    const firstMove = model.frames.findIndex((f) => f.step?.kind === 'action' && f.step.action.type === 'moveTo');
    expect(firstMove).toBeGreaterThan(0);
    expect(firstAttack).toBeGreaterThan(firstMove);
  });
  it('每個 exec／action 的行號都在示範程式範圍內；步驟 seq 連續', () => {
    const lines = DEMO_CODE.split('\n').length;
    trace.steps.forEach((s, i) => {
      expect(s.seq).toBe(i);
      if (s.kind === 'exec' || s.kind === 'action') {
        expect(s.line).toBeGreaterThanOrEqual(1);
        expect(s.line).toBeLessThanOrEqual(lines);
      }
    });
  });
  it('節奏約 7 秒：沒動畫的格 × 每格時間＋走位與攻擊的動畫長度（不含停留）落在 6～9 秒', () => {
    let ms = 0;
    for (let i = 1; i < model.length; i += 1) {
      const tr = buildTransition(model.frame(i - 1).units, model.frame(i));
      ms += tr ? tr.duration + DEMO_GAP_MS : DEMO_FRAME_MS;
    }
    expect(ms).toBeGreaterThanOrEqual(6000);
    expect(ms).toBeLessThanOrEqual(9000);
    expect(DEMO_HOLD_MS).toBeGreaterThan(0);
  });
  it('示範裡有走位、攻擊與倒下的動畫（登入頁播得出來）', () => {
    const trs = model.frames.slice(1).map((f, i) => buildTransition(model.frame(i).units, f));
    expect(trs.filter(Boolean)).toHaveLength(7); // 3 次走位＋4 次攻擊（最後一擊讓黃巾兵倒下）
  });
  it('減少動態時的靜態畫面在範圍內，而且有朱筆圈點（有行號）', () => {
    const i = demoStillFrame(model.length);
    expect(i).toBeGreaterThan(0);
    expect(i).toBeLessThan(model.length);
    expect(model.frame(i).line).not.toBeNull();
  });
  it('示範程式碼和任何一關的標準解都不一樣（否則洩漏檢查會擋下建置）', () => {
    const demoLines = new Set(leakCandidateLines(DEMO_CODE));
    for (const lv of rawLevels) {
      expect(DEMO_CODE.trim()).not.toBe(lv.solution.trim());
      // 和打包時的洩漏檢查同一個標準：關卡公開欄位本來就有的行（例如 function onTurn() {）不算
      const pub = publicLineSet({ ...lv, solution: '', teacherNotes: [] });
      for (const line of leakCandidateLines(lv.solution)) if (!pub.has(line)) expect(demoLines.has(line)).toBe(false);
    }
  });
});
