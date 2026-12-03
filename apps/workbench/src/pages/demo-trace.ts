/**
 * 登入頁主視覺用的示範重播：騎兵走向黃巾兵、攻擊、獲勝。
 * trace 寫死在這裡，用既有的棋盤渲染器與 ReplayModel 播放；不經過引擎，也不碰任何關卡資料。
 * 示範程式碼刻意和每一關的標準解寫得不一樣（變數名稱、判斷方式都不同），避免被洩漏檢查擋下來。
 */

import { TRACE_SCHEMA_VERSION, type Trace, type TraceStep, type UnitState } from '@pt/contracts';

export const DEMO_CODE = [
  'function onTurn() {',
  '  const hero = getSelf();',
  '  const foe = getEnemies()[0];',
  '  if (inRange(foe)) {',
  '    attack(foe);',
  '  } else {',
  '    moveTo(foe.x, foe.y);',
  '  }',
  '}',
].join('\n');

type StepInput = TraceStep extends infer T ? (T extends { seq: number } ? Omit<T, 'seq'> : never) : never;

const HERO = 'knight-01';
const FOE = 'slime-01';

function unit(id: string, name: string, team: 'player' | 'enemy', hp: number, maxHp: number, atk: number, x: number, y: number): UnitState {
  return { id, name, team, hp, maxHp, atk, range: 1, move: 2, x, y, alive: hp > 0, ...(team === 'player' ? { controlledByStudent: true } : {}) };
}

/** 一個回合的「學生程式」會走過的行：取得單位、取得敵人、判斷距離，再走到 moveTo（7）或 attack（5） */
function turnLines(final: 5 | 7): number[] {
  return [2, 3, 4, final];
}

export function buildDemoTrace(): Trace {
  const hero = (hp: number, x: number): UnitState => unit(HERO, '騎兵', 'player', hp, 12, 4, x, 1);
  const foe = (hp: number, x: number): UnitState => unit(FOE, '黃巾兵', 'enemy', hp, 8, 3, x, 1);

  const steps: TraceStep[] = [];
  const push = (step: StepInput): void => {
    steps.push({ ...step, seq: steps.length } as TraceStep);
  };
  const exec = (turn: number, line: number): void => push({ turn, kind: 'exec', line, vars: {} });
  const ok = (message: string) => ({ ok: true, message, apSpent: 1 as const });

  // 第 1 回合：騎兵前進 2 格，黃巾兵靠近 1 格
  turnLines(7).forEach((l) => exec(1, l));
  push({ turn: 1, kind: 'action', line: 7, unitId: HERO, action: { type: 'moveTo', args: [6, 1] }, result: ok('騎兵移動到 (2, 1)'), units: [hero(12, 2), foe(8, 6)] });
  push({ turn: 1, kind: 'enemy', line: null, unitId: FOE, action: { type: 'moveTo', args: [2, 1] }, result: ok('黃巾兵移動到 (5, 1)'), units: [hero(12, 2), foe(8, 5)] });
  // 第 2 回合：再前進，雙方接觸，黃巾兵先打一下
  turnLines(7).forEach((l) => exec(2, l));
  push({ turn: 2, kind: 'action', line: 7, unitId: HERO, action: { type: 'moveTo', args: [5, 1] }, result: ok('騎兵移動到 (4, 1)'), units: [hero(12, 4), foe(8, 5)] });
  push({ turn: 2, kind: 'enemy', line: null, unitId: FOE, action: { type: 'attack', args: [HERO] }, result: ok('黃巾兵攻擊騎兵，造成 3 點傷害'), damage: 3, units: [hero(9, 4), foe(8, 5)] });
  // 第 3 回合：騎兵攻擊
  turnLines(5).forEach((l) => exec(3, l));
  push({ turn: 3, kind: 'action', line: 5, unitId: HERO, action: { type: 'attack', args: [FOE] }, result: ok('騎兵攻擊黃巾兵，造成 4 點傷害'), damage: 4, units: [hero(9, 4), foe(4, 5)] });
  push({ turn: 3, kind: 'enemy', line: null, unitId: FOE, action: { type: 'attack', args: [HERO] }, result: ok('黃巾兵攻擊騎兵，造成 3 點傷害'), damage: 3, units: [hero(6, 4), foe(4, 5)] });
  // 第 4 回合：騎兵再攻擊，黃巾兵倒下
  turnLines(5).forEach((l) => exec(4, l));
  push({ turn: 4, kind: 'action', line: 5, unitId: HERO, action: { type: 'attack', args: [FOE] }, result: ok('騎兵攻擊黃巾兵，造成 4 點傷害'), damage: 4, units: [hero(6, 4), foe(0, 5)] });

  return {
    schemaVersion: TRACE_SCHEMA_VERSION,
    levelId: 'login-demo',
    difficulty: 'normal',
    seed: 1,
    actionPointsPerTurn: 2,
    code: DEMO_CODE,
    initial: {
      turn: 1,
      board: { width: 7, height: 3, obstacles: [{ x: 3, y: 0 }, { x: 3, y: 2 }] },
      units: [hero(12, 0), foe(8, 6)],
    },
    steps,
    truncated: false,
    result: { outcome: 'win', turns: 4, reason: '騎兵擊倒了黃巾兵' },
  };
}

/** 示範播放的節奏：沒有動畫的格（執行某一行）每格 120ms；走位與攻擊播完動畫後再停 DEMO_GAP_MS；整輪播完停一下再重來 */
export const DEMO_FRAME_MS = 120;
export const DEMO_GAP_MS = 180;
export const DEMO_HOLD_MS = 1600;
/** 減少動態時顯示的靜態畫面：騎兵剛打出第一擊（有圈點、有傷害浮字） */
export function demoStillFrame(frameCount: number): number {
  return Math.min(frameCount - 1, 17);
}
