/**
 * MockStorage：在記憶體裡完整實作 `StorageApi`（含登入、多班、加入代碼、標準解開放），
 * 本機開發（沒有設定 VITE_GAS_API_URL）與單元測試用。行為盡量照 storage.ts 的「行為規則」，
 * 錯誤一律丟 `RpcError`，和 RpcStorage 一致。
 *
 * 假登入：`signIn('mock:<email>|<顯示名稱>|<student 或 teacher>')`。只接受這種假憑證，
 * 真的 Google ID token 會得到 TOKEN_INVALID。範例帳號一律用 example.test 網域。
 *
 * 標準解不放在這個檔案（避免進入正式打包）：由呼叫端以 `solutions` 選項注入（只有 dev 才會注入）。
 */

import {
  DEFAULT_CLASS_CAPACITY,
  GRADE_CSV_COLUMNS,
  JOIN_CODE_ALPHABET,
  JOIN_CODE_LENGTH,
  JOIN_LOCK_MINUTES,
  JOIN_MAX_FAILURES,
  SESSION_TTL_SECONDS,
  type BatchResultRow,
  type ClassAIEntry,
  type ClassInfo,
  type GhostEntry,
  type JoinClassResult,
  type LeaderboardRow,
  type Role,
  type SignInResult,
  type SolutionResult,
  type StorageApi,
  type Submission,
  type SubmitResponse,
  type WhoAmI,
} from '@pt/contracts';
import { previewExitTicketLevel } from '../exit-ticket/verify';
import { listLevelEntries } from '../level-source';
import { readJson, writeJson, type KeyValueStore } from '../util/kv';
import { demoClassAIs } from './demo-data';
import { RpcError } from './rpc-error';
import type { SignInApi } from './rpc-storage';
import type { SessionStore } from './session-store';

export const MOCK_TOKEN_PREFIX = 'mock:';
export const MOCK_DB_KEY = 'pt.mock.db.v1';

/** 假登入憑證：signIn 的參數 */
export function mockIdToken(email: string, displayName: string, role: Role): string {
  return `${MOCK_TOKEN_PREFIX}${email}|${displayName}|${role}`;
}

export interface MockStorageOptions {
  session: Pick<SessionStore, 'token'>;
  /** levelId → 標準解（只有 dev 注入；沒給就回一段說明文字） */
  solutions?: Record<string, string>;
  /** 老師端 listClassAIs 回傳的資料；沒給時用示範資料 */
  classAIs?: ClassAIEntry[];
  /** 前 N 次 submit 回傳 BUSY（retryAfterMs），用來在本機測試重試佇列 */
  busyFirstN?: number;
  retryAfterMs?: number;
  /** 假資料庫的保存處（開發時放 sessionStorage，重新整理不會掉）；不給就只在記憶體 */
  persist?: KeyValueStore;
  now?: () => number;
  random?: () => number;
}

interface MockMember {
  email: string;
  alias: string;
  role: 'teacher' | 'student';
}

interface MockClass {
  classId: string;
  name: string;
  ownerEmail: string;
  joinCode: string;
  archived: boolean;
  capacity: number;
  members: MockMember[];
  releasedSolutions: string[];
}

interface MockSession {
  email: string;
  displayName: string;
  exp: number;
}

interface MockDb {
  teachers: string[];
  names: Record<string, string>;
  sessions: Record<string, MockSession>;
  classes: MockClass[];
  submissions: Array<{ email: string; sub: Submission }>;
  batchRows: BatchResultRow[];
  joinFailures: Record<string, { count: number; lockedUntil: number }>;
}

const COLORS = ['紅色', '藍色', '綠色', '金色', '銀色', '黑色', '紫色', '橙色'];
const ANIMALS = ['獅鷲', '飛龍', '鳳凰', '白虎', '玄龜', '麒麟', '雲雀', '雷鷹'];

