import {
  GRADE_CSV_COLUMNS,
  type BatchResultRow,
  type ExitTicket,
  type StorageApi,
  type Submission,
} from '@pt/contracts';
import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  MAX_CODE_LENGTH,
  SHEET_NAMES,
  computeExitTicketLevel,
  createStorageApi,
} from '../src';
import { createFakeAdapters } from './fake-adapters';

function makeTestSubmission(overrides: Partial<Submission> = {}): Submission {
  return {
    submissionId: 'sub-001',
    classId: 'class-101',
    levelId: 'js-s1-u04',
    difficulty: 'normal',
    code: 'function onTurn() { moveTo(1, 0); }',
    codeHash: 'abc123',
    clientCreatedAt: '2026-12-03T00:00:00.000Z',
    clientVersion: '1.0.0',
    pasteEvents: 0,
    kind: 'tests',
    report: {
      levelId: 'js-s1-u04',
      usedSkeleton: false,
      results: [],
      basicPassed: 3,
      basicTotal: 3,
      hardPassed: 1,
      hardTotal: 1,
      actionPoints: 4,
    },
    ...overrides,
  } as Submission;
}

function makeAiSubmission(
  submissionId: string,
  code = 'function onTurn() {}',
  classId = 'class-101',
  levelId = 'js-s2-u01',
): Submission {
  return {
    submissionId,
    classId,
    levelId,
    difficulty: 'normal',
    code,
    codeHash: `hash-${submissionId}`,
    clientCreatedAt: '2026-12-03T00:00:00.000Z',
    clientVersion: '1.0.0',
    pasteEvents: 0,
    kind: 'ai',
  };
}

describe('gas/storage StorageApi 型別與序列化契約', () => {
  it('createStorageApi 滿足 @pt/contracts StorageApi 介面', () => {
    const ctx = createFakeAdapters();
    const api: StorageApi = createStorageApi(ctx.adapters);
    expectTypeOf(api).toEqualTypeOf<StorageApi>();
    expect(typeof api.whoami).toBe('function');
    expect(typeof api.submit).toBe('function');
    expect(typeof api.listGhosts).toBe('function');
    expect(typeof api.leaderboard).toBe('function');
    expect(typeof api.listClassAIs).toBe('function');
    expect(typeof api.submitBatchResults).toBe('function');
    expect(typeof api.exportGradesCsv).toBe('function');
  });

  it('所有回傳值皆可 JSON 序列化', async () => {
    const ctx = createFakeAdapters('teacher01@example.edu');
    ctx.adapters.spreadsheet.ensureSheet(SHEET_NAMES.teachers, ['email', 'classId', 'name']).appendRow([
      'teacher01@example.edu',
      'class-101',
      'Teacher',
    ]);
    const api = createStorageApi(ctx.adapters);

    const me = await api.whoami();
    const subRes = await api.submit(makeAiSubmission('ai-serial-1'));
    const ghosts = await api.listGhosts('js-s2-u01');
    const board = await api.leaderboard('class-101');
    const ais = await api.listClassAIs('class-101', 'js-s2-u01');
    const batchRes = await api.submitBatchResults([]);
    const csv = await api.exportGradesCsv('class-101');

    for (const val of [me, subRes, ghosts, board, ais, batchRes, csv]) {
      expect(JSON.parse(JSON.stringify(val))).toEqual(val);
    }
  });
});

