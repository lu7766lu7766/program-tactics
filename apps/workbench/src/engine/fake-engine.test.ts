import type { Level, Trace } from '@pt/contracts';
import { EXIT_TICKET_REASONS } from '@pt/contracts';
import { describe, expect, it } from 'vitest';
import { fakeEngineLevel as level } from './fake-level';
import { MockStorage } from '../storage/mock-storage';
import { translateError } from '../errors/translate';
import { executedLines } from '../exit-ticket/verify';
import { FakeEngine, computeActionPoints } from './fake-engine';
import { mulberry32 } from './prng';

const engine = new FakeEngine();
const L: Level = level;

function battle(code: string, ap: number, seed = 1, difficulty: 'normal' | 'hard' = 'normal'): Promise<Trace> {
  return engine.runBattle({ level: L, difficulty, code, actionPointsPerTurn: ap, seed });
}

describe('FakeEngine.check', () => {
  it('標準解與起始程式都能通過語法檢查', async () => {
    expect(await engine.check(L.solution)).toEqual({ ok: true });
    expect(await engine.check(L.starterCode)).toEqual({ ok: true });
  });

  it('全形標點 → 回報行列與原文', async () => {
    const r = await engine.check('function f() {\n  return distance（1, 2);\n}');
    expect(r).toMatchObject({ ok: false, line: 2, raw: 'Invalid or unexpected token' });
  });

  it('括號沒成對', async () => {
    expect(await engine.check('function f() {\n  return 1;\n')).toMatchObject({ ok: false, raw: 'Unexpected end of input' });
    expect(await engine.check('function f() {\n  attack(x;\n}')).toMatchObject({ ok: false, line: 2 });
    expect(await engine.check('let a = 1;\n}')).toMatchObject({ ok: false, line: 2, raw: "Unexpected token '}'" });
  });

  it('字串與註解裡的括號不算', async () => {
    expect(await engine.check('// ( 沒關\nconst s = ")";\nlog(s);')).toEqual({ ok: true });
  });

  it('其他語法錯誤交給 JS 解析器（原文英文）', async () => {
    const r = await engine.check('let 1a = 2;');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(/[a-z]/i.test(r.raw)).toBe(true);
  });

  it('骨架空格沒填 → 語法錯誤', async () => {
    expect((await engine.check(L.skeleton.code)).ok).toBe(false);
  });
});

