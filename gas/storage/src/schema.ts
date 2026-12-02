export const MAX_CODE_LENGTH = 20_000;
export const LOCK_TIMEOUT_MS = 5_000;
export const DEFAULT_RETRY_AFTER_MS = 1_500;
export const DEFAULT_CLASS_ID = 'default';
export const SUBMISSION_DEDUP_CACHE_TTL_SEC = 21_600; // GAS ScriptCache max: 6 hours
export const READ_CACHE_TTL_SEC = 300;
export const MAX_CACHE_VALUE_BYTES = 95_000; // GAS CacheService max: 100 KB

export const SHEET_NAMES = {
  submissions: 'submissions',
  aliases: 'aliases',
  batchResults: 'batch_results',
  teachers: 'teachers',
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

export const ALIASES_HEADERS = ['email', 'classId', 'alias', 'createdAt'] as const;

export const ALIAS_COL = {
  email: 0,
  classId: 1,
  alias: 2,
  createdAt: 3,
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

export const TEACHERS_HEADERS = ['email', 'classId', 'name'] as const;

export const TEACHER_COL = {
  email: 0,
  classId: 1,
  name: 2,
} as const;