describe('submit 冪等去重、鎖機制與長度限制', () => {
  it('同一個 submissionId 送 3 次（含 cache 遺失情況），只寫入 1 列', async () => {
    const ctx = createFakeAdapters('student01@example.edu');
    const api = createStorageApi(ctx.adapters);
    const sub = makeTestSubmission({ submissionId: 'dup-sub-1' });

    const r1 = await api.submit(sub);
    const r2 = await api.submit(sub); // cache hit
    ctx.cacheStore.clear(); // simulate cache eviction
    const r3 = await api.submit(sub); // sheet fallback

    expect(r1).toEqual({ ok: true });
    expect(r2).toEqual({ ok: true, duplicate: true });
    expect(r3).toEqual({ ok: true, duplicate: true });
    expect(ctx.sheets.get(SHEET_NAMES.submissions)?.rows).toHaveLength(1);
  });

  it('拿不到鎖時回傳 retryAfterMs 且不寫入資料', async () => {
    const ctx = createFakeAdapters('student01@example.edu');
    const api = createStorageApi(ctx.adapters);
    ctx.setLockBusy(true);

    const res = await api.submit(makeTestSubmission({ submissionId: 'busy-sub-1' }));

    expect(res.ok).toBe(false);
    expect(res.retryAfterMs).toBeGreaterThan(0);
    expect(ctx.sheets.get(SHEET_NAMES.submissions)?.rows ?? []).toHaveLength(0);
  });

  it('程式碼超過 20,000 字元時拒絕提交，剛好 20,000 字元可通過', async () => {
    const ctx = createFakeAdapters('student01@example.edu');
    const api = createStorageApi(ctx.adapters);

    const tooLong = await api.submit(
      makeTestSubmission({
        submissionId: 'too-long-1',
        code: 'a'.repeat(MAX_CODE_LENGTH + 1),
      }),
    );
    expect(tooLong.ok).toBe(false);
    expect(tooLong.error).toBeDefined();
    expect(ctx.sheets.get(SHEET_NAMES.submissions)?.rows ?? []).toHaveLength(0);

    const exact = await api.submit(
      makeTestSubmission({
        submissionId: 'exact-len-1',
        code: 'a'.repeat(MAX_CODE_LENGTH),
      }),
    );
    expect(exact).toEqual({ ok: true });
    expect(ctx.sheets.get(SHEET_NAMES.submissions)?.rows).toHaveLength(1);
  });

  it('模擬 40 筆交錯提交（含鎖競爭與重複重試），結果零遺失、零重複', async () => {
    const ctx = createFakeAdapters('student01@example.edu');
    const api = createStorageApi(ctx.adapters);
    // Only 1 out of 3 lock attempts acquires the lock while contention is active.
    ctx.setLockContentionModulo(3);

    let retriesObserved = 0;
    const submitWithBackoff = async (idx: number): Promise<void> => {
      const email = `student${String(idx + 1).padStart(2, '0')}@example.edu`;
      const submission = makeTestSubmission({
        submissionId: `concurrent-sub-${idx}`,
        code: `// student ${idx}\nfunction onTurn() {}`,
      });

      for (let attempt = 0; attempt < 25; attempt++) {
        // Interleave async ticks across all 40 workers with slight phase jitter.
        await Promise.resolve();
        ctx.setActiveEmail(email);
        const res = await api.submit(submission);
        if (res.ok) {
          // Every 5th worker also sends an extra duplicate retry to mimic network double-send.
          if (idx % 5 === 0) {
            await Promise.resolve();
            ctx.setActiveEmail(email);
            const dupRes = await api.submit(submission);
            expect(dupRes).toEqual({ ok: true, duplicate: true });
          }
          return;
        }
        expect(res.retryAfterMs).toBeGreaterThan(0);
        retriesObserved += 1;
        await new Promise((resolve) => setTimeout(resolve, ((idx + attempt) % 3) + 1));
      }
      throw new Error(`Submission ${idx} exceeded retry budget`);
    };

    await Promise.all(Array.from({ length: 40 }, (_, i) => submitWithBackoff(i)));

    expect(retriesObserved).toBeGreaterThan(0);
    const rows = ctx.sheets.get(SHEET_NAMES.submissions)?.rows ?? [];
    expect(rows).toHaveLength(40);
    const ids = new Set(rows.map((r) => String(r[0])));
    expect(ids.size).toBe(40);
  });
});

