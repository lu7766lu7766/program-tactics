import { GRADE_CSV_COLUMNS, type ExitTicket, type StorageApi, type Submission } from '@pt/contracts';
import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  MAX_CODE_LENGTH,
  SHEET_NAMES,
  computeExitTicketLevel,
  createStorageApi,
  escapeCsvCell,
} from '../src';
import { createFakeAdapters } from './fake-adapters';
import {
  AI_LEVEL,
  LEVEL_1,
  aiSubmission,
  batchRow,
  createWorld,
  joinStudent,
  sheetRows,
  testsSubmission,
} from './fixtures';

describe('StorageApi 型別與序列化契約', () => {
  it('createStorageApi 滿足 @pt/contracts StorageApi 介面，可直接 await 使用', async () => {
    const ctx = createFakeAdapters();
    const api: StorageApi = createStorageApi(ctx.adapters, {
      email: 'someone@example.com',
      displayName: '某人',
      jti: 'j',
      exp: ctx.nowSec() + 3600,
    });
    expectTypeOf(api).toEqualTypeOf<StorageApi>();
    const me = await api.whoami();
    expect(me).toEqual({ email: 'someone@example.com', displayName: '某人', role: 'student', classes: [] });
  });

  it('所有回傳值皆可 JSON 序列化', () => {
    const { h, tokenA, classA } = createWorld();
    const s = joinStudent(h, 's1@example.com', classA.joinCode ?? '');
    h.ok(s.token, 'submit', aiSubmission(classA.classId, 'ser-1'));
    const values = [
      h.ok(tokenA, 'whoami'),
      h.ok(s.token, 'listGhosts', classA.classId, AI_LEVEL),
      h.ok(s.token, 'leaderboard', classA.classId),
      h.ok(tokenA, 'listClassAIs', classA.classId, AI_LEVEL),
      h.ok(tokenA, 'submitBatchResults', []),
      h.ok(tokenA, 'exportGradesCsv', classA.classId),
      h.ok(s.token, 'getSolution', classA.classId, LEVEL_1),
    ];
    for (const val of values) {
      expect(JSON.parse(JSON.stringify(val))).toEqual(val);
    }
  });
});

