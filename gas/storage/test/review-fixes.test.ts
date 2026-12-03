import { JOIN_MAX_FAILURES, type ExitTicket, type RpcResponse, type Submission } from '@pt/contracts';
import { describe, expect, it } from 'vitest';
import { SHEET_NAMES, computeExitTicketLevel } from '../src';
import { LEVEL_1, aiSubmission, createWorld, joinStudent, sheetRows, testsSubmission } from './fixtures';

const VALID_TICKET: ExitTicket = {
  line: 8,
  stepSeq: 10,
  battleSeed: 99,
  reason: 'condition',
  note: '條件判斷少了等號，導致邊界格沒有攻擊',
  diagnosedSample: false,
  lineVerified: true,
};

function ticketSubmission(classId: string, id: string, ticket: unknown): Submission {
  return {
    ...aiSubmission(classId, id, 'function onTurn() {}', LEVEL_1),
    kind: 'exit-ticket',
    ticket,
  } as unknown as Submission;
}

function battleSubmission(classId: string, id: string, summary: unknown): Submission {
  return {
    ...aiSubmission(classId, id, 'function onTurn() {}', LEVEL_1),
    kind: 'battle',
    summary,
  } as unknown as Submission;
}

const VALID_SUMMARY = { seed: 7, actionPointsPerTurn: 3, outcome: 'win', turns: 12 };