describe('whoami 匿名代號與角色判定', () => {
  it('同班 alias 唯一，且同一位學生每次拿到的 alias 都一樣', async () => {
    const ctx = createFakeAdapters();
    const api = createStorageApi(ctx.adapters);

    const firstPass = new Map<string, string>();
    for (let i = 1; i <= 35; i++) {
      const email = `student${String(i).padStart(2, '0')}@example.edu`;
      ctx.setActiveEmail(email);
      const res = await api.whoami();
      expect(res.role).toBe('student');
      expect(res.classId).toBe('class-101');
      expect(res.alias).toMatch(/^.+ #\d{2,}$/);
      firstPass.set(email, res.alias);
    }

    // All 35 aliases in the class must be unique.
    expect(new Set(firstPass.values()).size).toBe(35);

    // Repeat calls (with cache hit and after cache clear) return the exact same alias.
    ctx.cacheStore.clear();
    for (const [email, expectedAlias] of firstPass) {
      ctx.setActiveEmail(email);
      const res = await api.whoami();
      expect(res.alias).toBe(expectedAlias);
    }
  });

  it('依 teachers 分頁判定 role', async () => {
    const ctx = createFakeAdapters('teacher01@example.edu');
    ctx.adapters.spreadsheet
      .ensureSheet(SHEET_NAMES.teachers, ['email', 'classId', 'name'])
      .appendRow(['Teacher01@example.edu', 'class-101', '林老師']);

    const api = createStorageApi(ctx.adapters);
    const teacher = await api.whoami();
    expect(teacher.role).toBe('teacher');
    expect(teacher.classId).toBe('class-101');

    ctx.setActiveEmail('student02@example.edu');
    const student = await api.whoami();
    expect(student.role).toBe('student');
  });

  it('whoami 失敗時回傳對學生友善的繁體中文訊息', async () => {
    const ctx = createFakeAdapters('');
    const api = createStorageApi(ctx.adapters);

    await expect(api.whoami()).rejects.toThrow(/學校 Google 帳號|無痕視窗|通知老師/);

    const busyCtx = createFakeAdapters('student01@example.edu');
    busyCtx.setLockBusy(true);
    const busyApi = createStorageApi(busyCtx.adapters);
    await expect(busyApi.whoami()).rejects.toThrow(/排隊|重新整理/);
  });
});

describe('幽靈名單、批次結算與排行榜', () => {
  it('listGhosts 走 CacheService、依 alias 取最新、不外洩 email', async () => {
    const ctx = createFakeAdapters('student01@example.edu');
    const api = createStorageApi(ctx.adapters);

    await api.submit(makeAiSubmission('ai-1', 'v1', 'class-101', 'js-s2-u01'));
    await api.submit(makeAiSubmission('ai-2', 'v2', 'class-101', 'js-s2-u01'));
    ctx.setActiveEmail('student02@example.edu');
    await api.submit(makeAiSubmission('ai-3', 's2-v1', 'class-101', 'js-s2-u01'));

    ctx.resetSheetReadCounts();
    const ghosts1 = await api.listGhosts('js-s2-u01');
    expect(ghosts1).toHaveLength(2);
    expect(ghosts1[0]?.code).toBe('s2-v1');
    expect(ghosts1[1]?.code).toBe('v2');
    expect('email' in (ghosts1[0] ?? {})).toBe(false);
    expect(ctx.getSheetReadCount(SHEET_NAMES.submissions)).toBe(1);

    // Second read hits CacheService without reading submissions sheet.
    const ghosts2 = await api.listGhosts('js-s2-u01', 1);
    expect(ghosts2).toHaveLength(1);
    expect(ghosts2[0]?.code).toBe('s2-v1');
    expect(ctx.getSheetReadCount(SHEET_NAMES.submissions)).toBe(1);
  });

  it('batch_results 去重與 leaderboard 彙總（error/timeout 計負、走 CacheService）', async () => {
    const ctx = createFakeAdapters('teacher01@example.edu');
    ctx.adapters.spreadsheet
      .ensureSheet(SHEET_NAMES.teachers, ['email', 'classId', 'name'])
      .appendRow(['teacher01@example.edu', 'class-101', 'Teacher']);

    const api = createStorageApi(ctx.adapters);
    const batchRows: BatchResultRow[] = [
      {
        batchId: 'batch-1',
        classId: 'class-101',
        levelId: 'js-s2-u01',
        playerAlias: '藍色獅鷲 #07',
        opponentAlias: '紅色狐狸 #02',
        playerCodeHash: 'p1',
        opponentCodeHash: 'p2',
        seed: 101,
        outcome: 'win',
        turns: 12,
      },
      {
        batchId: 'batch-1',
        classId: 'class-101',
        levelId: 'js-s2-u01',
        playerAlias: '藍色獅鷲 #07',
        opponentAlias: '金色水獺 #05',
        playerCodeHash: 'p1',
        opponentCodeHash: 'p3',
        seed: 102,
        outcome: 'draw',
        turns: 20,
      },
      {
        batchId: 'batch-1',
        classId: 'class-101',
        levelId: 'js-s2-u01',
        playerAlias: '紅色狐狸 #02',
        opponentAlias: '藍色獅鷲 #07',
        playerCodeHash: 'p2',
        opponentCodeHash: 'p1',
        seed: 101,
        outcome: 'error',
        turns: 3,
      },
      {
        batchId: 'batch-1',
        classId: 'class-101',
        levelId: 'js-s2-u01',
        playerAlias: '紅色狐狸 #02',
        opponentAlias: '金色水獺 #05',
        playerCodeHash: 'p2',
        opponentCodeHash: 'p3',
        seed: 103,
        outcome: 'timeout',
        turns: 30,
      },
      // Duplicate inside the same payload.
      {
        batchId: 'batch-1',
        classId: 'class-101',
        levelId: 'js-s2-u01',
        playerAlias: '藍色獅鷲 #07',
        opponentAlias: '紅色狐狸 #02',
        playerCodeHash: 'p1',
        opponentCodeHash: 'p2',
        seed: 101,
        outcome: 'win',
        turns: 12,
      },
    ];

    const firstWrite = await api.submitBatchResults(batchRows);
    expect(firstWrite).toEqual({ ok: true });
    expect(ctx.sheets.get(SHEET_NAMES.batchResults)?.rows).toHaveLength(4);

    // Resending the exact same batch rows does not add duplicates.
    const secondWrite = await api.submitBatchResults(batchRows);
    expect(secondWrite).toEqual({ ok: true, duplicate: true });
    expect(ctx.sheets.get(SHEET_NAMES.batchResults)?.rows).toHaveLength(4);

    ctx.setActiveEmail('student01@example.edu');
    ctx.resetSheetReadCounts();
    const board1 = await api.leaderboard('class-101');
    expect(board1).toEqual([
      { alias: '藍色獅鷲 #07', wins: 1, losses: 0, draws: 1, titles: [] },
      { alias: '紅色狐狸 #02', wins: 0, losses: 2, draws: 0, titles: [] },
    ]);
    expect(ctx.getSheetReadCount(SHEET_NAMES.batchResults)).toBe(1);

    // Cached read avoids hitting sheet again.
    const board2 = await api.leaderboard('class-101');
    expect(board2).toEqual(board1);
    expect(ctx.getSheetReadCount(SHEET_NAMES.batchResults)).toBe(1);
  });
});

describe('老師端權限控制與 exportGradesCsv', () => {
  it('非老師呼叫 exportGradesCsv、listClassAIs、submitBatchResults 皆會被拒絕', async () => {
    const ctx = createFakeAdapters('student01@example.edu');
    const api = createStorageApi(ctx.adapters);

    await expect(api.exportGradesCsv('class-101')).rejects.toThrow();
    await expect(api.listClassAIs('class-101', 'js-s2-u01')).rejects.toThrow();
    await expect(
      api.submitBatchResults([
        {
          batchId: 'b1',
          classId: 'class-101',
          levelId: 'js-s2-u01',
          playerAlias: 'a',
          opponentAlias: 'b',
          playerCodeHash: 'h1',
          opponentCodeHash: 'h2',
          seed: 1,
          outcome: 'win',
          turns: 5,
        },
      ]),
    ).rejects.toThrow();
  });

  it('老師端 listClassAIs 回傳全班最新 AI', async () => {
    const ctx = createFakeAdapters('teacher01@example.edu');
    ctx.adapters.spreadsheet
      .ensureSheet(SHEET_NAMES.teachers, ['email', 'classId', 'name'])
      .appendRow(['teacher01@example.edu', 'class-101', 'Teacher']);
    const api = createStorageApi(ctx.adapters);

    ctx.setActiveEmail('student01@example.edu');
    await api.submit(makeAiSubmission('s1-old', 'old-code', 'class-101', 'js-s2-u01'));
    await api.submit(makeAiSubmission('s1-new', 'new-code', 'class-101', 'js-s2-u01'));

    ctx.setActiveEmail('student02@example.edu');
    await api.submit(makeAiSubmission('s2-other', 'other-class', 'class-102', 'js-s2-u01'));

    ctx.setActiveEmail('teacher01@example.edu');
    const classAIs = await api.listClassAIs('class-101', 'js-s2-u01');
    expect(classAIs).toHaveLength(1);
    expect(classAIs[0]?.code).toBe('new-code');
  });

  it('CSV 欄位順序符合 GRADE_CSV_COLUMNS，且 exitTicketLevel 0/1/2 規則正確', async () => {
    const ctx = createFakeAdapters('teacher01@example.edu');
    ctx.adapters.spreadsheet
      .ensureSheet(SHEET_NAMES.teachers, ['email', 'classId', 'name'])
      .appendRow(['teacher01@example.edu', 'class-101', 'Teacher']);
    const api = createStorageApi(ctx.adapters);

    // Student 1: level 0 (tests only, no exit-ticket)
    ctx.setActiveEmail('student01@example.edu');
    await api.submit(
      makeTestSubmission({
        submissionId: 's1-test',
        levelId: 'js-s1-u04',
        pasteEvents: 1,
      }),
    );

    // Student 2: level 1 (diagnosedSample=true, reasonMatched=false)
    ctx.setActiveEmail('student02@example.edu');
    await api.submit(
      makeTestSubmission({
        submissionId: 's2-test',
        levelId: 'js-s1-u04',
        report: {
          levelId: 'js-s1-u04',
          usedSkeleton: true,
          results: [],
          basicPassed: 2,
          basicTotal: 3,
          hardPassed: 0,
          hardTotal: 1,
          actionPoints: 0,
        },
      }),
    );
    await api.submit({
      submissionId: 's2-ticket',
      classId: 'class-101',
      levelId: 'js-s1-u04',
      difficulty: 'normal',
      code: 'function onTurn() {}',
      codeHash: 'h2',
      clientCreatedAt: '2026-12-03T00:01:00.000Z',
      clientVersion: '1.0.0',
      pasteEvents: 2,
      kind: 'exit-ticket',
      ticket: {
        line: 5,
        stepSeq: 3,
        battleSeed: 42,
        reason: 'other',
        note: '這段範例程式在判斷距離時寫錯了',
        diagnosedSample: true,
        lineVerified: true,
        reasonMatched: false,
      },
    });

    // Student 3: level 2 (non-diagnostic, lineVerified=true, note >= 8 chars, comma in note)
    ctx.setActiveEmail('student03@example.edu');
    await api.submit(
      makeTestSubmission({
        submissionId: 's3-ticket',
        levelId: 'js-s1-u04',
        kind: 'exit-ticket',
        ticket: {
          line: 8,
          stepSeq: 10,
          battleSeed: 99,
          reason: 'condition',
          note: '條件判斷少了等號，導致邊界格沒有攻擊',
          diagnosedSample: false,
          lineVerified: true,
        },
      } as Partial<Submission>),
    );

    // Student 4: level 2 (diagnostic sample with reasonMatched=true)
    ctx.setActiveEmail('student04@example.edu');
    await api.submit({
      submissionId: 's4-ticket',
      classId: 'class-101',
      levelId: 'js-s1-u04',
      difficulty: 'normal',
      code: 'function onTurn() {}',
      codeHash: 'h4',
      clientCreatedAt: '2026-12-03T00:02:00.000Z',
      clientVersion: '1.0.0',
      pasteEvents: 0,
      kind: 'exit-ticket',
      ticket: {
        line: 4,
        stepSeq: 2,
        battleSeed: 7,
        reason: 'loop-range',
        note: '迴圈終止條件少寫等號造成漏判最後一格',
        diagnosedSample: true,
        lineVerified: true,
        reasonMatched: true,
      },
    });

    ctx.setActiveEmail('teacher01@example.edu');
    const csv = await api.exportGradesCsv('class-101');
    const lines = csv.split('\n');

    expect(lines[0]).toBe(GRADE_CSV_COLUMNS.join(','));
    expect(lines).toHaveLength(5);

    const row1 = lines[1]!.split(',');
    const row2 = lines[2]!.split(',');
    const row3 = lines[3]!.split(',');
    const row4 = lines[4]!.split(',');

    // Verify column positions match GRADE_CSV_COLUMNS
    expect(row1[0]).toBe('student01@example.edu');
    expect(row1[4]).toBe('3'); // basicPassed
    expect(row1[8]).toBe('false'); // usedSkeleton
    expect(row1[9]).toBe('0'); // exitTicketLevel
    expect(row1[10]).toBe('1'); // pasteEvents

    expect(row2[0]).toBe('student02@example.edu');
    expect(row2[4]).toBe('2');
    expect(row2[8]).toBe('true');
    expect(row2[9]).toBe('1'); // diagnosedSample + reasonMatched=false -> 1
    expect(row2[10]).toBe('2'); // max pasteEvents

    expect(row3[0]).toBe('student03@example.edu');
    expect(row3[9]).toBe('2');

    expect(row4[0]).toBe('student04@example.edu');
    expect(row4[9]).toBe('2');
  });

  it('computeExitTicketLevel 涵蓋邊界情況', () => {
    expect(computeExitTicketLevel(undefined)).toBe(0);

    const baseTicket: ExitTicket = {
      line: 3,
      stepSeq: 1,
      battleSeed: 1,
      reason: 'condition',
      note: '12345678',
      diagnosedSample: false,
      lineVerified: true,
    };
    expect(computeExitTicketLevel(baseTicket)).toBe(2);
    expect(computeExitTicketLevel({ ...baseTicket, note: '1234567' })).toBe(1);
    expect(computeExitTicketLevel({ ...baseTicket, lineVerified: false })).toBe(1);
    expect(
      computeExitTicketLevel({ ...baseTicket, diagnosedSample: true, reasonMatched: false }),
    ).toBe(1);
    expect(
      computeExitTicketLevel({ ...baseTicket, diagnosedSample: true, reasonMatched: true }),
    ).toBe(2);
  });
});