describe('FakeEngine.runTests', () => {
  it('標準解：全部通過，AP = 4', async () => {
    const r = await engine.runTests({ level: L, code: L.solution, usedSkeleton: false });
    expect(r.basicPassed).toBe(3);
    expect(r.basicTotal).toBe(3);
    expect(r.hardPassed).toBe(1);
    expect(r.hardTotal).toBe(1);
    expect(r.actionPoints).toBe(4);
    expect(r.results.every((x) => x.passed)).toBe(true);
  });

  it('固定回傳 false：basic 只對 t2、hard 也對，但 basic 沒全過 → AP = 1（契約 v1.3），訊息為中文', async () => {
    const code = 'function canAttack(me, enemy) {\n  return false;\n}\nfunction onTurn() {}\n';
    const r = await engine.runTests({ level: L, code, usedSkeleton: false });
    expect(r.results.map((x) => x.passed)).toEqual([false, true, false, true]);
    expect(r.basicPassed).toBe(1);
    expect(r.hardPassed).toBe(1);
    expect(r.actionPoints).toBe(1);
    expect(r.results[0]?.message).toBe('期望 true，得到 false');
  });

  it('範例錯誤（< 而非 <=）：t1、t3 失敗', async () => {
    const r = await engine.runTests({ level: L, code: L.sampleBug.code, usedSkeleton: false });
    expect(r.results.filter((x) => !x.passed).map((x) => x.id)).toEqual(['t1', 't3']);
  });

  it('沒處理陣亡（缺 alive 檢查）→ 只有 hard 題失敗，AP = 3', async () => {
    const code = 'function canAttack(me, enemy) {\n  return distance(me, enemy) <= me.range;\n}\nfunction onTurn() {}\n';
    const r = await engine.runTests({ level: L, code, usedSkeleton: false });
    expect(r.basicPassed).toBe(3);
    expect(r.hardPassed).toBe(0);
    expect(r.actionPoints).toBe(3);
  });

  it('task 模式呼叫 getSelf → ReferenceError，且帶行號，轉譯器能辨識', async () => {
    const code = 'const me = getSelf();\nfunction canAttack(a, b) {\n  return false;\n}\n';
    const r = await engine.runTests({ level: L, code, usedSkeleton: false });
    const err = r.results[0]?.error;
    expect(err?.raw).toContain('getSelf is not defined');
    expect(err?.line).toBe(1);
    expect(translateError(err?.raw ?? '', err?.line ?? null, { mode: 'task' }).kind).toBe('task-mode-api');
  });

  it('函式內讀 undefined 的屬性 → TypeError + 行號', async () => {
    const code = 'function canAttack(me, enemy) {\n  const e = undefined;\n  return e.x === 1;\n}\n';
    const r = await engine.runTests({ level: L, code, usedSkeleton: false });
    const err = r.results[0]?.error;
    expect(err?.raw).toMatch(/Cannot read properties of undefined/);
    expect(err?.line).toBe(3);
  });

  it('無窮迴圈 → 步數超限（轉譯器能辨識）', async () => {
    const r = await engine.runTests({ level: L, code: 'function canAttack() {\n  while (true) {}\n}\n', usedSkeleton: false });
    const err = r.results[0]?.error;
    expect(translateError(err?.raw ?? '', null).kind).toBe('step-limit');
    expect(r.actionPoints).toBe(0);
  });

  it('語法錯誤 → 每題都帶 error、不執行', async () => {
    const r = await engine.runTests({ level: L, code: 'function canAttack( {', usedSkeleton: false });
    expect(r.results.every((x) => x.error)).toBe(true);
  });

  it('使用骨架：全過 basic → 1 AP', async () => {
    const filled = L.skeleton.code.replace('/*__*/', 'me.range');
    const r = await engine.runTests({ level: L, code: filled, usedSkeleton: true });
    expect(r.basicPassed).toBe(3);
    expect(r.actionPoints).toBe(1);
    const wrong = await engine.runTests({ level: L, code: L.skeleton.code.replace('/*__*/', '0'), usedSkeleton: true });
    expect(wrong.actionPoints).toBe(0);
  });

  it('不會被學生程式碰到 window／document', async () => {
    const code = 'function canAttack() {\n  return typeof window === "undefined" && typeof document === "undefined";\n}\n';
    const r = await engine.runTests({ level: L, code, usedSkeleton: false });
    expect(r.results.find((x) => x.id === 't1')?.actual).toBe(true);
  });
});

describe('computeActionPoints（level.ts 規則）', () => {
  it('basicAP = round(passed/total×3)，hard 全過 +1，上限 4', () => {
    const ap = (bp: number, bt: number, hp: number, ht: number, sk = false) =>
      computeActionPoints({ basicPassed: bp, basicTotal: bt, hardPassed: hp, hardTotal: ht, usedSkeleton: sk });
    expect(ap(0, 3, 0, 1)).toBe(0);
    expect(ap(1, 3, 0, 1)).toBe(1);
    expect(ap(2, 3, 0, 1)).toBe(2);
    expect(ap(3, 3, 0, 1)).toBe(3);
    expect(ap(3, 3, 1, 1)).toBe(4);
    expect(ap(3, 3, 0, 0)).toBe(3);
    expect(ap(3, 3, 1, 1, true)).toBe(1);
    expect(ap(2, 3, 1, 1, true)).toBe(0);
  });
});

