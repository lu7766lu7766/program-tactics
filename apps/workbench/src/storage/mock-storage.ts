/**
 * MockStorage：在記憶體裡實作 `StorageApi`，本機開發與單元測試用。
 * 真正的儲存層是 WP3（GAS）；工作台只依賴 contracts 的 StorageApi。
 */

import type {
  BatchResultRow,
  ClassAIEntry,
  GhostEntry,
  LeaderboardRow,
  Role,
  StorageApi,
  SubmitResponse,
  Submission,
} from '@pt/contracts';
import { GRADE_CSV_COLUMNS } from '@pt/contracts';
import { level } from '../level-source';
import { demoClassAIs } from './demo-data';

export interface MockStorageOptions {
  /** 老師端 listClassAIs 回傳的資料；老師身分且沒給時用示範資料 */
  classAIs?: ClassAIEntry[];
  alias?: string;
  classId?: string;
  role?: Role;
  /** 前 N 次 submit 回傳「伺服器忙碌」（retryAfterMs），用來在本機測試重試佇列 */
  busyFirstN?: number;
  retryAfterMs?: number;
}

export class MockStorage implements StorageApi {
  readonly submissions: Submission[] = [];
  /** 所有 submit 呼叫（含忙碌被拒絕的），除錯用 */
  attempts = 0;
  private seen = new Set<string>();
  private busyLeft: number;

  constructor(private readonly opts: MockStorageOptions = {}) {
    this.busyLeft = opts.busyFirstN ?? 0;
  }

  async whoami(): Promise<{ alias: string; classId: string; role: Role }> {
    return {
      alias: this.opts.alias ?? '藍色獅鷲 #07',
      classId: this.opts.classId ?? 'DEV-101',
      role: this.opts.role ?? 'student',
    };
  }

  async submit(s: Submission): Promise<SubmitResponse> {
    this.attempts += 1;
    if (this.busyLeft > 0) {
      this.busyLeft -= 1;
      return { ok: false, retryAfterMs: this.opts.retryAfterMs ?? 400, error: '伺服器忙碌' };
    }
    if (this.seen.has(s.submissionId)) return { ok: true, duplicate: true };
    this.seen.add(s.submissionId);
    this.submissions.push(structuredClone(s));
    return { ok: true };
  }

  async listGhosts(_levelId: string, _limit?: number): Promise<GhostEntry[]> {
    return [];
  }

  /** 老師批次結算寫入的列（去重鍵：batchId, playerAlias, opponentAlias, seed） */
  readonly batchRows: BatchResultRow[] = [];
  private batchKeys = new Set<string>();

  async leaderboard(classId: string): Promise<LeaderboardRow[]> {
    // 與正式儲存層相同：學生只能看自己班
    if ((this.opts.role ?? 'student') !== 'teacher' && classId !== (this.opts.classId ?? 'DEV-101')) {
      throw new Error('只能查看自己班級的排行榜');
    }
    const stats = new Map<string, LeaderboardRow>();
    for (const r of this.batchRows) {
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
    // 稱號（不計分）：開發期只示範第一名
    const first = rows[0];
    if (first && first.wins > 0) first.titles.push('本班擂主');
    return rows;
  }

  private requireTeacher(): void {
    if ((this.opts.role ?? 'student') !== 'teacher') throw new Error('只有老師可以使用這個功能');
  }

  async listClassAIs(_classId: string, _levelId: string): Promise<ClassAIEntry[]> {
    this.requireTeacher();
    return structuredClone(this.opts.classAIs ?? demoClassAIs());
  }

  async submitBatchResults(rows: BatchResultRow[]): Promise<SubmitResponse> {
    this.requireTeacher();
    let added = 0;
    for (const r of rows) {
      const key = [r.batchId, r.playerAlias, r.opponentAlias, r.seed].join('\u0000');
      if (this.batchKeys.has(key)) continue;
      this.batchKeys.add(key);
      this.batchRows.push(structuredClone(r));
      added += 1;
    }
    return rows.length > 0 && added === 0 ? { ok: true, duplicate: true } : { ok: true };
  }

  async exportGradesCsv(classId: string): Promise<string> {
    this.requireTeacher();
    // 開發期假資料：每份 AI 當作一位學生一列（欄位順序 = GRADE_CSV_COLUMNS）。
    // 不含任何真實帳號；正式的彙總規則在 WP3 儲存層。
    const ais = this.opts.classAIs ?? demoClassAIs();
    const rows = ais.map((ai, i) => {
      const cells: Record<(typeof GRADE_CSV_COLUMNS)[number], string> = {
        email: `dev-student-${String(i + 1).padStart(2, '0')}`,
        alias: ai.alias,
        classId,
        levelId: level.id,
        basicPassed: '3',
        basicTotal: '3',
        hardPassed: '1',
        hardTotal: '1',
        usedSkeleton: 'false',
        exitTicketLevel: '0',
        pasteEvents: '0',
        lastSubmittedAt: ai.submittedAt,
      };
      return GRADE_CSV_COLUMNS.map((c) => cells[c]).join(',');
    });
    return [GRADE_CSV_COLUMNS.join(','), ...rows].join('\n') + '\n';
  }
}