function csvCell(v: string): string {
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

function emptyDb(): MockDb {
  return { teachers: [], names: {}, sessions: {}, classes: [], submissions: [], batchRows: [], joinFailures: {} };
}

export class MockStorage implements StorageApi, SignInApi {
  /** 所有 submit 呼叫（含忙碌被拒絕的），除錯與測試用 */
  attempts = 0;
  private db: MockDb;
  private busyLeft: number;
  private readonly now: () => number;
  private readonly random: () => number;

  constructor(private readonly opts: MockStorageOptions) {
    this.now = opts.now ?? (() => Date.now());
    this.random = opts.random ?? (() => Math.random());
    this.busyLeft = opts.busyFirstN ?? 0;
    const loaded = opts.persist ? readJson<MockDb | null>(opts.persist, MOCK_DB_KEY, null) : null;
    this.db = loaded && typeof loaded === 'object' && Array.isArray(loaded.classes) ? { ...emptyDb(), ...loaded } : emptyDb();
  }

  private save(): void {
    if (this.opts.persist) writeJson(this.opts.persist, MOCK_DB_KEY, this.db);
  }

  // ─────────────── 測試／開發輔助 ───────────────

  get submissions(): Submission[] {
    return this.db.submissions.map((s) => s.sub);
  }

  get batchRows(): BatchResultRow[] {
    return this.db.batchRows;
  }

  /** 讓所有 Session 立刻過期：下一次呼叫回 AUTH_EXPIRED（測試重新登入流程用） */
  expireSessions(): void {
    for (const s of Object.values(this.db.sessions)) s.exp = Math.floor(this.now() / 1000) - 1;
    this.save();
  }

  // ─────────────── 內部 ───────────────

  private nowSec(): number {
    return Math.floor(this.now() / 1000);
  }

  private pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.random() * list.length)] as T;
  }

  private id(prefix: string): string {
    return `${prefix}${Math.floor(this.random() * 36 ** 8)
      .toString(36)
      .padStart(8, '0')}`;
  }

  /** 驗證 Session，回傳呼叫者 */
  private caller(): { email: string; displayName: string; role: Role } {
    const token = this.opts.session.token();
    if (!token) throw new RpcError('AUTH_REQUIRED', '尚未登入');
    const s = this.db.sessions[token];
    if (!s) throw new RpcError('AUTH_REQUIRED', 'Session 無效');
    if (s.exp <= this.nowSec()) throw new RpcError('AUTH_EXPIRED', 'Session 已過期');
    return { email: s.email, displayName: s.displayName, role: this.db.teachers.includes(s.email) ? 'teacher' : 'student' };
  }

  private requireTeacher(): { email: string; displayName: string } {
    const me = this.caller();
    if (me.role !== 'teacher') throw new RpcError('FORBIDDEN', '只有老師可以使用這個功能');
    return me;
  }

  private findClass(classId: string): MockClass {
    const c = this.db.classes.find((x) => x.classId === classId);
    if (!c) throw new RpcError('NOT_FOUND', '找不到班級');
    return c;
  }

  /** 呼叫者必須是該班成員（含開班老師）；不是 → FORBIDDEN（不洩漏班級是否存在） */
  private memberClass(classId: string, email: string): { cls: MockClass; member: MockMember } {
    const cls = this.db.classes.find((x) => x.classId === classId);
    const member = cls?.members.find((m) => m.email === email);
    if (!cls || !member) throw new RpcError('FORBIDDEN', '你不是這個班級的成員');
    return { cls, member };
  }

  private ownedClass(classId: string): { cls: MockClass; email: string } {
    const me = this.requireTeacher();
    const cls = this.db.classes.find((x) => x.classId === classId);
    if (!cls || cls.ownerEmail !== me.email) throw new RpcError('FORBIDDEN', '這不是你開的班');
    return { cls, email: me.email };
  }

  private newAlias(cls: MockClass): string {
    for (let i = 0; i < 500; i += 1) {
      const alias = `${this.pick(COLORS)}${this.pick(ANIMALS)} #${String(1 + Math.floor(this.random() * 99)).padStart(2, '0')}`;
      if (!cls.members.some((m) => m.alias === alias)) return alias;
    }
    return `學員 #${cls.members.length + 1}`;
  }

  private newJoinCode(): string {
    for (;;) {
      let code = '';
      for (let i = 0; i < JOIN_CODE_LENGTH; i += 1) code += JOIN_CODE_ALPHABET[Math.floor(this.random() * JOIN_CODE_ALPHABET.length)];
      if (!this.db.classes.some((c) => c.joinCode === code)) return code;
    }
  }

  private info(cls: MockClass, email: string): ClassInfo {
    const member = cls.members.find((m) => m.email === email);
    const owner = cls.ownerEmail === email;
    const out: ClassInfo = {
      classId: cls.classId,
      name: cls.name,
      myRole: owner ? 'teacher' : 'student',
      alias: member?.alias ?? '',
      archived: cls.archived,
    };
    if (owner) {
      out.joinCode = cls.joinCode;
      out.memberCount = cls.members.filter((m) => m.role === 'student').length;
      out.capacity = cls.capacity;
    }
    return out;
  }

  private levelKnown(levelId: string): boolean {
    return listLevelEntries({ all: true }).some((e) => e.id === levelId);
  }

  // ─────────────── 登入 ───────────────

  async signIn(idToken: string): Promise<SignInResult> {
    if (!idToken.startsWith(MOCK_TOKEN_PREFIX)) throw new RpcError('TOKEN_INVALID', '本機模式只接受假登入憑證');
    const [rawEmail = '', rawName = '', rawRole = 'student'] = idToken.slice(MOCK_TOKEN_PREFIX.length).split('|');
    const email = rawEmail.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+$/.test(email)) throw new RpcError('TOKEN_INVALID', '假帳號的 email 格式不對');
    const displayName = rawName.trim() || email.split('@')[0] || email;
    if (rawRole === 'teacher' && !this.db.teachers.includes(email)) this.db.teachers.push(email);
    this.db.names[email] = displayName;
    const sessionToken = `mock-session-${this.id('')}`;
    const exp = this.nowSec() + SESSION_TTL_SECONDS;
    this.db.sessions[sessionToken] = { email, displayName, exp };
    this.save();
    return { sessionToken, expiresAt: exp, me: this.whoamiFor(email, displayName) };
  }

  private whoamiFor(email: string, displayName: string): WhoAmI {
    const classes = this.db.classes.filter((c) => c.members.some((m) => m.email === email)).map((c) => this.info(c, email));
    return { email, displayName, role: this.db.teachers.includes(email) ? 'teacher' : 'student', classes };
  }

  async whoami(): Promise<WhoAmI> {
    const me = this.caller();
    return this.whoamiFor(me.email, me.displayName);
  }

  async signOut(): Promise<{ ok: true }> {
    const token = this.opts.session.token();
    if (token && this.db.sessions[token]) {
      delete this.db.sessions[token];
      this.save();
    }
    return { ok: true };
  }

  // ─────────────── 所有登入者 ───────────────

  async joinClass(code: string): Promise<JoinClassResult> {
    const me = this.caller();
    const t = this.now();
    const fail = this.db.joinFailures[me.email];
    if (fail && fail.lockedUntil > t) throw new RpcError('RATE_LIMITED', '嘗試次數太多', fail.lockedUntil - t);
    const normalized = String(code).trim().toUpperCase();
    const cls = this.db.classes.find((c) => c.joinCode === normalized);
    if (!cls) {
      const f = fail && fail.lockedUntil <= t && fail.count < JOIN_MAX_FAILURES ? fail : { count: 0, lockedUntil: 0 };
      f.count += 1;
      if (f.count >= JOIN_MAX_FAILURES) {
        f.lockedUntil = t + JOIN_LOCK_MINUTES * 60_000;
        f.count = 0;
      }
      this.db.joinFailures[me.email] = f;
      this.save();
      return { ok: false, reason: 'NOT_FOUND' };
    }
    if (cls.members.some((m) => m.email === me.email)) return { ok: false, reason: 'ALREADY_MEMBER' };
    if (cls.archived) return { ok: false, reason: 'ARCHIVED' };
    if (cls.members.filter((m) => m.role === 'student').length >= cls.capacity) return { ok: false, reason: 'FULL' };
    delete this.db.joinFailures[me.email];
    cls.members.push({ email: me.email, alias: this.newAlias(cls), role: 'student' });
    this.save();
    return { ok: true, class: this.info(cls, me.email) };
  }

  async submit(s: Submission): Promise<SubmitResponse> {
    this.attempts += 1;
    if (this.busyLeft > 0) {
      this.busyLeft -= 1;
      throw new RpcError('BUSY', '伺服器忙碌', this.opts.retryAfterMs ?? 400);
    }
    const me = this.caller();
    const { cls, member } = this.memberClass(s.classId, me.email);
    if (member.role !== 'student') throw new RpcError('FORBIDDEN', '開班老師不能提交作業');
    if (cls.archived) throw new RpcError('FORBIDDEN', '這個班級已結束，不能再提交');
    if (typeof s.code !== 'string' || s.code.length > 20_000) throw new RpcError('INVALID', '程式碼太長');
    if (this.db.submissions.some((x) => x.sub.submissionId === s.submissionId)) return { ok: true, duplicate: true };
    this.db.submissions.push({ email: me.email, sub: structuredClone(s) });
    this.save();
    return { ok: true };
  }

  async listGhosts(classId: string, levelId: string, limit = 10): Promise<GhostEntry[]> {
    const me = this.caller();
    const { cls } = this.memberClass(classId, me.email);
    const latest = new Map<string, GhostEntry>();
    for (const { email, sub } of this.db.submissions) {
      // 與 GAS 一致：幽靈名單是「提交 AI（kind: 'ai'）」的最新一份，含自己的（前端用 alias 排除）
      if (sub.classId !== classId || sub.levelId !== levelId || sub.kind !== 'ai') continue;
      const alias = cls.members.find((m) => m.email === email)?.alias;
      if (!alias) continue;
      latest.delete(email);
      latest.set(email, { alias, levelId, codeHash: sub.codeHash, code: sub.code, submittedAt: sub.clientCreatedAt });
    }
    return [...latest.values()].reverse().slice(0, Math.max(0, limit));
  }

  async leaderboard(classId: string): Promise<LeaderboardRow[]> {
    const me = this.caller();
    this.memberClass(classId, me.email);
    const stats = new Map<string, LeaderboardRow>();
    for (const r of this.db.batchRows) {
      if (r.classId !== classId) continue;
      let e = stats.get(r.playerAlias);
      if (!e) {
        e = { alias: r.playerAlias, wins: 0, losses: 0, draws: 0, titles: [] };
        stats.set(r.playerAlias, e);
      }
      if (r.outcome === 'win') e.wins += 1;
      else if (r.outcome === 'draw') e.draws += 1;
      else e.losses += 1; // lose／error／timeout 都算負
    }
    const rows = [...stats.values()].sort(
      (a, b) => b.wins - a.wins || b.draws - a.draws || a.losses - b.losses || a.alias.localeCompare(b.alias),
    );
    const first = rows[0];
    if (first && first.wins > 0) first.titles.push('本班擂主');
    return rows;
  }

  async getSolution(classId: string, levelId: string): Promise<SolutionResult> {
    const me = this.caller();
    const { cls } = this.memberClass(classId, me.email);
    if (!this.levelKnown(levelId)) throw new RpcError('NOT_FOUND', '找不到關卡');
    const isOwnerTeacher = cls.ownerEmail === me.email && me.role === 'teacher';
    if (!isOwnerTeacher && !cls.releasedSolutions.includes(levelId)) return { released: false };
    return { released: true, code: this.opts.solutions?.[levelId] ?? '// （本機模式沒有內建標準解）' };
  }

  async listReleasedSolutions(classId: string): Promise<string[]> {
    const me = this.caller();
    return [...this.memberClass(classId, me.email).cls.releasedSolutions];
  }

  // ─────────────── 老師 ───────────────

  async createClass(name: string): Promise<ClassInfo> {
    const me = this.requireTeacher();
    const trimmed = String(name).trim();
    if (trimmed === '' || trimmed.length > 40) throw new RpcError('INVALID', '班級名稱需要 1–40 個字');
    const cls: MockClass = {
      classId: this.id('cls-'),
      name: trimmed,
      ownerEmail: me.email,
      joinCode: this.newJoinCode(),
      archived: false,
      capacity: DEFAULT_CLASS_CAPACITY,
      members: [],
      releasedSolutions: [],
    };
    cls.members.push({ email: me.email, alias: this.newAlias(cls), role: 'teacher' });
    this.db.classes.push(cls);
    this.save();
    return this.info(cls, me.email);
  }

  async setClassArchived(classId: string, archived: boolean): Promise<ClassInfo> {
    const { cls, email } = this.ownedClass(classId);
    cls.archived = Boolean(archived);
    this.save();
    return this.info(cls, email);
  }

  async resetJoinCode(classId: string): Promise<ClassInfo> {
    const { cls, email } = this.ownedClass(classId);
    cls.joinCode = this.newJoinCode();
    this.save();
    return this.info(cls, email);
  }

  async setSolutionReleased(classId: string, levelId: string, released: boolean): Promise<{ ok: true }> {
    const { cls } = this.ownedClass(classId);
    if (!this.levelKnown(levelId)) throw new RpcError('INVALID', '不認得這個關卡');
    const has = cls.releasedSolutions.includes(levelId);
    if (released && !has) cls.releasedSolutions.push(levelId);
    if (!released && has) cls.releasedSolutions = cls.releasedSolutions.filter((x) => x !== levelId);
    this.save();
    return { ok: true };
  }

  async listClassAIs(classId: string, _levelId: string): Promise<ClassAIEntry[]> {
    this.ownedClass(classId);
    return structuredClone(this.opts.classAIs ?? demoClassAIs());
  }

  async submitBatchResults(rows: BatchResultRow[]): Promise<SubmitResponse> {
    const me = this.requireTeacher();
    const demoAliases = new Set((this.opts.classAIs ?? demoClassAIs()).map((a) => a.alias));
    for (const r of rows) {
      const cls = this.db.classes.find((c) => c.classId === r.classId);
      if (!cls || cls.ownerEmail !== me.email) throw new RpcError('FORBIDDEN', '這不是你開的班');
      const known = (alias: string): boolean => demoAliases.has(alias) || cls.members.some((m) => m.alias === alias);
      if (!known(r.playerAlias) || !known(r.opponentAlias)) throw new RpcError('INVALID', '對戰列裡有不屬於這個班的匿名代號');
    }
    let added = 0;
    const key = (r: BatchResultRow): string => [r.batchId, r.playerAlias, r.opponentAlias, r.seed].join('\u0000');
    const seen = new Set(this.db.batchRows.map(key));
    for (const r of rows) {
      if (seen.has(key(r))) continue;
      seen.add(key(r));
      this.db.batchRows.push(structuredClone(r));
      added += 1;
    }
    this.save();
    return rows.length > 0 && added === 0 ? { ok: true, duplicate: true } : { ok: true };
  }

  async exportGradesCsv(classId: string): Promise<string> {
    const { cls } = this.ownedClass(classId);
    const lines: string[] = [GRADE_CSV_COLUMNS.join(',')];
    for (const m of cls.members.filter((x) => x.role === 'student')) {
      const mine = this.db.submissions.filter((s) => s.email === m.email && s.sub.classId === classId).map((s) => s.sub);
      const levelIds = [...new Set(mine.map((s) => s.levelId))].sort();
      for (const levelId of levelIds) {
        const subs = mine.filter((s) => s.levelId === levelId);
        const last = <K extends Submission['kind']>(kind: K) =>
          [...subs].reverse().find((s): s is Extract<Submission, { kind: K }> => s.kind === kind);
        // 最佳測資成績（basic 通過數最多者）
        const tests = subs.filter((s): s is Extract<Submission, { kind: 'tests' }> => s.kind === 'tests');
        const best = tests.reduce<(typeof tests)[number] | undefined>(
          (acc, s) => (!acc || s.report.basicPassed + s.report.hardPassed > acc.report.basicPassed + acc.report.hardPassed ? s : acc),
          undefined,
        );
        const ticket = last('exit-ticket');
        const cells: Record<(typeof GRADE_CSV_COLUMNS)[number], string> = {
          email: m.email,
          alias: m.alias,
          classId,
          levelId,
          basicPassed: String(best?.report.basicPassed ?? 0),
          basicTotal: String(best?.report.basicTotal ?? 0),
          hardPassed: String(best?.report.hardPassed ?? 0),
          hardTotal: String(best?.report.hardTotal ?? 0),
          usedSkeleton: String(tests.some((s) => s.report.usedSkeleton)),
          exitTicketLevel: String(ticket ? previewExitTicketLevel(ticket.ticket) : 0),
          pasteEvents: String(Math.max(0, ...subs.map((s) => s.pasteEvents))),
          lastSubmittedAt: subs.map((s) => s.clientCreatedAt).sort().at(-1) ?? '',
          // 沒有測資報告 → ''；有報告但缺欄位（舊資料）→ 'v0'
          variantId: best ? (best.report.variantId || 'v0') : '',
        };
        lines.push(GRADE_CSV_COLUMNS.map((c) => csvCell(cells[c])).join(','));
      }
    }
    return `${lines.join('\n')}\n`;
  }
}
