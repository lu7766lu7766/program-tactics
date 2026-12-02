import type {
  BatchResultRow,
  ClassAIEntry,
  ExitTicket,
  GhostEntry,
  LeaderboardRow,
  Outcome,
  Role,
  StorageApi,
  Submission,
  SubmitResponse,
  TestReport,
} from '@pt/contracts';
import type { CellValue, SheetHandle, SpreadsheetAdapter, StorageAdapters } from './adapters';
import { generateUniqueAlias } from './alias';
import { computeExitTicketLevel, formatGradesCsv, type GradeCsvRow } from './csv';
import {
  ALIAS_COL,
  ALIASES_HEADERS,
  BATCH_COL,
  BATCH_RESULTS_HEADERS,
  DEFAULT_CLASS_ID,
  DEFAULT_RETRY_AFTER_MS,
  LOCK_TIMEOUT_MS,
  MAX_CACHE_VALUE_BYTES,
  MAX_CODE_LENGTH,
  READ_CACHE_TTL_SEC,
  SHEET_NAMES,
  SUB_COL,
  SUBMISSION_DEDUP_CACHE_TTL_SEC,
  SUBMISSIONS_HEADERS,
  TEACHER_COL,
  TEACHERS_HEADERS,
} from './schema';

export type SyncStorageApi = {
  [K in keyof StorageApi]: StorageApi[K] extends (...args: infer A) => Promise<infer R>
    ? (...args: A) => R
    : StorageApi[K];
};

interface CachedAlias {
  alias: string;
  classId: string;
}

export const NO_EMAIL_ERROR_MESSAGE =
  '無法辨識你的學校帳號，請確認已用學校 Google 帳號登入（若瀏覽器同時登入多個帳號，請登出個人帳號或改用無痕視窗只登入學校帳號後重新整理）。若仍無法進入，請舉手通知老師。';

export const WHOAMI_BUSY_ERROR_MESSAGE =
  '目前同時登入的同學較多，系統正在排隊建立你的代號，請等幾秒後重新整理頁面再試一次！';

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

function cellString(cell: CellValue | undefined): string {
  if (cell === undefined || cell === null) return '';
  return String(cell);
}

/**
 * Look up a normalized email in the teachers whitelist sheet.
 */
export function findTeacherEntry(
  spreadsheet: SpreadsheetAdapter,
  normalizedEmail: string,
): { classId: string } | null {
  if (!normalizedEmail) return null;
  const rows = spreadsheet.ensureSheet(SHEET_NAMES.teachers, TEACHERS_HEADERS).getDataRows();
  for (const row of rows) {
    if (normalizeEmail(cellString(row[TEACHER_COL.email])) === normalizedEmail) {
      return { classId: cellString(row[TEACHER_COL.classId]).trim() };
    }
  }
  return null;
}

function cellNumber(cell: CellValue | undefined): number {
  if (typeof cell === 'number') return cell;
  const parsed = Number(cell);
  return Number.isFinite(parsed) ? parsed : 0;
}

function subDedupCacheKey(submissionId: string): string {
  return `sub:${submissionId}`;
}

function aliasCacheKey(email: string): string {
  return `alias:${email}`;
}

function ghostsCacheKey(classId: string, levelId: string): string {
  return `ghosts:${classId}:${levelId}`;
}

function leaderboardCacheKey(classId: string): string {
  return `leaderboard:${classId}`;
}

function classAIsCacheKey(classId: string, levelId: string): string {
  return `classAIs:${classId}:${levelId}`;
}

function batchDedupKey(
  batchId: string,
  playerAlias: string,
  opponentAlias: string,
  seed: number,
): string {
  return JSON.stringify([batchId, playerAlias, opponentAlias, seed]);
}