describe('submit：出場單／測資報告／對戰摘要欄位型別驗證（INVALID）', () => {
  it('出場單：ticket 是空物件、缺欄位、型別錯誤、reason 不在清單、note 過長 → 全部被拒', () => {
    const { h, classA } = createWorld();
    const { token } = joinStudent(h, 's1@example.com', classA.joinCode ?? '');
    const id = classA.classId;
    const bad: unknown[] = [
      {},
      { ...VALID_TICKET, line: '8' },
      { ...VALID_TICKET, line: 1.5 },
      { ...VALID_TICKET, stepSeq: Number.NaN },
      { ...VALID_TICKET, battleSeed: null },
      { ...VALID_TICKET, reason: 'whatever' },
      { ...VALID_TICKET, reason: undefined },
      { ...VALID_TICKET, note: 123 },
      { ...VALID_TICKET, note: undefined },
      { ...VALID_TICKET, note: 'x'.repeat(101) },
      { ...VALID_TICKET, diagnosedSample: 'false' },
      { ...VALID_TICKET, lineVerified: 1 },
      { ...VALID_TICKET, reasonMatched: 'yes' },
    ];
    bad.forEach((ticket, i) => {
      expect(h.err(token, 'submit', ticketSubmission(id, `bad-t-${i}`, ticket)).error, `case ${i}`).toBe('INVALID');
    });
    expect(sheetRows(h, SHEET_NAMES.submissions)).toHaveLength(0);
  });

  it('出場單：合法格式（含 note 剛好 100 字、reasonMatched 缺省或 boolean）可通過', () => {
    const { h, classA } = createWorld();
    const { token } = joinStudent(h, 's1@example.com', classA.joinCode ?? '');
    const id = classA.classId;
    h.ok(token, 'submit', ticketSubmission(id, 'ok-t-1', VALID_TICKET));
    h.ok(token, 'submit', ticketSubmission(id, 'ok-t-2', { ...VALID_TICKET, note: 'x'.repeat(100) }));
    h.ok(token, 'submit', ticketSubmission(id, 'ok-t-3', { ...VALID_TICKET, diagnosedSample: true, reasonMatched: false }));
    expect(sheetRows(h, SHEET_NAMES.submissions)).toHaveLength(3);
  });

  it('測資報告：數字欄位非非負整數、usedSkeleton 非 boolean、results 非陣列 → 被拒', () => {
    const { h, classA } = createWorld();
    const { token } = joinStudent(h, 's1@example.com', classA.joinCode ?? '');
    const id = classA.classId;
    const good = {
      levelId: LEVEL_1,
      usedSkeleton: false,
      results: [],
      basicPassed: 3,
      basicTotal: 3,
      hardPassed: 1,
      hardTotal: 1,
      actionPoints: 4,
    };
    const bad: unknown[] = [
      {},
      { ...good, results: 'none' },
      { ...good, results: undefined },
      { ...good, usedSkeleton: 'false' },
      { ...good, basicPassed: -1 },
      { ...good, basicTotal: 2.5 },
      { ...good, hardPassed: '1' },
      { ...good, hardTotal: Number.POSITIVE_INFINITY },
      { ...good, actionPoints: null },
    ];
    bad.forEach((report, i) => {
      const sub = testsSubmission(id, `bad-r-${i}`, { report } as Partial<Submission>);
      expect(h.err(token, 'submit', sub).error, `case ${i}`).toBe('INVALID');
    });
    h.ok(token, 'submit', testsSubmission(id, 'ok-r-1'));
    expect(sheetRows(h, SHEET_NAMES.submissions)).toHaveLength(1);
  });

  it('對戰摘要：欄位型別錯誤、outcome 不合法 → 被拒；合法者通過', () => {
    const { h, classA } = createWorld();
    const { token } = joinStudent(h, 's1@example.com', classA.joinCode ?? '');
    const id = classA.classId;
    const bad: unknown[] = [
      {},
      { ...VALID_SUMMARY, seed: 'a' },
      { ...VALID_SUMMARY, seed: 1.2 },
      { ...VALID_SUMMARY, actionPointsPerTurn: -1 },
      { ...VALID_SUMMARY, outcome: 'victory' },
      { ...VALID_SUMMARY, turns: '12' },
      { ...VALID_SUMMARY, opponentCodeHash: 5 },
    ];
    bad.forEach((summary, i) => {
      expect(h.err(token, 'submit', battleSubmission(id, `bad-b-${i}`, summary)).error, `case ${i}`).toBe('INVALID');
    });
    h.ok(token, 'submit', battleSubmission(id, 'ok-b-1', VALID_SUMMARY));
    h.ok(token, 'submit', battleSubmission(id, 'ok-b-2', { ...VALID_SUMMARY, opponentCodeHash: 'abc' }));
  });

  it('重現原問題：學生送 ticket:{} 後，exportGradesCsv 不再被毒害，其他同學成績仍可匯出', () => {
    const { h, tokenA, classA } = createWorld();
    const evil = joinStudent(h, 'evil@example.com', classA.joinCode ?? '');
    const good = joinStudent(h, 'good@example.com', classA.joinCode ?? '');
    h.err(evil.token, 'submit', ticketSubmission(classA.classId, 'evil-1', {}));
    h.ok(good.token, 'submit', ticketSubmission(classA.classId, 'good-1', VALID_TICKET));
    const csv = h.ok(tokenA, 'exportGradesCsv', classA.classId);
    expect(csv.split('\n')).toHaveLength(2);
    expect(csv).toContain('good@example.com');
  });
});

