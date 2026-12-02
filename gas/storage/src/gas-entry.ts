import type { BatchResultRow, Submission } from '@pt/contracts';
import { createGasAdapters, createGasHtmlAdapter } from './gas-adapter';
import { createSyncStorage, type SyncStorageApi } from './storage-service';
import { handleDoGet } from './webapp';

function getStorage(): SyncStorageApi {
  return createSyncStorage(createGasAdapters());
}

export function doGet(e?: GoogleAppsScript.Events.DoGet) {
  const gasAdapters = createGasAdapters();
  return handleDoGet(
    {
      html: gasAdapters.html ?? createGasHtmlAdapter(),
      spreadsheet: gasAdapters.spreadsheet,
      session: gasAdapters.session,
    },
    e,
  );
}

export function whoami() {
  return getStorage().whoami();
}

export function submit(s: Submission) {
  return getStorage().submit(s);
}

export function listGhosts(levelId: string, limit?: number) {
  return getStorage().listGhosts(levelId, limit);
}

export function leaderboard(classId: string) {
  return getStorage().leaderboard(classId);
}

export function listClassAIs(classId: string, levelId: string) {
  return getStorage().listClassAIs(classId, levelId);
}

export function submitBatchResults(rows: BatchResultRow[]) {
  return getStorage().submitBatchResults(rows);
}

export function exportGradesCsv(classId: string) {
  return getStorage().exportGradesCsv(classId);
}
