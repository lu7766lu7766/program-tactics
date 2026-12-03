import type { ClassInfo, Submission } from '@pt/contracts';
import { describe, expect, it } from 'vitest';
import { RpcError } from './storage/rpc-error';
import { canSubmitIn, classIdOf, gateEnqueue, type PlayContext } from './play-context';
import { buildBattleSubmission, buildExitTicketSubmission, buildTestsSubmission } from './submit/build';
import { SubmitQueue } from './submit/queue';
import { MemoryKv } from './util/kv';

const cls = (archived = false): ClassInfo => ({ classId: 'c1', name: '班', myRole: 'student', alias: 'al', archived });
const free: PlayContext = { mode: 'free' };

const info = { classId: 'c1', levelId: 'js-s1-u01', difficulty: 'normal' as const, code: 'x', pasteEvents: 0 };
const submissions = (): Submission[] => [
  buildTestsSubmission(info, { levelId: 'js-s1-u01', usedSkeleton: false, results: [], basicPassed: 1, basicTotal: 3, hardPassed: 0, hardTotal: 1, actionPoints: 1 }),
  buildBattleSubmission(info, { seed: 1, difficulty: 'normal', code: 'x', actionPointsPerTurn: 1, result: { outcome: 'win', turns: 2, reason: '' }, steps: [] } as never),
  buildExitTicketSubmission(info, { line: 1, stepSeq: 0, battleSeed: 1, reason: 'condition', note: 'n', diagnosedSample: false, lineVerified: true }),
];

function realQueue(spy: { submit: Submission[]; other: string[] }) {
  const storage = {
    async submit(s: Submission) {
      spy.submit.push(s);
      return { ok: true as const };
    },
  };
  return new SubmitQueue({ storage, kv: new MemoryKv() });
}

describe('canSubmitIn／classIdOf', () => {
  it('只有「班級且未封存」可以提交', () => {
    expect(canSubmitIn({ mode: 'class', cls: cls(false) })).toBe(true);
    expect(canSubmitIn({ mode: 'class', cls: cls(true) })).toBe(false);
    expect(canSubmitIn(free)).toBe(false);
    expect(classIdOf({ mode: 'class', cls: cls() })).toBe('c1');
    expect(classIdOf(free)).toBeNull();
  });
});

describe('自由練習不呼叫 submit', () => {
  it('自由練習：測資、對戰、出場單三種提交都不會進佇列，storage.submit 一次都沒被呼叫', async () => {
    const spy = { submit: [] as Submission[], other: [] as string[] };
    const queue = realQueue(spy);
    const enqueue = gateEnqueue(free, queue);
    for (const s of submissions()) expect(enqueue(s)).toBe(false);
    await new Promise((r) => setTimeout(r, 0));
    expect(spy.submit).toHaveLength(0);
    expect(queue.snapshot()).toMatchObject({ pending: 0, failed: 0, sent: 0 });
  });

  it('已結束（封存）的班級：同樣不送出', async () => {
    const spy = { submit: [] as Submission[], other: [] as string[] };
    const enqueue = gateEnqueue({ mode: 'class', cls: cls(true) }, realQueue(spy));
    for (const s of submissions()) expect(enqueue(s)).toBe(false);
    await new Promise((r) => setTimeout(r, 0));
    expect(spy.submit).toHaveLength(0);
  });

  it('對照組：進行中的班級會送出全部三種提交', async () => {
    const spy = { submit: [] as Submission[], other: [] as string[] };
    const enqueue = gateEnqueue({ mode: 'class', cls: cls(false) }, realQueue(spy));
    for (const s of submissions()) expect(enqueue(s)).toBe(true);
    await new Promise((r) => setTimeout(r, 0));
    expect(spy.submit.map((s) => s.kind)).toEqual(['tests', 'battle', 'exit-ticket']);
    expect(spy.submit.every((s) => s.classId === 'c1')).toBe(true);
  });

  it('封存班後端回 FORBIDDEN（例如老師在學生還開著頁面時封存）→ 標記失敗，不重試', async () => {
    const queue = new SubmitQueue({ storage: { submit: async () => { throw new RpcError('FORBIDDEN', 'archived'); } }, kv: new MemoryKv() });
    gateEnqueue({ mode: 'class', cls: cls(false) }, queue)(submissions()[0] as Submission);
    await new Promise((r) => setTimeout(r, 0));
    expect(queue.snapshot()).toMatchObject({ failed: 1, pending: 0 });
  });
});
