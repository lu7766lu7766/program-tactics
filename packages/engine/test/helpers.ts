import type { BattleSpec, Level, LevelSchemaVersion, Point, RunBattleInput, SandboxLimits, Trace, TraceStep, UnitSpec } from '@pt/contracts';
import example from '../../contracts/examples/js-s1-u04.json';
import { runBattleSync } from '../src';

export const exampleLevel = example as unknown as Level;

export function unit(partial: Partial<UnitSpec> & Pick<UnitSpec, 'id' | 'team' | 'x' | 'y'>): UnitSpec {
  return { name: partial.id, hp: 10, atk: 2, range: 1, move: 2, ...partial };
}

export const knight = (p: Partial<UnitSpec> = {}): UnitSpec =>
  unit({ id: 'knight-01', name: '騎兵', team: 'player', hp: 20, atk: 4, range: 1, move: 3, x: 0, y: 2, controlledByStudent: true, ...p });

export const slime = (p: Partial<UnitSpec> = {}): UnitSpec =>
  unit({ id: 'slime-01', name: '黃巾兵', team: 'enemy', hp: 10, atk: 2, range: 1, move: 1, x: 7, y: 4, ...p });

export interface CustomBattle {
  units?: UnitSpec[];
  obstacles?: Point[];
  width?: number;
  height?: number;
  enemyAI?: BattleSpec['enemyAI'];
  enemyAp?: number;
  win?: BattleSpec['winCondition'];
  maxTurns?: number;
  crit?: { chance: number; multiplier: number };
  /** 關卡 schemaVersion（預設沿用範例關卡的 1）；2 才啟用生命週期回呼 */
  schemaVersion?: LevelSchemaVersion;
}

/** 以範例關卡為底，換掉 normal 戰場 */
export function makeLevel(c: CustomBattle = {}): Level {
  const battle: BattleSpec = {
    board: { width: c.width ?? 8, height: c.height ?? 5, obstacles: c.obstacles ?? [] },
    units: c.units ?? [knight(), slime()],
    enemyAI: c.enemyAI ?? { builtin: 'idle' },
    enemyActionPointsPerTurn: c.enemyAp ?? 1,
    winCondition: c.win ?? { type: 'eliminate' },
    maxTurns: c.maxTurns ?? 5,
    ...(c.crit ? { rules: { crit: c.crit } } : {}),
  };
  return { ...exampleLevel, schemaVersion: c.schemaVersion ?? exampleLevel.schemaVersion, battles: { normal: battle, hard: battle } };
}

export function battle(
  code: string,
  c: CustomBattle = {},
  extra: Partial<RunBattleInput> & { limits?: Partial<SandboxLimits> } = {},
): Trace {
  return runBattleSync({
    level: makeLevel(c),
    difficulty: 'normal',
    code,
    actionPointsPerTurn: 3,
    seed: 1,
    ...extra,
  });
}

type Step<K extends TraceStep['kind']> = Extract<TraceStep, { kind: K }>;
export function stepsOf<K extends TraceStep['kind']>(t: Trace, kind: K): Step<K>[] {
  return t.steps.filter((s): s is Step<K> => s.kind === kind);
}
export const actions = (t: Trace): Step<'action'>[] => stepsOf(t, 'action');

/** schemaVersion 2 關卡的對戰（啟用生命週期回呼與開戰前建立敵方 slot） */
export const battle2 = (code: string, c: CustomBattle = {}, extra: Parameters<typeof battle>[2] = {}): Trace =>
  battle(code, { ...c, schemaVersion: 2 }, extra);
export const events = (t: Trace): Step<'event'>[] => stepsOf(t, 'event');
export const logs = (t: Trace): string[] => stepsOf(t, 'log').map((l) => l.text);
export const errors = (t: Trace): string[] => stepsOf(t, 'error').map((e) => e.raw);