describe('exportGradesCsv：試算表內已有歷史壞資料時仍可匯出', () => {
  const PAYLOAD_COL = 13;

  function setPayloads(rowsPayloads: string[]): ReturnType<typeof createWorld> {
    const world = createWorld();
    const { h, classA } = world;
    rowsPayloads.forEach((payload, i) => {
      const s = joinStudent(h, `s${i}@example.com`, classA.joinCode ?? '');
      h.ok(s.token, 'submit', ticketSubmission(classA.classId, `hist-${i}`, VALID_TICKET));
      h.ok(s.token, 'submit', testsSubmission(classA.classId, `hist-r-${i}`));
      const rows = h.ctx.sheets.get(SHEET_NAMES.submissions)!.rows;
      const ticketRow = rows.find((r) => r[0] === `hist-${i}`)!;
      ticketRow[PAYLOAD_COL] = payload;
    });
    return world;
  }

  it('exit-ticket payload 為 {}、null、陣列、非 JSON、note 非字串 → 不拋錯，等級為 1 或 0', () => {
    const payloads = ['{}', 'null', '[]', '不是 JSON', '{"note":123,"lineVerified":true}', '""'];
    const { h, tokenA, classA } = setPayloads(payloads);
    const csv = h.ok(tokenA, 'exportGradesCsv', classA.classId);
    const lines = csv.split('\n');
    expect(lines).toHaveLength(payloads.length + 1);
    const levels = lines.slice(1).map((l) => l.split(',')[9]);
    expect(levels).toEqual(['1', '0', '0', '0', '1', '0']);
  });

  it('tests payload 的數字欄位為字串或負數 → 匯出當作 0，不拋錯', () => {
    const world = createWorld();
    const { h, tokenA, classA } = world;
    const s = joinStudent(h, 's1@example.com', classA.joinCode ?? '');
    h.ok(s.token, 'submit', testsSubmission(classA.classId, 'hist-t'));
    const row = h.ctx.sheets.get(SHEET_NAMES.submissions)!.rows[0]!;
    row[PAYLOAD_COL] = JSON.stringify({ basicPassed: 'x', basicTotal: -3, hardPassed: null, usedSkeleton: 'yes' });
    const csv = h.ok(tokenA, 'exportGradesCsv', classA.classId);
    const cells = csv.split('\n')[1]!.split(',');
    expect(cells.slice(4, 9)).toEqual(['0', '0', '0', '0', 'false']);
  });

  it('computeExitTicketLevel 對壞資料不拋錯', () => {
    expect(() => computeExitTicketLevel({} as ExitTicket)).not.toThrow();
    expect(computeExitTicketLevel({} as ExitTicket)).toBe(1);
    expect(computeExitTicketLevel({ note: 5 } as unknown as ExitTicket)).toBe(1);
    expect(computeExitTicketLevel(null as unknown as ExitTicket)).toBe(0);
  });
});

describe('joinClass：同時猜碼不可繞過 5 次鎖定', () => {
  it('10 個請求全部在鎖外通過檢查後才依序進鎖：最多只有 5 次被當成猜碼，第 10 個（正確代碼）也被擋下', () => {
    const { h, classA } = createWorld();
    const email = 'guesser@example.com';
    const token = h.login(email);
    const realCode = classA.joinCode ?? '';
    const total = 10;

    // 讓每個請求在「取鎖前」才啟動下一個請求，模擬 10 個請求全部通過鎖外檢查，再依序進鎖。
    const realTryLock = h.adapters.lock.tryLock.bind(h.adapters.lock);
    let started = 1;
    const results: Array<RpcResponse<unknown>> = new Array(total);
    const run = (index: number, code: string): void => {
      results[index] = h.call(token, 'joinClass', code);
    };
    h.adapters.lock.tryLock = (timeoutMs: number): boolean => {
      if (started < total) {
        const next = started++;
        // 請求 1…9 為錯誤代碼；index 0（最外層、最後進鎖）才是正確代碼
        run(next, `ZZZZ${String(next).padStart(2, '2')}`);
      }
      return realTryLock(timeoutMs);
    };
    run(0, realCode);
    h.adapters.lock.tryLock = realTryLock;

    const notFound = results.filter((r) => r.ok && (r.result as { ok: boolean; reason?: string }).reason === 'NOT_FOUND');
    const limited = results.filter((r) => !r.ok && r.error === 'RATE_LIMITED');
    expect(results.every(Boolean)).toBe(true);
    expect(notFound).toHaveLength(JOIN_MAX_FAILURES);
    expect(limited).toHaveLength(total - JOIN_MAX_FAILURES);
    // 正確代碼的請求（最後進鎖）必須被鎖定擋下，沒有加入班級
    expect(results[0]!.ok).toBe(false);
    expect((results[0] as { error: string }).error).toBe('RATE_LIMITED');
    const me = h.ok(token, 'whoami');
    expect(me.classes).toHaveLength(0);
  });
});
