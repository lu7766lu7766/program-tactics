import type { BattleSpec, Level, Point, RunBattleInput, SandboxLimits, Trace, TraceStep, UnitSpec } from '@pt/contracts';
import example from '../../contracts/examples/js-s1-u04.json';
import { runBattleSync } from '../src';

export const exampleLevel = example as unknown as Level;

export function unit(partial: Partial<UnitSpec> & Pick<UnitSpec, 'id' | 'team' | 'x' | 'y'>): UnitSpec {
  return { name: partial.id, hp: 10, atk: 2, range: 1, move: 2, ...partial };
}

export const knight = (p: Partial<UnitSpec> = {}): UnitSpec =>
  unit({ id: 'knight-01', name: '騎士', team: 'player', hp: 20, atk: 4, range: 1, move: 3, x: 0, y: 2, controlledByStudent: true, ...p });

export const slime = (p: Partial<UnitSpec> = {}): UnitSpec =>
  unit({ id: 'slime-01', name: '史萊姆', team: 'enemy', hp: 10, atk: 2, range: 1, move: 1, x: 7, y: 4, ...p });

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
  return { ...exampleLevel, battles: { normal: battle, hard: battle } };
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