describe('submit：冪等去重、鎖與長度限制', () => {
  it('同一個 submissionId 送 3 次（含 cache 遺失），只寫入 1 列', () => {
    const { h, classA } = createWorld();
    const s = joinStudent(h, 's1@example.com', classA.joinCode ?? '');
    const sub = testsSubmission(classA.classId, 'dup-sub-1');
    expect(h.ok(s.token, 'submit', sub)).toEqual({ ok: true });
    expect(h.ok(s.token, 'submit', sub)).toEqual({ ok: true, duplicate: true }); // cache hit
    h.ctx.cacheStore.delete('sub:dup-sub-1'); // 模擬 cache 被清掉（只刪去重鍵，保留 Session 撤銷名單）
    expect(h.ok(s.token, 'submit', sub)).toEqual({ ok: true, duplicate: true }); // sheet fallback
    expect(sheetRows(h, SHEET_NAMES.submissions)).toHaveLength(1);
  });

  it('寫入的 alias 取自 memberships，email 取自 Session（不是前端傳的）', () => {
    const { h, classA } = createWorld();
    const s = joinStudent(h, 'S1@example.com', classA.joinCode ?? '');
    h.ok(s.token, 'submit', { ...testsSubmission(classA.classId, 'who-1'), email: 'forged@example.com' } as never);
    const row = sheetRows(h, SHEET_NAMES.submissions)[0];
    expect(row?.[2]).toBe('s1@example.com');
    expect(row?.[3]).toBe(s.info.alias);
    expect(row?.[4]).toBe(classA.classId);
  });

  it('拿不到鎖：BUSY＋retryAfterMs，且不寫入資料；恢復後同一筆可成功', () => {
    const { h, classA } = createWorld();
    const s = joinStudent(h, 's1@example.com', classA.joinCode ?? '');
    const sub = testsSubmission(classA.classId, 'busy-sub-1');
    h.ctx.setLockBusy(true);
    const res = h.err(s.token, 'submit', sub);
    expect(res.error).toBe('BUSY');
    expect(res.retryAfterMs).toBeGreaterThan(0);
    expect(sheetRows(h, SHEET_NAMES.submissions)).toHaveLength(0);
    h.ctx.setLockBusy(false);
    expect(h.ok(s.token, 'submit', sub)).toEqual({ ok: true });
  });

  it('程式碼超過 20,000 字元拒絕（INVALID），剛好 20,000 字元可通過', () => {
    const { h, classA } = createWorld();
    const s = joinStudent(h, 's1@example.com', classA.joinCode ?? '');
    const tooLong = h.err(
      s.token,
      'submit',
      testsSubmission(classA.classId, 'too-long', { code: 'a'.repeat(MAX_CODE_LENGTH + 1) }),
    );
    expect(tooLong.error).toBe('INVALID');
    expect(sheetRows(h, SHEET_NAMES.submissions)).toHaveLength(0);
    expect(
      h.ok(s.token, 'submit', testsSubmission(classA.classId, 'exact', { code: 'a'.repeat(MAX_CODE_LENGTH) })),
    ).toEqual({ ok: true });
  });

  it('levelId 格式不符（含公式注入字串）、欄位型別錯誤時拒絕', () => {
    const { h, classA } = createWorld();
    const s = joinStudent(h, 's1@example.com', classA.joinCode ?? '');
    const base = aiSubmission(classA.classId, 'x1');
    for (const bad of [
      { ...base, levelId: '=IMPORTXML("evil")' },
      { ...base, difficulty: 'insane' },
      { ...base, pasteEvents: -1 },
      { ...base, pasteEvents: 'many' },
      { ...base, kind: 'weird' },
      { ...base, submissionId: '' },
      { ...base, codeHash: 123 },
    ]) {
      expect(h.err(s.token, 'submit', bad as never).error).toBe('INVALID');
    }
    expect(sheetRows(h, SHEET_NAMES.submissions)).toHaveLength(0);
  });

  it('去重只讀 submissionId 一欄，不讀整張 submissions', () => {
    const { h, classA } = createWorld();
    const s = joinStudent(h, 's1@example.com', classA.joinCode ?? '');
    h.ok(s.token, 'submit', aiSubmission(classA.classId, 'a1', 'x'.repeat(1000)));
    h.ctx.resetSheetReadCounts();
    h.ok(s.token, 'submit', aiSubmission(classA.classId, 'a2', 'y'));
    expect(h.ctx.getSheetReadCount(SHEET_NAMES.submissions)).toBe(0);
  });

  it('40 位學生交錯提交（含重送與拿鎖失敗重試），零遺失、零重複', () => {
    const { h, classA } = createWorld();
    const students = Array.from({ length: 40 }, (_, i) => joinStudent(h, `s${i}@example.com`, classA.joinCode ?? ''));
    let busyCount = 0;
    const pending = students.map((s, i) => ({ s, sub: aiSubmission(classA.classId, `c-${i}`, `// ${i}`) }));
    // 輪流：偶數輪鎖忙、奇數輪鎖閒，模擬競爭；重送的重複請求要被去重
    for (let round = 0; pending.length > 0 && round < 50; round++) {
      h.ctx.setLockBusy(round % 2 === 0);
      for (const item of [...pending]) {
        const res = h.call(item.s.token, 'submit', item.sub);
        if (res.ok) {
          pending.splice(pending.indexOf(item), 1);
          expect(h.ok(item.s.token, 'submit', item.sub)).toEqual({ ok: true, duplicate: true });
        } else {
          expect(res.error).toBe('BUSY');
          busyCount += 1;
        }
      }
    }
    h.ctx.setLockBusy(false);
    expect(pending).toHaveLength(0);
    expect(busyCount).toBeGreaterThan(0);
    const ids = sheetRows(h, SHEET_NAMES.submissions).map((r) => String(r[0]));
    expect(ids).toHaveLength(40);
    expect(new Set(ids).size).toBe(40);
  });
});

