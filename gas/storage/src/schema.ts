export const MAX_CODE_LENGTH = 20_000;
export const LOCK_TIMEOUT_MS = 5_000;
export const DEFAULT_RETRY_AFTER_MS = 1_500;
export const SUBMISSION_DEDUP_CACHE_TTL_SEC = 21_600; // GAS ScriptCache max: 6 hours
export const READ_CACHE_TTL_SEC = 300;
export const MAX_CACHE_VALUE_BYTES = 95_000; // GAS CacheService max: 100 KB
export const CACHE_MAX_TTL_SEC = 21_600;

export const MAX_RPC_BODY_CHARS = 5_000_000;
export const MAX_BATCH_ROWS = 10_000;
export const MAX_CLASS_NAME_LENGTH = 50;
export const MAX_DISPLAY_NAME_LENGTH = 60;
export const MAX_GHOST_LIMIT = 500;
export const MAX_ID_TOKEN_LENGTH = 4_096;
export const SESSION_SECRET_MIN_LENGTH = 32;

export const TOKENINFO_URL = 'https://oauth2.googleapis.com/tokeninfo?id_token=';
export const GOOGLE_ISSUERS: readonly string[] = ['accounts.google.com', 'https://accounts.google.com'];

export const PROPERTY_KEYS = {
  googleClientId: 'GOOGLE_CLIENT_ID',
  sessionSecret: 'SESSION_SECRET',
  spreadsheetId: 'SPREADSHEET_ID',
} as const;

export const SHEET_NAMES = {
  submissions: 'submissions',
  batchResults: 'batch_results',
  teachers: 'teachers',
  classes: 'classes',
  memberships: 'memberships',
  solutionRelease: 'solution_release',
} as const;

export const SUBMISSIONS_HEADERS = [
  'submissionId',
  'serverReceivedAt',
  'email',
  'alias',
  'classId',
  'levelId',
  'difficulty',
  'kind',
  'codeHash',
  'code',
  'pasteEvents',
  'clientCreatedAt',
  'clientVersion',
  'payloadJson',
] as const;

export const SUB_COL = {
  submissionId: 0,
  serverReceivedAt: 1,
  email: 2,
  alias: 3,
  classId: 4,
  levelId: 5,
  difficulty: 6,
  kind: 7,
  codeHash: 8,
  code: 9,
  pasteEvents: 10,
  clientCreatedAt: 11,
  clientVersion: 12,
  payloadJson: 13,
} as const;

export const BATCH_RESULTS_HEADERS = [
  'batchId',
  'classId',
  'levelId',
  'playerAlias',
  'opponentAlias',
  'playerCodeHash',
  'opponentCodeHash',
  'seed',
  'outcome',
  'turns',
  'recordedAt',
] as const;

export const BATCH_COL = {
  batchId: 0,
  classId: 1,
  levelId: 2,
  playerAlias: 3,
  opponentAlias: 4,
  playerCodeHash: 5,
  opponentCodeHash: 6,
  seed: 7,
  outcome: 8,
  turns: 9,
  recordedAt: 10,
} as const;

/** teachers 分頁只讀 A 欄 email；第 1 列是標題。其餘欄位自由備註。 */
export const TEACHERS_HEADERS = ['email', 'note'] as const;
export const TEACHER_EMAIL_COL = 0;

export const CLASSES_HEADERS = [
  'classId',
  'name',
  'teacherEmail',
  'joinCode',
  'capacity',
  'archived',
  'createdAt',
] as const;

export const CLASS_COL = {
  classId: 0,
  name: 1,
  teacherEmail: 2,
  joinCode: 3,
  capacity: 4,
  archived: 5,
  createdAt: 6,
} as const;

export const MEMBERSHIPS_HEADERS = [
  'classId',
  'email',
  'displayName',
  'alias',
  'role',
  'joinedAt',
] as const;

export const MEMBER_COL = {
  classId: 0,
  email: 1,
  displayName: 2,
  alias: 3,
  role: 4,
  joinedAt: 5,
} as const;

export const SOLUTION_RELEASE_HEADERS = ['classId', 'levelId', 'released', 'updatedAt'] as const;

export const RELEASE_COL = {
  classId: 0,
  levelId: 1,
  released: 2,
  updatedAt: 3,
} as const;