describe('FakeEngine.runBattle：結構', () => {
  it('標準解在 AP=2 打出 ≥3 回合，且四種步驟（exec／action／enemy／log）都有', async () => {
    const t = await battle(L.solution, 2);
    expect(t.schemaVersion).toBe(1);
    expect(t.result.turns).toBeGreaterThanOrEqual(3);
    expect(t.result.outcome).toBe('win');
    const kinds = new Set(t.steps.map((s) => s.kind));
    for (const k of ['exec', 'action', 'enemy', 'log']) expect(kinds.has(k as never)).toBe(true);
    expect(t.result.reason).toMatch(/[一-鿿]/);
  });

  it('seq 連續、turn 不遞減、units 欄位齊全', async () => {
    const t = await battle(L.solution, 2);
    t.steps.forEach((s, i) => expect(s.seq).toBe(i));
    for (let i = 1; i < t.steps.length; i += 1) expect(t.steps[i]!.turn).toBeGreaterThanOrEqual(t.steps[i - 1]!.turn);
    for (const s of t.steps) {
      if (s.kind === 'action' || s.kind === 'enemy') expect(s.units.length).toBe(t.initial.units.length);
    }
  });

  it('exec 行號都在程式範圍內，且指向 onTurn / canAttack 的實際行', async () => {
    const t = await battle(L.solution, 2);
    const total = L.solution.split('\n').length;
    for (const s of t.steps) if ('line' in s && s.line !== null) expect(s.line).toBeGreaterThanOrEqual(1), expect(s.line).toBeLessThanOrEqual(total);
    const lines = L.solution.split('\n');
    const attackStep = t.steps.find((s) => s.kind === 'action' && s.action.type === 'attack');
    expect(lines[(attackStep as { line: number }).line - 1]).toContain('attack(');
    const moveStep = t.steps.find((s) => s.kind === 'action' && s.action.type === 'moveTo');
    expect(lines[(moveStep as { line: number }).line - 1]).toContain('moveTo(');
  });

  it('同一組 level+code+seed 結果相同（可重現）；hard 暴擊依 seed 變化', async () => {
    const a = await battle(L.solution, 3, 99, 'hard');
    const b = await battle(L.solution, 3, 99, 'hard');
    expect(a).toEqual(b);
    const outcomes = new Set<string>();
    for (let seed = 1; seed <= 15; seed += 1) {
      const t = await battle(L.solution, 3, seed, 'hard');
      outcomes.add(JSON.stringify(t.steps.filter((s) => s.kind === 'action').map((s) => (s as { crit?: boolean }).crit)));
    }
    expect(outcomes.size).toBeGreaterThan(1);
  });

  it('範例錯誤（用 sampleBug 的重現參數）：騎士不攻擊、一路被打 → lose', async () => {
    const sb = L.sampleBug;
    const t = await engine.runBattle({
      level: L,
      difficulty: sb.difficulty,
      code: sb.code,
      actionPointsPerTurn: sb.actionPointsPerTurn,
      seed: sb.seed,
    });
    expect(t.code).toBe(sb.code);
    expect(t.seed).toBe(42);
    expect(t.steps.some((s) => s.kind === 'action' && s.action.type === 'attack' && s.result.ok)).toBe(false);
    expect(t.result.outcome).toBe('lose');
    // bugLine 應該是學生可以點到的、真的被執行過的行
    expect(executedLines(t).has(sb.bugLine)).toBe(true);
    expect(EXIT_TICKET_REASONS).toContain(sb.expectedReason);
  });

  it('語法錯誤 / 無窮迴圈 / 執行期錯誤 → 單一 error 步驟與對應 outcome', async () => {
    const bad = await battle('function canAttack( {', 3);
    expect(bad.result.outcome).toBe('error');
    expect(bad.steps).toHaveLength(1);
    expect(bad.steps[0]?.kind).toBe('error');

    const loop = await battle('function canAttack() {\n  for (;;) {}\n}\nfunction onTurn() {}\n', 3);
    expect(loop.result.outcome).toBe('timeout');

    const rt = await battle(
      'function canAttack(me, enemy) {\n  return enemy.nope.x;\n}\nfunction onTurn() {}\n',
      3,
    );
    expect(rt.result.outcome).toBe('error');
    const err = rt.steps.find((s) => s.kind === 'error');
    expect(err).toMatchObject({ line: 2 });
  });

  it('缺少 onTurn → 錯誤', async () => {
    const t = await battle('function canAttack() {\n  return true;\n}\n', 3);
    expect(t.result.outcome).toBe('error');
  });

  it('maxTraceSteps 超過 → truncated，之後不再記 exec／log', async () => {
    const t = await engine.runBattle({
      level: L,
      difficulty: 'normal',
      code: L.solution,
      actionPointsPerTurn: 1,
      seed: 1,
      limits: { maxTraceSteps: 12 },
    });
    expect(t.truncated).toBe(true);
    expect(t.steps.filter((s) => s.kind === 'exec' || s.kind === 'log').length).toBeLessThanOrEqual(12);
    expect(t.steps.some((s) => s.kind === 'action')).toBe(true);
  });
});