describe('幽靈名單、批次結算與排行榜', () => {
  it('listGhosts 走 CacheService、依 alias 取最新、limit 有效、不外洩 email', () => {
    const { h, classA } = createWorld();
    const s1 = joinStudent(h, 's1@example.com', classA.joinCode ?? '');
    const s2 = joinStudent(h, 's2@example.com', classA.joinCode ?? '');
    h.ok(s1.token, 'submit', aiSubmission(classA.classId, 'ai-1', 'v1'));
    h.ok(s1.token, 'submit', aiSubmission(classA.classId, 'ai-2', 'v2'));
    h.ok(s2.token, 'submit', aiSubmission(classA.classId, 'ai-3', 's2-v1'));

    h.ctx.resetSheetReadCounts();
    const ghosts1 = h.ok(s1.token, 'listGhosts', classA.classId, AI_LEVEL);
    expect(ghosts1.map((g) => g.code)).toEqual(['s2-v1', 'v2']);
    expect(JSON.stringify(ghosts1)).not.toContain('example.com');
    expect(h.ctx.getSheetReadCount(SHEET_NAMES.submissions)).toBe(1);

    const ghosts2 = h.ok(s1.token, 'listGhosts', classA.classId, AI_LEVEL, 1);
    expect(ghosts2.map((g) => g.code)).toEqual(['s2-v1']);
    expect(h.ctx.getSheetReadCount(SHEET_NAMES.submissions)).toBe(1); // 第二次來自快取

    // 新的 AI 提交會讓快取失效
    h.ok(s1.token, 'submit', aiSubmission(classA.classId, 'ai-4', 'v3'));
    expect(h.ok(s2.token, 'listGhosts', classA.classId, AI_LEVEL)[0]?.code).toBe('v3');
  });

  it('batch_results 去重與 leaderboard 彙總（error/timeout 計負、走快取、寫入後快取失效）', () => {
    const { h, tokenA, classA } = createWorld();
    const s1 = joinStudent(h, 's1@example.com', classA.joinCode ?? '');
    const s2 = joinStudent(h, 's2@example.com', classA.joinCode ?? '');
    const [a, b] = [s1.info.alias, s2.info.alias];
    const rows = [
      batchRow(classA.classId, a, b, { seed: 101, outcome: 'win' }),
      batchRow(classA.classId, a, b, { seed: 102, outcome: 'draw' }),
      batchRow(classA.classId, b, a, { seed: 101, outcome: 'error' }),
      batchRow(classA.classId, b, a, { seed: 103, outcome: 'timeout' }),
      batchRow(classA.classId, a, b, { seed: 101, outcome: 'win' }), // 同批重複
    ];
    expect(h.ok(tokenA, 'submitBatchResults', rows)).toEqual({ ok: true });
    expect(sheetRows(h, SHEET_NAMES.batchResults)).toHaveLength(4);
    expect(h.ok(tokenA, 'submitBatchResults', rows)).toEqual({ ok: true, duplicate: true });
    expect(sheetRows(h, SHEET_NAMES.batchResults)).toHaveLength(4);

    h.ctx.resetSheetReadCounts();
    const board = h.ok(s1.token, 'leaderboard', classA.classId);
    expect(board).toEqual([
      { alias: a, wins: 1, losses: 0, draws: 1, titles: [] },
      { alias: b, wins: 0, losses: 2, draws: 0, titles: [] },
    ]);
    expect(h.ok(s2.token, 'leaderboard', classA.classId)).toEqual(board);
    expect(h.ctx.getSheetReadCount(SHEET_NAMES.batchResults)).toBe(1);

    h.ok(tokenA, 'submitBatchResults', [batchRow(classA.classId, b, a, { seed: 999, outcome: 'win' })]);
    expect(h.ok(s1.token, 'leaderboard', classA.classId).find((r) => r.alias === b)?.wins).toBe(1);
  });
});

