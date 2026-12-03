import {
  DEFAULT_CLASS_CAPACITY,
  EXIT_TICKET_REASONS,
  JOIN_LOCK_MINUTES,
  JOIN_MAX_FAILURES,
  type BatchResultRow,
  type ClassAIEntry,
  type BattleSummary,
  type ClassInfo,
  type ExitTicket,
  type GhostEntry,
  type JoinClassResult,
  type LeaderboardRow,
  type Outcome,
  type Role,
  type SolutionResult,
  type StorageApi,
  type Submission,
  type SubmitResponse,
  type TestReport,
  type WhoAmI,
} from '@pt/contracts';
import type { CellValue, SheetHandle, StorageAdapters } from './adapters';
import { generateUniqueAlias } from './alias';
import { normalizeEmail, revokeSession, type Caller } from './auth';
import { computeExitTicketLevel, csvVariantId, formatGradesCsv, type GradeCsvRow } from './csv';
import { MESSAGES, RpcError } from './errors';
import { generateClassId, generateJoinCode } from './ids';
import {
  BATCH_COL,
  BATCH_RESULTS_HEADERS,
  CACHE_MAX_TTL_SEC,
  CLASS_COL,
  CLASSES_HEADERS,
  DEFAULT_RETRY_AFTER_MS,
  LOCK_TIMEOUT_MS,
  MAX_BATCH_ROWS,
  MAX_CACHE_VALUE_BYTES,
  MAX_CLASS_NAME_LENGTH,
  MAX_CODE_LENGTH,
  MAX_GHOST_LIMIT,
  MEMBER_COL,
  MEMBERSHIPS_HEADERS,
  READ_CACHE_TTL_SEC,
  RELEASE_COL,
  SHEET_NAMES,
  SOLUTION_RELEASE_HEADERS,
  SUB_COL,
  SUBMISSION_DEDUP_CACHE_TTL_SEC,
  SUBMISSIONS_HEADERS,
  TEACHER_EMAIL_COL,
  TEACHERS_HEADERS,
} from './schema';

export type SyncStorageApi = {
  [K in keyof StorageApi]: StorageApi[K] extends (...args: infer A) => Promise<infer R>
    ? (...args: A) => R
    : StorageApi[K];
};

const LEVEL_ID_PATTERN = /^(js|gas)-s[12]-u\d{2}$/;
const CLASS_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const OUTCOMES: readonly string[] = ['win', 'lose', 'draw', 'error', 'timeout'];
const DIFFICULTIES: readonly string[] = ['normal', 'hard'];

interface ClassRow {
  /** 資料列索引（標題後第一列為 0） */
  index: number;
  classId: string;
  name: string;
  teacherEmail: string;
  joinCode: string;
  capacity: number;
  archived: boolean;
  createdAt: string;
}

interface MemberRow {
  classId: string;
  email: string;
  displayName: string;
  alias: string;
  role: 'teacher' | 'student';
  joinedAt: string;
}

interface Access {
  cls: ClassRow;
  member: MemberRow | undefined;
  /** 這個班的開班老師（同時仍列在 teachers 分頁） */
  isOwner: boolean;
}

function cellString(cell: CellValue | undefined): string {
  if (cell === undefined || cell === null) return '';
  return String(cell);
}

function cellNumber(cell: CellValue | undefined): number {
  if (typeof cell === 'number') return cell;
  const parsed = Number(cell);
  return Number.isFinite(parsed) ? parsed : 0;
}

function cellBool(cell: CellValue | undefined): boolean {
  return cellString(cell).trim().toLowerCase() === 'true';
}

function invalid(message: string): RpcError {
  return new RpcError('INVALID', message);
}

function forbidden(message: string): RpcError {
  return new RpcError('FORBIDDEN', message);
}

function notFound(message: string): RpcError {
  return new RpcError('NOT_FOUND', message);
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function reqString(v: unknown, label: string, maxLength = 200): string {
  if (typeof v !== 'string' || v.length === 0 || v.length > maxLength) {
    throw invalid(`參數「${label}」格式錯誤。`);
  }
  return v;
}

function reqClassId(v: unknown): string {
  if (typeof v !== 'string' || !CLASS_ID_PATTERN.test(v)) {
    throw invalid('參數「classId」格式錯誤。');
  }
  return v;
}

function reqLevelId(v: unknown): string {
  if (typeof v !== 'string' || !LEVEL_ID_PATTERN.test(v)) {
    throw invalid('levelId 格式錯誤。');
  }
  return v;
}

function reqFiniteNumber(v: unknown, label: string): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    throw invalid(`參數「${label}」必須是數字。`);
  }
  return v;
}

