/** 組出 Submission：加上冪等鍵、codeHash、版本、貼上次數等共同欄位。 */

import type { BattleSummary, Difficulty, ExitTicket, Submission, TestReport, Trace } from '@pt/contracts';
import { sha256Hex } from '../util/sha256';
import { uuidv4 } from '../util/uuid';

/** storage.ts：程式碼上限 20,000 字元 */
export const MAX_CODE_LENGTH = 20_000;
export const CLIENT_VERSION = 'workbench-0.1.0';

export interface BaseInfo {
  classId: string;
  levelId: string;
  difficulty: Difficulty;
  code: string;
  pasteEvents: number;
  now?: () => Date;
  newId?: () => string;
}

function base(info: BaseInfo) {
  return {
    submissionId: (info.newId ?? uuidv4)(),
    classId: info.classId,
    levelId: info.levelId,
    difficulty: info.difficulty,
    code: info.code,
    codeHash: sha256Hex(info.code),
    clientCreatedAt: (info.now ?? (() => new Date()))().toISOString(),
    clientVersion: CLIENT_VERSION,
    pasteEvents: info.pasteEvents,
  };
}

/** 程式太長時回傳給學生看的中文訊息；沒問題回 null */
export function codeTooLongMessage(code: string): string | null {
  return code.length > MAX_CODE_LENGTH
    ? `程式碼太長了（${code.length} 字，上限 ${MAX_CODE_LENGTH} 字），請刪減後再送出。`
    : null;
}

export function buildTestsSubmission(info: BaseInfo, report: TestReport): Submission {
  return { ...base(info), kind: 'tests', report };
}

export function summarizeBattle(trace: Trace): BattleSummary {
  return {
    seed: trace.seed,
    actionPointsPerTurn: trace.actionPointsPerTurn,
    outcome: trace.result.outcome,
    turns: trace.result.turns,
  };
}

export function buildBattleSubmission(info: BaseInfo, trace: Trace): Submission {
  return { ...base({ ...info, difficulty: trace.difficulty, code: trace.code }), kind: 'battle', summary: summarizeBattle(trace) };
}

export function buildExitTicketSubmission(info: BaseInfo, ticket: ExitTicket): Submission {
  return { ...base(info), kind: 'exit-ticket', ticket };
}