describe('MiniBattle 規則（student-api.ts）', () => {
  it('moveTo 被敵人擋住：走了 ≥1 格 → ok:true + BLOCKED（花 1 AP）；一步都沒走 → ok:false（不花 AP）', async () => {
    const t = await battle(L.solution, 3);
    const moves = t.steps.filter((s) => s.kind === 'action' && s.action.type === 'moveTo');
    const blocked = moves.find((s) => s.kind === 'action' && s.result.reason === 'BLOCKED');
    expect(blocked && blocked.kind === 'action' && blocked.result).toMatchObject({ ok: true, apSpent: 1 });
    const sb = await engine.runBattle({ level: L, difficulty: 'normal', code: L.sampleBug.code, actionPointsPerTurn: 3, seed: 1 });
    const stuck = sb.steps.find((s) => s.kind === 'action' && s.result.reason === 'BLOCKED' && !s.result.ok);
    expect(stuck && stuck.kind === 'action' && stuck.result.apSpent).toBe(0);
  });

  it('學生每回合最多呼叫 4 次 onTurn（AP 很多也一樣）', async () => {
    const t = await battle(L.solution, 10);
    const perTurn = new Map<number, number>();
    for (const s of t.steps) if (s.kind === 'action') perTurn.set(s.turn, (perTurn.get(s.turn) ?? 0) + 1);
    for (const n of perTurn.values()) expect(n).toBeLessThanOrEqual(4);
  });

  it('勝負立即判定：最後一擊後不再有敵方行動', async () => {
    const t = await battle(L.solution, 4);
    expect(t.result.outcome).toBe('win');
    const last = t.steps[t.steps.length - 1];
    expect(last?.kind).toBe('action');
  });
});

describe('mulberry32', () => {
  it('相同 seed 相同序列，且落在 [0,1)', () => {
    const a = mulberry32(5);
    const b = mulberry32(5);
    for (let i = 0; i < 20; i += 1) {
      const v = a();
      expect(v).toBe(b());
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('MockStorage', () => {
  const sub = (id: string) => ({
    kind: 'ai' as const,
    submissionId: id,
    classId: 'c',
    levelId: 'l',
    difficulty: 'normal' as const,
    code: '',
    codeHash: '',
    clientCreatedAt: '',
    clientVersion: '',
    pasteEvents: 0,
  });

  it('冪等：同一個 submissionId 第二次回 duplicate', async () => {
    const s = new MockStorage();
    expect(await s.submit(sub('a'))).toEqual({ ok: true });
    expect(await s.submit(sub('a'))).toEqual({ ok: true, duplicate: true });
    expect(s.submissions).toHaveLength(1);
  });

  it('busyFirstN：前 N 次回 retryAfterMs', async () => {
    const s = new MockStorage({ busyFirstN: 2, retryAfterMs: 50 });
    expect(await s.submit(sub('a'))).toMatchObject({ ok: false, retryAfterMs: 50 });
    expect(await s.submit(sub('a'))).toMatchObject({ ok: false });
    expect(await s.submit(sub('a'))).toEqual({ ok: true });
  });

  it('老師功能：學生角色會被拒絕', async () => {
    await expect(new MockStorage().exportGradesCsv('c')).rejects.toThrow();
    await expect(new MockStorage({ role: 'teacher' }).exportGradesCsv('c')).resolves.toContain('email');
  });
});