function subDedupCacheKey(submissionId: string): string {
  return `sub:${submissionId}`;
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
function joinFailKey(email: string): string {
  return `joinfail:${email}`;
}

function batchDedupKey(
  batchId: string,
  playerAlias: string,
  opponentAlias: string,
  seed: number,
): string {
  return JSON.stringify([batchId, playerAlias, opponentAlias, seed]);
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

const MAX_EXIT_TICKET_NOTE_LENGTH = 100;

/** 匯出用：歷史資料中格式異常的數字欄位一律當 0，不拋錯。 */
function safeCount(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0;
}

function reqInt(v: unknown, label: string): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || !Number.isInteger(v)) {
    throw invalid(`參數「${label}」必須是整數。`);
  }
  return v;
}

function reqNonNegInt(v: unknown, label: string): number {
  const n = reqInt(v, label);
  if (n < 0) throw invalid(`參數「${label}」不可為負數。`);
  return n;
}

function reqBool(v: unknown, label: string): boolean {
  if (typeof v !== 'boolean') throw invalid(`參數「${label}」必須是 true 或 false。`);
  return v;
}

/** 依 ExitTicket 契約逐欄檢查（儲存層沒有 trace，只檢查型別與範圍）。 */
function validateExitTicket(t: unknown): asserts t is ExitTicket {
  if (!isPlainObject(t)) throw invalid('缺少出場單 ticket。');
  reqInt(t.line, 'ticket.line');
  reqInt(t.stepSeq, 'ticket.stepSeq');
  reqInt(t.battleSeed, 'ticket.battleSeed');
  if (typeof t.reason !== 'string' || !(EXIT_TICKET_REASONS as readonly string[]).includes(t.reason)) {
    throw invalid('出場單 reason 格式錯誤。');
  }
  if (typeof t.note !== 'string' || t.note.length > MAX_EXIT_TICKET_NOTE_LENGTH) {
    throw invalid(`出場單說明必須是字串，且不超過 ${MAX_EXIT_TICKET_NOTE_LENGTH} 字。`);
  }
  reqBool(t.diagnosedSample, 'ticket.diagnosedSample');
  reqBool(t.lineVerified, 'ticket.lineVerified');
  if (t.reasonMatched !== undefined) reqBool(t.reasonMatched, 'ticket.reasonMatched');
}

const MAX_VARIANT_ID_LENGTH = 32;

function validateTestReport(r: unknown): asserts r is TestReport {
  if (!isPlainObject(r)) throw invalid('缺少測資報告 report。');
  reqString(r.levelId, 'report.levelId', 100);
  reqBool(r.usedSkeleton, 'report.usedSkeleton');
  // 題目變體 id：選填（相容舊離線佇列），有值才驗證
  if (r.variantId !== undefined) reqString(r.variantId, 'report.variantId', MAX_VARIANT_ID_LENGTH);
  if (!Array.isArray(r.results)) {
    throw invalid('測資報告 results 必須是陣列。');
  }
  for (const key of ['basicPassed', 'basicTotal', 'hardPassed', 'hardTotal', 'actionPoints'] as const) {
    reqNonNegInt(r[key], `report.${key}`);
  }
}

function validateBattleSummary(b: unknown): asserts b is BattleSummary {
  if (!isPlainObject(b)) throw invalid('缺少對戰摘要 summary。');
  reqInt(b.seed, 'summary.seed');
  reqNonNegInt(b.actionPointsPerTurn, 'summary.actionPointsPerTurn');
  if (typeof b.outcome !== 'string' || !OUTCOMES.includes(b.outcome)) {
    throw invalid('對戰摘要 outcome 格式錯誤。');
  }
  reqNonNegInt(b.turns, 'summary.turns');
  if (b.opponentCodeHash !== undefined && (typeof b.opponentCodeHash !== 'string' || b.opponentCodeHash.length > 200)) {
    throw invalid('對戰摘要 opponentCodeHash 格式錯誤。');
  }
}