describe('exportGradesCsv 與出場單初評', () => {
  it('CSV 欄位順序符合 GRADE_CSV_COLUMNS，exitTicketLevel 0/1/2 規則正確', () => {
    const { h, tokenA, classA } = createWorld();
    const id = classA.classId;
    const students = [1, 2, 3, 4].map((n) => joinStudent(h, `student0${n}@example.com`, classA.joinCode ?? ''));
    const exit = (submissionId: string, ticket: ExitTicket, pasteEvents = 0) => ({
      ...aiSubmission(id, submissionId, 'function onTurn() {}', LEVEL_1),
      kind: 'exit-ticket' as const,
      pasteEvents,
      ticket,
    });

    // 1：只有測資 → 0
    h.ok(students[0]!.token, 'submit', testsSubmission(id, 's1-test', { pasteEvents: 1 }));
    // 2：骨架＋診斷範例但原因不符 → 1
    h.ok(
      students[1]!.token,
      'submit',
      testsSubmission(id, 's2-test', {
        report: { levelId: LEVEL_1, usedSkeleton: true, results: [], basicPassed: 2, basicTotal: 3, hardPassed: 0, hardTotal: 1, actionPoints: 0 },
      }),
    );
    h.ok(
      students[1]!.token,
      'submit',
      exit('s2-ticket', { line: 5, stepSeq: 3, battleSeed: 42, reason: 'other', note: '這段範例程式在判斷距離時寫錯了', diagnosedSample: true, lineVerified: true, reasonMatched: false }, 2),
    );
    // 3：一般出場單，行號有驗證且說明夠長（含逗號）→ 2
    h.ok(
      students[2]!.token,
      'submit',
      exit('s3-ticket', { line: 8, stepSeq: 10, battleSeed: 99, reason: 'condition', note: '條件判斷少了等號，導致邊界格沒有攻擊', diagnosedSample: false, lineVerified: true }),
    );
    // 4：診斷範例且原因吻合 → 2
    h.ok(
      students[3]!.token,
      'submit',
      exit('s4-ticket', { line: 4, stepSeq: 2, battleSeed: 7, reason: 'loop-range', note: '迴圈終止條件少寫等號造成漏判最後一格', diagnosedSample: true, lineVerified: true, reasonMatched: true }),
    );

    const lines = h.ok(tokenA, 'exportGradesCsv', id).split('\n');
    expect(lines[0]).toBe(GRADE_CSV_COLUMNS.join(','));
    expect(lines).toHaveLength(5);
    const cell = (line: number, col: (typeof GRADE_CSV_COLUMNS)[number]): string | undefined =>
      lines[line]!.split(',')[GRADE_CSV_COLUMNS.indexOf(col)];

    expect(cell(1, 'email')).toBe('student01@example.com');
    expect(cell(1, 'basicPassed')).toBe('3');
    expect(cell(1, 'usedSkeleton')).toBe('false');
    expect(cell(1, 'exitTicketLevel')).toBe('0');
    expect(cell(1, 'pasteEvents')).toBe('1');
    expect(cell(1, 'classId')).toBe(id);
    expect(cell(2, 'usedSkeleton')).toBe('true');
    expect(cell(2, 'exitTicketLevel')).toBe('1');
    expect(cell(2, 'pasteEvents')).toBe('2');
    expect(cell(3, 'exitTicketLevel')).toBe('2');
    expect(cell(4, 'exitTicketLevel')).toBe('2');
  });

  it('CSV 尾端是 variantId：有測資報告帶 variantId、缺欄位（舊資料）是 v0、沒有測資報告是空字串', () => {
    const { h, tokenA, classA } = createWorld();
    const id = classA.classId;
    const [a, b, c] = ['student01', 'student02', 'student03'].map((n) => joinStudent(h, `${n}@example.com`, classA.joinCode ?? ''));
    expect(GRADE_CSV_COLUMNS.at(-1)).toBe('variantId');
    const withVariant = testsSubmission(id, 'v-test') as Extract<Submission, { kind: 'tests' }>;
    h.ok(a!.token, 'submit', { ...withVariant, report: { ...withVariant.report, variantId: 'v3' } });
    h.ok(b!.token, 'submit', testsSubmission(id, 'old-test')); // 沒有 variantId 的舊報告
    h.ok(c!.token, 'submit', { ...aiSubmission(id, 'c-ai', 'function onTurn() {}', LEVEL_1) }); // 沒有測資報告

    const lines = h.ok(tokenA, 'exportGradesCsv', id).split('\n');
    const variantOf = (email: string): string | undefined =>
      lines.find((l) => l.startsWith(`${email},`))?.split(',')[GRADE_CSV_COLUMNS.indexOf('variantId')];
    expect(variantOf('student01@example.com')).toBe('v3');
    expect(variantOf('student02@example.com')).toBe('v0');
    expect(variantOf('student03@example.com')).toBe('');
  });

  it('提交測資報告：variantId 選填；有值必須是 ≤ 32 字的字串', () => {
    const { h, classA } = createWorld();
    const id = classA.classId;
    const s = joinStudent(h, 'student01@example.com', classA.joinCode ?? '');
    const base = testsSubmission(id, 'vv-0') as Extract<Submission, { kind: 'tests' }>;
    const withVariant = (submissionId: string, variantId: unknown): Submission =>
      ({ ...base, submissionId, report: { ...base.report, variantId } }) as Submission;
    h.ok(s.token, 'submit', withVariant('vv-ok', 'v12'));
    for (const [i, bad] of [123, '', 'x'.repeat(33), {}].entries()) {
      const res = h.call(s.token, 'submit', withVariant(`vv-bad-${i}`, bad));
      expect(res.ok, JSON.stringify(bad)).toBe(false);
    }
  });

  it('CSV 公式注入：= + - @ 開頭的文字加單引號，數字不受影響', () => {
    expect(escapeCsvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(escapeCsvCell('+1')).toBe("'+1");
    expect(escapeCsvCell('@a')).toBe("'@a");
    expect(escapeCsvCell(-3)).toBe('-3');
    expect(escapeCsvCell('js-s1-u04')).toBe('js-s1-u04');
  });

  it('學生顯示名稱含公式時，匯出的 alias／email 欄位仍安全（alias 為系統產生，email 來自 Google）', () => {
    const { h, tokenA, classA } = createWorld();
    const s = joinStudent(h, 's1@example.com', classA.joinCode ?? '');
    h.ok(s.token, 'submit', testsSubmission(classA.classId, 'inj-1'));
    h.ctx.sheets.get(SHEET_NAMES.submissions)!.rows[0]![3] = '=cmd|calc';
    const csv = h.ok(tokenA, 'exportGradesCsv', classA.classId);
    expect(csv).toContain("'=cmd|calc");
    expect(csv).not.toMatch(/(^|,)=cmd/m);
  });

  it('computeExitTicketLevel 涵蓋邊界情況', () => {
    expect(computeExitTicketLevel(undefined)).toBe(0);
    const base: ExitTicket = {
      line: 3, stepSeq: 1, battleSeed: 1, reason: 'condition', note: '12345678', diagnosedSample: false, lineVerified: true,
    };
    expect(computeExitTicketLevel(base)).toBe(2);
    expect(computeExitTicketLevel({ ...base, note: '1234567' })).toBe(1);
    expect(computeExitTicketLevel({ ...base, lineVerified: false })).toBe(1);
    expect(computeExitTicketLevel({ ...base, diagnosedSample: true, reasonMatched: false })).toBe(1);
    expect(computeExitTicketLevel({ ...base, diagnosedSample: true, reasonMatched: true })).toBe(2);
  });
});
