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

export interface MockStorageOptions {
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

  async leaderboard(_classId: string): Promise<LeaderboardRow[]> {
    return [];
  }

  private requireTeacher(): void {
    if ((this.opts.role ?? 'student') !== 'teacher') throw new Error('只有老師可以使用這個功能');
  }

  async listClassAIs(_classId: string, _levelId: string): Promise<ClassAIEntry[]> {
    this.requireTeacher();
    return [];
  }

  async submitBatchResults(_rows: BatchResultRow[]): Promise<SubmitResponse> {
    this.requireTeacher();
    return { ok: true };
  }

  async exportGradesCsv(_classId: string): Promise<string> {
    this.requireTeacher();
    return `${GRADE_CSV_COLUMNS.join(',')}\n`;
  }
}