function validateSubmission(s: unknown): asserts s is Submission {
  if (!isPlainObject(s)) throw invalid('提交資料格式錯誤。');
  if (typeof s.submissionId !== 'string' || s.submissionId.trim().length === 0 || s.submissionId.length > 100) {
    throw invalid('缺少 submissionId。');
  }
  reqClassId(s.classId);
  reqLevelId(s.levelId);
  if (typeof s.difficulty !== 'string' || !DIFFICULTIES.includes(s.difficulty)) {
    throw invalid('難度（difficulty）格式錯誤。');
  }
  if (typeof s.code !== 'string') throw invalid('缺少程式碼欄位。');
  if (s.code.length > MAX_CODE_LENGTH) throw invalid(`程式碼超過 ${MAX_CODE_LENGTH} 字元上限。`);
  if (typeof s.codeHash !== 'string' || s.codeHash.length > 200) throw invalid('codeHash 格式錯誤。');
  if (typeof s.clientCreatedAt !== 'string' || s.clientCreatedAt.length > 100) {
    throw invalid('clientCreatedAt 格式錯誤。');
  }
  if (typeof s.clientVersion !== 'string' || s.clientVersion.length > 100) {
    throw invalid('clientVersion 格式錯誤。');
  }
  if (typeof s.pasteEvents !== 'number' || !Number.isFinite(s.pasteEvents) || s.pasteEvents < 0) {
    throw invalid('pasteEvents 格式錯誤。');
  }
  switch (s.kind) {
    case 'tests':
      validateTestReport(s.report);
      return;
    case 'battle':
      validateBattleSummary(s.summary);
      return;
    case 'exit-ticket':
      validateExitTicket(s.ticket);
      return;
    case 'ai':
      return;
    default:
      throw invalid('不支援的提交類型。');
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

function validateBatchRowShape(row: unknown, index: number): BatchResultRow {
  const at = `第 ${index + 1} 列`;
  if (!isPlainObject(row)) throw invalid(`${at}格式錯誤。`);
  reqString(row.batchId, `${at} batchId`, 100);
  reqClassId(row.classId);
  reqLevelId(row.levelId);
  reqString(row.playerAlias, `${at} playerAlias`, 100);
  reqString(row.opponentAlias, `${at} opponentAlias`, 100);
  if (typeof row.playerCodeHash !== 'string' || row.playerCodeHash.length > 200) {
    throw invalid(`${at} playerCodeHash 格式錯誤。`);
  }
  if (typeof row.opponentCodeHash !== 'string' || row.opponentCodeHash.length > 200) {
    throw invalid(`${at} opponentCodeHash 格式錯誤。`);
  }
  reqFiniteNumber(row.seed, `${at} seed`);
  reqFiniteNumber(row.turns, `${at} turns`);
  if (typeof row.outcome !== 'string' || !OUTCOMES.includes(row.outcome)) {
    throw invalid(`${at} outcome 格式錯誤。`);
  }
  return row as unknown as BatchResultRow;
}

/**
 * 建立「以呼叫者為範圍」的同步儲存服務。呼叫者身分由 rpc.ts 驗證 Session 後傳入；
 * 這裡的每個方法都不信任參數中的任何身分資訊。
 */
export function createSyncStorage(adapters: StorageAdapters, caller: Caller): SyncStorageApi {
  const retryAfterMs = adapters.retryAfterMs ?? DEFAULT_RETRY_AFTER_MS;
  const email = normalizeEmail(caller.email);

  const nowMs = (): number => adapters.utilities.nowMs();
  const nowIso = (): string => new Date(nowMs()).toISOString();
  const random = (n: number): number => adapters.utilities.randomInt(n);

  // ── 試算表存取 ──
  const sheet = (name: string, headers: readonly string[]): SheetHandle =>
    adapters.spreadsheet.ensureSheet(name, headers);
  const submissionsSheet = (): SheetHandle => sheet(SHEET_NAMES.submissions, SUBMISSIONS_HEADERS);
  const batchSheet = (): SheetHandle => sheet(SHEET_NAMES.batchResults, BATCH_RESULTS_HEADERS);
  const classesSheet = (): SheetHandle => sheet(SHEET_NAMES.classes, CLASSES_HEADERS);
  const membershipsSheet = (): SheetHandle => sheet(SHEET_NAMES.memberships, MEMBERSHIPS_HEADERS);
  const releaseSheet = (): SheetHandle => sheet(SHEET_NAMES.solutionRelease, SOLUTION_RELEASE_HEADERS);

  const readClasses = (): ClassRow[] =>
    classesSheet()
      .getDataRows()
      .map((row, index) => {
        const capacity = cellNumber(row[CLASS_COL.capacity]);
        return {
          index,
          classId: cellString(row[CLASS_COL.classId]).trim(),
          name: cellString(row[CLASS_COL.name]),
          teacherEmail: normalizeEmail(cellString(row[CLASS_COL.teacherEmail])),
          joinCode: cellString(row[CLASS_COL.joinCode]).trim().toUpperCase(),
          capacity: capacity > 0 ? capacity : DEFAULT_CLASS_CAPACITY,
          archived: cellBool(row[CLASS_COL.archived]),
          createdAt: cellString(row[CLASS_COL.createdAt]),
        };
      })
      .filter((c) => c.classId.length > 0);

  const readMemberships = (): MemberRow[] =>
    membershipsSheet()
      .getDataRows()
      .map((row) => ({
        classId: cellString(row[MEMBER_COL.classId]).trim(),
        email: normalizeEmail(cellString(row[MEMBER_COL.email])),
        displayName: cellString(row[MEMBER_COL.displayName]),
        alias: cellString(row[MEMBER_COL.alias]).trim(),
        role: cellString(row[MEMBER_COL.role]).trim() === 'teacher' ? ('teacher' as const) : ('student' as const),
        joinedAt: cellString(row[MEMBER_COL.joinedAt]),
      }))
      .filter((m) => m.classId.length > 0 && m.email.length > 0);

  const classRowValues = (c: ClassRow): CellValue[] => [
    c.classId,
    c.name,
    c.teacherEmail,
    c.joinCode,
    c.capacity,
    c.archived ? 'true' : 'false',
    c.createdAt,
  ];

  /** teachers 分頁只讀 A 欄（第 1 列為標題）。 */
  const isTeacher = (): boolean =>
    sheet(SHEET_NAMES.teachers, TEACHERS_HEADERS)
      .getColumnValues(TEACHER_EMAIL_COL)
      .some((cell) => normalizeEmail(cellString(cell)) === email);

  const roleOfCaller = (): Role => (isTeacher() ? 'teacher' : 'student');

  // ── 鎖與頻率限制 ──
  const withLock = <T>(fn: () => T): T => {
    if (!adapters.lock.tryLock(LOCK_TIMEOUT_MS)) {
      throw new RpcError('BUSY', MESSAGES.busy, retryAfterMs);
    }
    try {
      return fn();
    } finally {
      adapters.lock.releaseLock();
    }
  };

  const joinFailTtlSec = Math.min(CACHE_MAX_TTL_SEC, JOIN_LOCK_MINUTES * 60);

  const assertJoinNotLocked = (): void => {
    const state = parseJsonSafe<{ count: number; lockedUntil: number }>(
      adapters.cache.get(joinFailKey(email)) ?? '',
    );
    if (state && state.lockedUntil > nowMs()) {
      const waitMs = state.lockedUntil - nowMs();
      const minutes = Math.max(1, Math.ceil(waitMs / 60_000));
      throw new RpcError('RATE_LIMITED', `加入代碼輸入錯誤次數過多，請約 ${minutes} 分鐘後再試。`, waitMs);
    }
  };

  const recordJoinFailure = (): void => {
    const state = parseJsonSafe<{ count: number; lockedUntil: number }>(
      adapters.cache.get(joinFailKey(email)) ?? '',
    );
    // 上一輪的鎖已到期 → 從 0 重新計算
    const previous = state && state.lockedUntil <= nowMs() && state.lockedUntil > 0 ? 0 : (state?.count ?? 0);
    const count = previous + 1;
    const lockedUntil = count >= JOIN_MAX_FAILURES ? nowMs() + JOIN_LOCK_MINUTES * 60_000 : 0;
    adapters.cache.put(joinFailKey(email), JSON.stringify({ count, lockedUntil }), joinFailTtlSec);
  };

  // ── 快取 ──
  const readCacheJson = <T>(key: string): T | null => {
    const raw = adapters.cache.get(key);
    return raw ? (parseJsonSafe<T>(raw) ?? null) : null;
  };
  const writeCacheJson = (key: string, value: unknown): void => {
    const json = JSON.stringify(value);
    if (json.length > MAX_CACHE_VALUE_BYTES) return;
    adapters.cache.put(key, json, READ_CACHE_TTL_SEC);
  };

  // ── 授權 ──
  /** 班級成員（含開班老師）；找不到班與不是成員一律 FORBIDDEN，避免探測 classId。 */
  const requireAccess = (classId: string): Access => {
    const cls = readClasses().find((c) => c.classId === classId);
    if (!cls) throw forbidden(MESSAGES.notMember);
    const member = readMemberships().find((m) => m.classId === classId && m.email === email);
    const isOwner = cls.teacherEmail === email && isTeacher();
    if (!member && !isOwner) throw forbidden(MESSAGES.notMember);
    return { cls, member, isOwner };
  };

  /** 開班老師；用於老師端 API。 */
  const requireOwner = (classId: string): Access => {
    if (!isTeacher()) throw forbidden(MESSAGES.notTeacher);
    const cls = readClasses().find((c) => c.classId === classId);
    if (!cls) throw notFound(MESSAGES.classNotFound);
    if (cls.teacherEmail !== email) throw forbidden(MESSAGES.notOwner);
    const member = readMemberships().find((m) => m.classId === classId && m.email === email);
    return { cls, member, isOwner: true };
  };

  const toClassInfo = (
    cls: ClassRow,
    member: MemberRow | undefined,
    showAdmin: boolean,
    members: readonly MemberRow[],
  ): ClassInfo => {
    const info: ClassInfo = {
      classId: cls.classId,
      name: cls.name,
      myRole: member?.role ?? (showAdmin ? 'teacher' : 'student'),
      alias: member?.alias ?? '',
      archived: cls.archived,
    };
    if (showAdmin) {
      info.joinCode = cls.joinCode;
      info.capacity = cls.capacity;
      info.memberCount = members.filter((m) => m.classId === cls.classId && m.role === 'student').length;
    }
    return info;
  };

  const buildWhoAmI = (): WhoAmI => {
    const teacher = isTeacher();
    const classes = readClasses();
    const members = readMemberships();
    const mine = members.filter((m) => m.email === email);
    const infos: ClassInfo[] = [];
    for (const member of mine) {
      const cls = classes.find((c) => c.classId === member.classId);
      if (!cls) continue;
      const showAdmin = teacher && member.role === 'teacher' && cls.teacherEmail === email;
      infos.push(toClassInfo(cls, member, showAdmin, members));
    }
    return {
      email,
      displayName: caller.displayName,
      role: teacher ? 'teacher' : 'student',
      classes: infos,
    };
  };

  const aliasesInClass = (members: readonly MemberRow[], classId: string): Set<string> => {
    const used = new Set<string>();
    for (const m of members) {
      if (m.classId === classId && m.alias) used.add(m.alias);
    }
    return used;
  };

  const api: SyncStorageApi = {
    // ── 所有登入者 ──
    whoami(): WhoAmI {
      return buildWhoAmI();
    },

    joinClass(rawCode: string): JoinClassResult {
      if (typeof rawCode !== 'string' || rawCode.length > 64) {
        throw invalid('請輸入加入代碼。');
      }
      const code = rawCode.trim().toUpperCase();
      // 鎖外先擋一次（省下搶鎖），但真正的判斷在鎖內：
      // 同時送出的猜碼請求都可能在鎖外通過，必須進鎖後再檢查一次，否則可繞過 5 次鎖定。
      assertJoinNotLocked();

      return withLock<JoinClassResult>(() => {
        assertJoinNotLocked();
        const cls = code ? readClasses().find((c) => c.joinCode === code) : undefined;
        if (!cls) {
          recordJoinFailure();
          return { ok: false, reason: 'NOT_FOUND' };
        }
        const members = readMemberships();
        if (members.some((m) => m.classId === cls.classId && m.email === email)) {
          return { ok: false, reason: 'ALREADY_MEMBER' };
        }
        if (cls.archived) {
          return { ok: false, reason: 'ARCHIVED' };
        }
        const studentCount = members.filter((m) => m.classId === cls.classId && m.role === 'student').length;
        if (studentCount >= cls.capacity) {
          return { ok: false, reason: 'FULL' };
        }

        const member: MemberRow = {
          classId: cls.classId,
          email,
          displayName: caller.displayName,
          alias: generateUniqueAlias(aliasesInClass(members, cls.classId), random),
          role: 'student',
          joinedAt: nowIso(),
        };
        membershipsSheet().appendRow([
          member.classId,
          member.email,
          member.displayName,
          member.alias,
          member.role,
          member.joinedAt,
        ]);
        adapters.cache.remove(joinFailKey(email));
        return { ok: true, class: toClassInfo(cls, member, false, [...members, member]) };
      });
    },

    submit(s: Submission): SubmitResponse {
      validateSubmission(s);
      const { cls, member } = requireAccess(s.classId);
      if (cls.archived) {
        throw forbidden(MESSAGES.classArchived);
      }
      const alias = member?.alias ?? '';

      if (adapters.cache.get(subDedupCacheKey(s.submissionId)) === '1') {
        return { ok: true, duplicate: true };
      }

      return withLock<SubmitResponse>(() => {
        if (adapters.cache.get(subDedupCacheKey(s.submissionId)) === '1') {
          return { ok: true, duplicate: true };
        }
        const sheetHandle = submissionsSheet();
        // 只讀 submissionId 一欄，避免在鎖內讀出整張表（含大段程式碼）
        for (const id of sheetHandle.getColumnValues(SUB_COL.submissionId)) {
          if (cellString(id) === s.submissionId) {
            adapters.cache.put(subDedupCacheKey(s.submissionId), '1', SUBMISSION_DEDUP_CACHE_TTL_SEC);
            return { ok: true, duplicate: true };
          }
        }

        sheetHandle.appendRow([
          s.submissionId,
          nowIso(),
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
          serializeSubmissionPayload(s),
        ]);
        adapters.cache.put(subDedupCacheKey(s.submissionId), '1', SUBMISSION_DEDUP_CACHE_TTL_SEC);
        if (s.kind === 'ai') {
          adapters.cache.remove(ghostsCacheKey(s.classId, s.levelId));
          adapters.cache.remove(classAIsCacheKey(s.classId, s.levelId));
        }
        return { ok: true };
      });
    },

    listGhosts(classId: string, levelId: string, limit?: number): GhostEntry[] {
      reqClassId(classId);
      reqLevelId(levelId);
      if (limit !== undefined && (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 0)) {
        throw invalid('參數「limit」格式錯誤。');
      }
      requireAccess(classId);
      const take = limit === undefined ? undefined : Math.min(limit, MAX_GHOST_LIMIT);

      const cacheKey = ghostsCacheKey(classId, levelId);
      let entries = readCacheJson<GhostEntry[]>(cacheKey);
      if (!entries) {
        const latestByAlias = new Map<string, GhostEntry>();
        for (const row of submissionsSheet().getDataRows()) {
          if (
            cellString(row[SUB_COL.classId]) !== classId ||
            cellString(row[SUB_COL.levelId]) !== levelId ||
            cellString(row[SUB_COL.kind]) !== 'ai'
          ) {
            continue;
          }
          const alias = cellString(row[SUB_COL.alias]);
          latestByAlias.delete(alias);
          latestByAlias.set(alias, {
            alias,
            levelId,
            codeHash: cellString(row[SUB_COL.codeHash]),
            code: cellString(row[SUB_COL.code]),
            submittedAt: cellString(row[SUB_COL.serverReceivedAt]),
          });
        }
        entries = Array.from(latestByAlias.values()).reverse();
        writeCacheJson(cacheKey, entries);
      }
      return take === undefined ? entries : entries.slice(0, take);
    },

    leaderboard(classId: string): LeaderboardRow[] {
      reqClassId(classId);
      requireAccess(classId);

      const cached = readCacheJson<LeaderboardRow[]>(leaderboardCacheKey(classId));
      if (cached) return cached;

      const statsByAlias = new Map<string, LeaderboardRow>();
      for (const row of batchSheet().getDataRows()) {
        if (cellString(row[BATCH_COL.classId]) !== classId) continue;
        const alias = cellString(row[BATCH_COL.playerAlias]);
        const outcome = cellString(row[BATCH_COL.outcome]) as Outcome;
        let entry = statsByAlias.get(alias);
        if (!entry) {
          entry = { alias, wins: 0, losses: 0, draws: 0, titles: [] };
          statsByAlias.set(alias, entry);
        }
        if (outcome === 'win') entry.wins += 1;
        else if (outcome === 'draw') entry.draws += 1;
        else if (isLossOutcome(outcome)) entry.losses += 1;
      }

      const result = Array.from(statsByAlias.values()).sort((a, b) => {
        if (b.wins !== a.wins) return b.wins - a.wins;
        if (b.draws !== a.draws) return b.draws - a.draws;
        if (a.losses !== b.losses) return a.losses - b.losses;
        return a.alias.localeCompare(b.alias);
      });
      writeCacheJson(leaderboardCacheKey(classId), result);
      return result;
    },

    getSolution(classId: string, levelId: string): SolutionResult {
      reqClassId(classId);
      reqLevelId(levelId);
      const { isOwner } = requireAccess(classId);
      const solution = Object.prototype.hasOwnProperty.call(adapters.solutions, levelId)
        ? adapters.solutions[levelId]
        : undefined;

      if (isOwner) {
        if (solution === undefined) throw notFound('找不到這一關的標準解。');
        return { released: true, code: solution };
      }
      if (!isReleased(classId, levelId)) {
        return { released: false };
      }
      if (solution === undefined) throw notFound('找不到這一關的標準解。');
      return { released: true, code: solution };
    },

    listReleasedSolutions(classId: string): string[] {
      reqClassId(classId);
      requireAccess(classId);
      const released = new Set<string>();
      for (const row of releaseSheet().getDataRows()) {
        if (cellString(row[RELEASE_COL.classId]).trim() === classId && cellBool(row[RELEASE_COL.released])) {
          released.add(cellString(row[RELEASE_COL.levelId]).trim());
        }
      }
      return Array.from(released).sort();
    },

    signOut(): { ok: true } {
      revokeSession(adapters, caller);
      return { ok: true };
    },

    // ── 老師 ──
    createClass(name: string): ClassInfo {
      if (!isTeacher()) throw forbidden(MESSAGES.notTeacher);
      const trimmed = typeof name === 'string' ? name.trim() : '';
      if (trimmed.length === 0 || trimmed.length > MAX_CLASS_NAME_LENGTH) {
        throw invalid(`班級名稱需為 1–${MAX_CLASS_NAME_LENGTH} 個字。`);
      }

      return withLock(() => {
        const classes = readClasses();
        const classId = generateClassId(new Set(classes.map((c) => c.classId)), random);
        const joinCode = generateJoinCode(new Set(classes.map((c) => c.joinCode)), random);
        const cls: ClassRow = {
          index: classes.length,
          classId,
          name: trimmed,
          teacherEmail: email,
          joinCode,
          capacity: DEFAULT_CLASS_CAPACITY,
          archived: false,
          createdAt: nowIso(),
        };
        const member: MemberRow = {
          classId,
          email,
          displayName: caller.displayName,
          alias: generateUniqueAlias(new Set(), random),
          role: 'teacher',
          joinedAt: cls.createdAt,
        };
        classesSheet().appendRow(classRowValues(cls));
        membershipsSheet().appendRow([
          member.classId,
          member.email,
          member.displayName,
          member.alias,
          member.role,
          member.joinedAt,
        ]);
        return toClassInfo(cls, member, true, [member]);
      });
    },

    setClassArchived(classId: string, archived: boolean): ClassInfo {
      reqClassId(classId);
      if (typeof archived !== 'boolean') throw invalid('參數「archived」必須是布林值。');
      requireOwner(classId);

      return withLock(() => {
        const { cls, member } = requireOwner(classId);
        const updated: ClassRow = { ...cls, archived };
        classesSheet().updateRow(cls.index, classRowValues(updated));
        return toClassInfo(updated, member, true, readMemberships());
      });
    },

    resetJoinCode(classId: string): ClassInfo {
      reqClassId(classId);
      requireOwner(classId);

      return withLock(() => {
        const { cls, member } = requireOwner(classId);
        const all = readClasses();
        const joinCode = generateJoinCode(new Set(all.map((c) => c.joinCode)), random);
        const updated: ClassRow = { ...cls, joinCode };
        classesSheet().updateRow(cls.index, classRowValues(updated));
        return toClassInfo(updated, member, true, readMemberships());
      });
    },

    setSolutionReleased(classId: string, levelId: string, released: boolean): { ok: true } {
      reqClassId(classId);
      reqLevelId(levelId);
      if (typeof released !== 'boolean') throw invalid('參數「released」必須是布林值。');
      requireOwner(classId);
      if (!Object.prototype.hasOwnProperty.call(adapters.solutions, levelId)) {
        throw notFound('找不到這一關的標準解。');
      }

      return withLock(() => {
        requireOwner(classId);
        const handle = releaseSheet();
        const rows = handle.getDataRows();
        const values: CellValue[] = [classId, levelId, released ? 'true' : 'false', nowIso()];
        const idx = rows.findIndex(
          (row) =>
            cellString(row[RELEASE_COL.classId]).trim() === classId &&
            cellString(row[RELEASE_COL.levelId]).trim() === levelId,
        );
        if (idx >= 0) handle.updateRow(idx, values);
        else handle.appendRow(values);
        return { ok: true as const };
      });
    },

    listClassAIs(classId: string, levelId: string): ClassAIEntry[] {
      reqClassId(classId);
      reqLevelId(levelId);
      requireOwner(classId);

      const cacheKey = classAIsCacheKey(classId, levelId);
      const cached = readCacheJson<ClassAIEntry[]>(cacheKey);
      if (cached) return cached;

      const latestByAlias = new Map<string, ClassAIEntry>();
      for (const row of submissionsSheet().getDataRows()) {
        if (
          cellString(row[SUB_COL.classId]) !== classId ||
          cellString(row[SUB_COL.levelId]) !== levelId ||
          cellString(row[SUB_COL.kind]) !== 'ai'
        ) {
          continue;
        }
        const alias = cellString(row[SUB_COL.alias]);
        latestByAlias.delete(alias);
        latestByAlias.set(alias, {
          alias,
          codeHash: cellString(row[SUB_COL.codeHash]),
          code: cellString(row[SUB_COL.code]),
          submittedAt: cellString(row[SUB_COL.serverReceivedAt]),
        });
      }
      const entries = Array.from(latestByAlias.values()).reverse();
      writeCacheJson(cacheKey, entries);
      return entries;
    },

    submitBatchResults(rows: BatchResultRow[]): SubmitResponse {
      if (!Array.isArray(rows)) throw invalid('批次結果必須是陣列。');
      if (rows.length > MAX_BATCH_ROWS) throw invalid(`單次最多寫入 ${MAX_BATCH_ROWS} 列。`);
      if (!isTeacher()) throw forbidden(MESSAGES.notTeacher);
      if (rows.length === 0) return { ok: true };

      // 逐列驗證：全部通過才寫入（任何一列不合法 → 整批拒絕）
      const classes = readClasses();
      const members = readMemberships();
      const aliasesByClass = new Map<string, Set<string>>();
      for (const [index, raw] of rows.entries()) {
        const row = validateBatchRowShape(raw, index);
        const cls = classes.find((c) => c.classId === row.classId);
        if (!cls) throw forbidden('批次結果含有不存在或不屬於你的班級。');
        if (cls.teacherEmail !== email) throw forbidden('批次結果含有不屬於你的班級。');
        let aliases = aliasesByClass.get(cls.classId);
        if (!aliases) {
          aliases = aliasesInClass(members, cls.classId);
          aliasesByClass.set(cls.classId, aliases);
        }
        if (!aliases.has(row.playerAlias) || !aliases.has(row.opponentAlias)) {
          throw forbidden(`第 ${index + 1} 列的代號不是這個班的成員，整批已拒絕。`);
        }
      }

      return withLock<SubmitResponse>(() => {
        const handle = batchSheet();
        const seenKeys = new Set<string>();
        for (const existing of handle.getDataRows()) {
          seenKeys.add(
            batchDedupKey(
              cellString(existing[BATCH_COL.batchId]),
              cellString(existing[BATCH_COL.playerAlias]),
              cellString(existing[BATCH_COL.opponentAlias]),
              cellNumber(existing[BATCH_COL.seed]),
            ),
          );
        }

        const recordedAt = nowIso();
        const rowsToAppend: CellValue[][] = [];
        const touchedClasses = new Set<string>();
        for (const row of rows) {
          const key = batchDedupKey(row.batchId, row.playerAlias, row.opponentAlias, row.seed);
          if (seenKeys.has(key)) continue;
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
            recordedAt,
          ]);
        }
        if (rowsToAppend.length === 0) return { ok: true, duplicate: true };

        handle.appendRows(rowsToAppend);
        for (const classId of touchedClasses) {
          adapters.cache.remove(leaderboardCacheKey(classId));
        }
        return { ok: true };
      });
    },

    exportGradesCsv(classId: string): string {
      reqClassId(classId);
      const { cls } = requireOwner(classId);

      const teacherEmails = new Set<string>([cls.teacherEmail]);
      for (const m of readMemberships()) {
        if (m.classId === classId && m.role === 'teacher') teacherEmails.add(m.email);
      }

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

      for (const row of submissionsSheet().getDataRows()) {
        if (cellString(row[SUB_COL.classId]) !== classId) continue;
        const rowEmail = normalizeEmail(cellString(row[SUB_COL.email]));
        if (teacherEmails.has(rowEmail)) continue; // 成績單排除老師本人

        const alias = cellString(row[SUB_COL.alias]);
        const levelId = cellString(row[SUB_COL.levelId]);
        const kind = cellString(row[SUB_COL.kind]);
        const receivedAt = cellString(row[SUB_COL.serverReceivedAt]);
        const pasteEvents = cellNumber(row[SUB_COL.pasteEvents]);
        const payloadJson = cellString(row[SUB_COL.payloadJson]);

        const groupKey = `${rowEmail}\0${levelId}`;
        let group = groups.get(groupKey);
        if (!group) {
          group = { email: rowEmail, alias, levelId, maxPasteEvents: pasteEvents, lastSubmittedAt: receivedAt };
          groups.set(groupKey, group);
        } else {
          if (alias) group.alias = alias;
          if (pasteEvents > group.maxPasteEvents) group.maxPasteEvents = pasteEvents;
          if (receivedAt > group.lastSubmittedAt) group.lastSubmittedAt = receivedAt;
        }

        if (kind === 'tests') {
          const report = parseJsonSafe<TestReport>(payloadJson);
          if (isPlainObject(report)) group.latestTests = report;
        } else if (kind === 'exit-ticket') {
          const ticket = parseJsonSafe<ExitTicket>(payloadJson);
          if (isPlainObject(ticket)) group.latestTicket = ticket;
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
          basicPassed: safeCount(g.latestTests?.basicPassed),
          basicTotal: safeCount(g.latestTests?.basicTotal),
          hardPassed: safeCount(g.latestTests?.hardPassed),
          hardTotal: safeCount(g.latestTests?.hardTotal),
          usedSkeleton: g.latestTests?.usedSkeleton === true,
          exitTicketLevel: computeExitTicketLevel(g.latestTicket),
          pasteEvents: g.maxPasteEvents,
          lastSubmittedAt: g.lastSubmittedAt,
          // 沒有測資報告 → 空字串；有報告但缺欄位（舊資料）→ 'v0'
          variantId: g.latestTests === undefined ? '' : csvVariantId(g.latestTests.variantId),
        }));
      return formatGradesCsv(csvRows);
    },
  };

  function isReleased(classId: string, levelId: string): boolean {
    for (const row of releaseSheet().getDataRows()) {
      if (
        cellString(row[RELEASE_COL.classId]).trim() === classId &&
        cellString(row[RELEASE_COL.levelId]).trim() === levelId
      ) {
        return cellBool(row[RELEASE_COL.released]);
      }
    }
    return false;
  }

  return api;
}

/** 以指定呼叫者包成 async StorageApi（型別契約檢查與前端 MockStorage 對照用）。 */
export function createStorageApi(adapters: StorageAdapters, caller: Caller): StorageApi {
  const sync = createSyncStorage(adapters, caller);
  return {
    async whoami() {
      return sync.whoami();
    },
    async joinClass(code) {
      return sync.joinClass(code);
    },
    async submit(s) {
      return sync.submit(s);
    },
    async listGhosts(classId, levelId, limit) {
      return sync.listGhosts(classId, levelId, limit);
    },
    async leaderboard(classId) {
      return sync.leaderboard(classId);
    },
    async getSolution(classId, levelId) {
      return sync.getSolution(classId, levelId);
    },
    async listReleasedSolutions(classId) {
      return sync.listReleasedSolutions(classId);
    },
    async signOut() {
      return sync.signOut();
    },
    async createClass(name) {
      return sync.createClass(name);
    },
    async setClassArchived(classId, archived) {
      return sync.setClassArchived(classId, archived);
    },
    async resetJoinCode(classId) {
      return sync.resetJoinCode(classId);
    },
    async setSolutionReleased(classId, levelId, released) {
      return sync.setSolutionReleased(classId, levelId, released);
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