function readCacheJson<T>(adapters: StorageAdapters, key: string): T | null {
  const raw = adapters.cache.get(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeCacheJson(
  adapters: StorageAdapters,
  key: string,
  value: unknown,
  ttlSec: number,
): void {
  const json = JSON.stringify(value);
  if (json.length > MAX_CACHE_VALUE_BYTES) {
    return;
  }
  adapters.cache.put(key, json, ttlSec);
}

const LEVEL_ID_PATTERN = /^(js|gas)-s[12]-u\d{2}$/;

function validateSubmission(s: Submission): string | null {
  if (!s || typeof s !== 'object') {
    return '提交資料格式錯誤';
  }
  if (typeof s.submissionId !== 'string' || s.submissionId.trim().length === 0) {
    return '缺少 submissionId';
  }
  if (typeof s.classId !== 'string' || s.classId.trim().length === 0) {
    return '缺少 classId';
  }
  if (typeof s.levelId !== 'string' || !LEVEL_ID_PATTERN.test(s.levelId)) {
    return 'levelId 格式錯誤';
  }
  if (typeof s.code !== 'string') {
    return '缺少程式碼欄位';
  }
  if (s.code.length > MAX_CODE_LENGTH) {
    return `程式碼超過 ${MAX_CODE_LENGTH} 字元上限`;
  }
  switch (s.kind) {
    case 'tests':
      if (!s.report || typeof s.report !== 'object') return '缺少測資報告 report';
      return null;
    case 'battle':
      if (!s.summary || typeof s.summary !== 'object') return '缺少對戰摘要 summary';
      return null;
    case 'exit-ticket':
      if (!s.ticket || typeof s.ticket !== 'object') return '缺少出場單 ticket';
      return null;
    case 'ai':
      return null;
    default:
      return '不支援的提交類型';
  }
}

function serializeSubmissionPayload(s: Submission): string {
  switch (s.kind) {
    case 'tests':
      return JSON.stringify(s.report);
    case 'battle':
      return JSON.stringify(s.summary);
    case 'exit-ticket':
      return JSON.stringify(s.ticket);
    case 'ai':
      return '';
  }
}

function parseJsonSafe<T>(raw: string): T | undefined {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return undefined;
  }
}

function isLossOutcome(outcome: Outcome): boolean {
  return outcome === 'lose' || outcome === 'error' || outcome === 'timeout';
}

/**
 * Create a synchronous storage implementation backed by injected GAS/fake adapters.
 * GAS top-level functions invoke this directly so google.script.run receives plain values.
 */
export function createSyncStorage(adapters: StorageAdapters): SyncStorageApi {
  const defaultClassId = adapters.defaultClassId ?? DEFAULT_CLASS_ID;
  const retryAfterMs = adapters.retryAfterMs ?? DEFAULT_RETRY_AFTER_MS;

  const getSubmissionsSheet = (): SheetHandle =>
    adapters.spreadsheet.ensureSheet(SHEET_NAMES.submissions, SUBMISSIONS_HEADERS);
  const getAliasesSheet = (): SheetHandle =>
    adapters.spreadsheet.ensureSheet(SHEET_NAMES.aliases, ALIASES_HEADERS);
  const getBatchResultsSheet = (): SheetHandle =>
    adapters.spreadsheet.ensureSheet(SHEET_NAMES.batchResults, BATCH_RESULTS_HEADERS);

  const requireEmail = (): string => {
    const email = normalizeEmail(adapters.session.getActiveUserEmail());
    if (!email) {
      throw new Error(NO_EMAIL_ERROR_MESSAGE);
    }
    return email;
  };

  const resolveRole = (email: string): Role =>
    findTeacherEntry(adapters.spreadsheet, email) !== null ? 'teacher' : 'student';

  const assertTeacher = (): string => {
    const email = requireEmail();
    if (resolveRole(email) !== 'teacher') {
      throw new Error('權限不足：僅限老師呼叫此功能');
    }
    return email;
  };

  const findAliasInRows = (
    rows: CellValue[][],
    email: string,
    targetClassId?: string,
  ): CachedAlias | null => {
    for (const row of rows) {
      const rowEmail = normalizeEmail(cellString(row[ALIAS_COL.email]));
      const rowClass = cellString(row[ALIAS_COL.classId]).trim();
      const rowAlias = cellString(row[ALIAS_COL.alias]).trim();
      if (rowEmail !== email || !rowAlias) continue;
      if (targetClassId === undefined || rowClass === targetClassId) {
        return { alias: rowAlias, classId: rowClass };
      }
    }
    return null;
  };

  const collectClassAliases = (rows: CellValue[][], classId: string): Set<string> => {
    const used = new Set<string>();
    for (const row of rows) {
      if (cellString(row[ALIAS_COL.classId]).trim() === classId) {
        const alias = cellString(row[ALIAS_COL.alias]).trim();
        if (alias) used.add(alias);
      }
    }
    return used;
  };

  const ensureAliasUnderLock = (email: string, preferredClassId?: string): CachedAlias => {
    const sheet = getAliasesSheet();
    const rows = sheet.getDataRows();

    const exact = findAliasInRows(rows, email, preferredClassId);
    if (exact) {
      return exact;
    }

    const existingAny = findAliasInRows(rows, email);
    let targetClassId = preferredClassId;
    if (!targetClassId) {
      // Check if teacher roster pre-assigned a classId for this student/teacher even without alias.
      for (const row of rows) {
        if (normalizeEmail(cellString(row[ALIAS_COL.email])) === email) {
          const preClass = cellString(row[ALIAS_COL.classId]).trim();
          if (preClass) {
            targetClassId = preClass;
            break;
          }
        }
      }
    }
    if (!targetClassId) {
      const teacherEntry = findTeacherEntry(adapters.spreadsheet, email);
      targetClassId = teacherEntry?.classId || defaultClassId;
    }

    const usedInClass = collectClassAliases(rows, targetClassId);
    const alias =
      existingAny && !usedInClass.has(existingAny.alias)
        ? existingAny.alias
        : generateUniqueAlias(usedInClass, (n) => adapters.utilities.randomInt(n));

    sheet.appendRow([email, targetClassId, alias, adapters.utilities.nowIso()]);
    return { alias, classId: targetClassId };
  };

  const withLock = <T>(fn: () => T): { acquired: true; value: T } | { acquired: false } => {
    const acquired = adapters.lock.tryLock(LOCK_TIMEOUT_MS);
    if (!acquired) {
      return { acquired: false };
    }
    try {
      return { acquired: true, value: fn() };
    } finally {
      adapters.lock.releaseLock();
    }
  };

  const api: SyncStorageApi = {
    whoami(): { alias: string; classId: string; role: Role } {
      const email = requireEmail();
      const role = resolveRole(email);

      const cached = readCacheJson<CachedAlias>(adapters, aliasCacheKey(email));
      if (cached && cached.alias && cached.classId) {
        return { alias: cached.alias, classId: cached.classId, role };
      }

      const existing = findAliasInRows(getAliasesSheet().getDataRows(), email);
      if (existing) {
        writeCacheJson(adapters, aliasCacheKey(email), existing, READ_CACHE_TTL_SEC);
        return { alias: existing.alias, classId: existing.classId, role };
      }

      const locked = withLock(() => ensureAliasUnderLock(email));
      if (!locked.acquired) {
        throw new Error(WHOAMI_BUSY_ERROR_MESSAGE);
      }
      writeCacheJson(adapters, aliasCacheKey(email), locked.value, READ_CACHE_TTL_SEC);
      return { alias: locked.value.alias, classId: locked.value.classId, role };
    },

    submit(s: Submission): SubmitResponse {
      const email = normalizeEmail(adapters.session.getActiveUserEmail());
      if (!email) {
        return { ok: false, error: NO_EMAIL_ERROR_MESSAGE };
      }

      const validationError = validateSubmission(s);
      if (validationError) {
        return { ok: false, error: validationError };
      }

      if (adapters.cache.get(subDedupCacheKey(s.submissionId)) === '1') {
        return { ok: true, duplicate: true };
      }

      const locked = withLock<SubmitResponse>(() => {
        if (adapters.cache.get(subDedupCacheKey(s.submissionId)) === '1') {
          return { ok: true, duplicate: true };
        }

        const submissionsSheet = getSubmissionsSheet();
        // 只讀 submissionId 一欄，避免在鎖內讀出整張表（含大段程式碼）
        const ids = submissionsSheet.getColumnValues(SUB_COL.submissionId);
        for (const id of ids) {
          if (cellString(id) === s.submissionId) {
            adapters.cache.put(
              subDedupCacheKey(s.submissionId),
              '1',
              SUBMISSION_DEDUP_CACHE_TTL_SEC,
            );
            return { ok: true, duplicate: true };
          }
        }

        const { alias } = ensureAliasUnderLock(email, s.classId);
        const nowIso = adapters.utilities.nowIso();
        const payloadJson = serializeSubmissionPayload(s);

        submissionsSheet.appendRow([
          s.submissionId,
          nowIso,
          email,
          alias,
          s.classId,
          s.levelId,
          s.difficulty,
          s.kind,
          s.codeHash,
          s.code,
          s.pasteEvents,
          s.clientCreatedAt,
          s.clientVersion,
          payloadJson,
        ]);

        adapters.cache.put(
          subDedupCacheKey(s.submissionId),
          '1',
          SUBMISSION_DEDUP_CACHE_TTL_SEC,
        );
        if (s.kind === 'ai') {
          adapters.cache.remove(ghostsCacheKey(s.classId, s.levelId));
          adapters.cache.remove(classAIsCacheKey(s.classId, s.levelId));
        }

        return { ok: true };
      });

      if (!locked.acquired) {
        return { ok: false, retryAfterMs };
      }
      return locked.value;
    },

    listGhosts(levelId: string, limit?: number): GhostEntry[] {
      // 幽靈只取呼叫者自己班上的提交，避免跨班讀取程式碼
      const callerClassId = api.whoami().classId;
      const cacheKey = ghostsCacheKey(callerClassId, levelId);
      const cached = readCacheJson<GhostEntry[]>(adapters, cacheKey);
      if (cached) {
        return limit !== undefined ? cached.slice(0, Math.max(0, limit)) : cached;
      }

      const rows = getSubmissionsSheet().getDataRows();
      const latestByAlias = new Map<string, GhostEntry>();

      for (const row of rows) {
        if (
          cellString(row[SUB_COL.classId]) !== callerClassId ||
          cellString(row[SUB_COL.levelId]) !== levelId ||
          cellString(row[SUB_COL.kind]) !== 'ai'
        ) {
          continue;
        }
        const alias = cellString(row[SUB_COL.alias]);
        latestByAlias.set(alias, {
          alias,
          levelId,
          codeHash: cellString(row[SUB_COL.codeHash]),
          code: cellString(row[SUB_COL.code]),
          submittedAt: cellString(row[SUB_COL.serverReceivedAt]),
        });
      }

      const entries = Array.from(latestByAlias.values()).reverse();
      writeCacheJson(adapters, cacheKey, entries, READ_CACHE_TTL_SEC);
      return limit !== undefined ? entries.slice(0, Math.max(0, limit)) : entries;
    },

    leaderboard(classId: string): LeaderboardRow[] {
      // 學生只能看自己班的排行；老師不受限
      const me = api.whoami();
      if (me.role !== 'teacher' && me.classId !== classId) {
        throw new Error('只能查看自己班級的排行榜');
      }
      const cached = readCacheJson<LeaderboardRow[]>(adapters, leaderboardCacheKey(classId));
      if (cached) {
        return cached;
      }

      const rows = getBatchResultsSheet().getDataRows();
      const statsByAlias = new Map<string, LeaderboardRow>();

      for (const row of rows) {
        if (cellString(row[BATCH_COL.classId]) !== classId) {
          continue;
        }
        const alias = cellString(row[BATCH_COL.playerAlias]);
        const outcome = cellString(row[BATCH_COL.outcome]) as Outcome;

        let entry = statsByAlias.get(alias);
        if (!entry) {
          entry = { alias, wins: 0, losses: 0, draws: 0, titles: [] };
          statsByAlias.set(alias, entry);
        }

        if (outcome === 'win') {
          entry.wins += 1;
        } else if (outcome === 'draw') {
          entry.draws += 1;
        } else if (isLossOutcome(outcome)) {
          entry.losses += 1;
        }
      }

      const result = Array.from(statsByAlias.values()).sort((a, b) => {
        if (b.wins !== a.wins) return b.wins - a.wins;
        if (b.draws !== a.draws) return b.draws - a.draws;
        if (a.losses !== b.losses) return a.losses - b.losses;
        return a.alias.localeCompare(b.alias);
      });

      writeCacheJson(adapters, leaderboardCacheKey(classId), result, READ_CACHE_TTL_SEC);
      return result;
    },

    listClassAIs(classId: string, levelId: string): ClassAIEntry[] {
      assertTeacher();

      const cacheKey = classAIsCacheKey(classId, levelId);
      const cached = readCacheJson<ClassAIEntry[]>(adapters, cacheKey);
      if (cached) {
        return cached;
      }

      const rows = getSubmissionsSheet().getDataRows();
      const latestByAlias = new Map<string, ClassAIEntry>();

      for (const row of rows) {
        if (
          cellString(row[SUB_COL.classId]) !== classId ||
          cellString(row[SUB_COL.levelId]) !== levelId ||
          cellString(row[SUB_COL.kind]) !== 'ai'
        ) {
          continue;
        }
        const alias = cellString(row[SUB_COL.alias]);
        latestByAlias.set(alias, {
          alias,
          codeHash: cellString(row[SUB_COL.codeHash]),
          code: cellString(row[SUB_COL.code]),
          submittedAt: cellString(row[SUB_COL.serverReceivedAt]),
        });
      }

      const entries = Array.from(latestByAlias.values()).reverse();
      writeCacheJson(adapters, cacheKey, entries, READ_CACHE_TTL_SEC);
      return entries;
    },

    submitBatchResults(rows: BatchResultRow[]): SubmitResponse {
      assertTeacher();
      if (rows.length === 0) {
        return { ok: true };
      }

      const locked = withLock<SubmitResponse>(() => {
        const sheet = getBatchResultsSheet();
        const existingRows = sheet.getDataRows();
        const seenKeys = new Set<string>();

        for (const existing of existingRows) {
          seenKeys.add(
            batchDedupKey(
              cellString(existing[BATCH_COL.batchId]),
              cellString(existing[BATCH_COL.playerAlias]),
              cellString(existing[BATCH_COL.opponentAlias]),
              cellNumber(existing[BATCH_COL.seed]),
            ),
          );
        }

        const nowIso = adapters.utilities.nowIso();
        const rowsToAppend: CellValue[][] = [];
        const touchedClasses = new Set<string>();

        for (const row of rows) {
          const key = batchDedupKey(row.batchId, row.playerAlias, row.opponentAlias, row.seed);
          if (seenKeys.has(key)) {
            continue;
          }
          seenKeys.add(key);
          touchedClasses.add(row.classId);
          rowsToAppend.push([
            row.batchId,
            row.classId,
            row.levelId,
            row.playerAlias,
            row.opponentAlias,
            row.playerCodeHash,
            row.opponentCodeHash,
            row.seed,
            row.outcome,
            row.turns,
            nowIso,
          ]);
        }

        if (rowsToAppend.length === 0) {
          return { ok: true, duplicate: true };
        }

        sheet.appendRows(rowsToAppend);
        for (const classId of touchedClasses) {
          adapters.cache.remove(leaderboardCacheKey(classId));
        }

        return { ok: true };
      });

      if (!locked.acquired) {
        return { ok: false, retryAfterMs };
      }
      return locked.value;
    },

    exportGradesCsv(classId: string): string {
      assertTeacher();

      const rows = getSubmissionsSheet().getDataRows();
      const groups = new Map<
        string,
        {
          email: string;
          alias: string;
          levelId: string;
          latestTests?: TestReport;
          latestTicket?: ExitTicket;
          maxPasteEvents: number;
          lastSubmittedAt: string;
        }
      >();

      for (const row of rows) {
        if (cellString(row[SUB_COL.classId]) !== classId) {
          continue;
        }
        const email = normalizeEmail(cellString(row[SUB_COL.email]));
        const alias = cellString(row[SUB_COL.alias]);
        const levelId = cellString(row[SUB_COL.levelId]);
        const kind = cellString(row[SUB_COL.kind]);
        const receivedAt = cellString(row[SUB_COL.serverReceivedAt]);
        const pasteEvents = cellNumber(row[SUB_COL.pasteEvents]);
        const payloadJson = cellString(row[SUB_COL.payloadJson]);

        const groupKey = `${email}\0${levelId}`;
        let group = groups.get(groupKey);
        if (!group) {
          group = {
            email,
            alias,
            levelId,
            maxPasteEvents: pasteEvents,
            lastSubmittedAt: receivedAt,
          };
          groups.set(groupKey, group);
        } else {
          if (alias) group.alias = alias;
          if (pasteEvents > group.maxPasteEvents) {
            group.maxPasteEvents = pasteEvents;
          }
          if (receivedAt > group.lastSubmittedAt) {
            group.lastSubmittedAt = receivedAt;
          }
        }

        if (kind === 'tests') {
          const report = parseJsonSafe<TestReport>(payloadJson);
          if (report) group.latestTests = report;
        } else if (kind === 'exit-ticket') {
          const ticket = parseJsonSafe<ExitTicket>(payloadJson);
          if (ticket) group.latestTicket = ticket;
        }
      }

      const csvRows: GradeCsvRow[] = Array.from(groups.values())
        .sort((a, b) => {
          const emailCmp = a.email.localeCompare(b.email);
          return emailCmp !== 0 ? emailCmp : a.levelId.localeCompare(b.levelId);
        })
        .map((g) => ({
          email: g.email,
          alias: g.alias,
          classId,
          levelId: g.levelId,
          basicPassed: g.latestTests?.basicPassed ?? 0,
          basicTotal: g.latestTests?.basicTotal ?? 0,
          hardPassed: g.latestTests?.hardPassed ?? 0,
          hardTotal: g.latestTests?.hardTotal ?? 0,
          usedSkeleton: g.latestTests?.usedSkeleton ?? false,
          exitTicketLevel: computeExitTicketLevel(g.latestTicket),
          pasteEvents: g.maxPasteEvents,
          lastSubmittedAt: g.lastSubmittedAt,
        }));

      return formatGradesCsv(csvRows);
    },
  };
  return api;
}

/**
 * Wrap the synchronous storage service as an async StorageApi compatible with @pt/contracts.
 */
export function createStorageApi(adapters: StorageAdapters): StorageApi {
  const sync = createSyncStorage(adapters);
  return {
    async whoami() {
      return sync.whoami();
    },
    async submit(s) {
      return sync.submit(s);
    },
    async listGhosts(levelId, limit) {
      return sync.listGhosts(levelId, limit);
    },
    async leaderboard(classId) {
      return sync.leaderboard(classId);
    },
    async listClassAIs(classId, levelId) {
      return sync.listClassAIs(classId, levelId);
    },
    async submitBatchResults(rows) {
      return sync.submitBatchResults(rows);
    },
    async exportGradesCsv(classId) {
      return sync.exportGradesCsv(classId);
    },
  };
}
