export type CellValue = string | number | boolean;

export interface SheetHandle {
  /** Returns all rows after the header row. */
  getDataRows(): CellValue[][];
  /** Returns one column (0-based index) of all rows after the header row; avoids reading large columns. */
  getColumnValues(colIndex: number): CellValue[];
  appendRow(row: CellValue[]): void;
  appendRows(rows: CellValue[][]): void;
}

export interface SpreadsheetAdapter {
  ensureSheet(name: string, headers: readonly string[]): SheetHandle;
}

export interface LockAdapter {
  tryLock(timeoutMs: number): boolean;
  releaseLock(): void;
}

export interface CacheAdapter {
  get(key: string): string | null;
  put(key: string, value: string, expirationInSeconds?: number): void;
  remove(key: string): void;
}

export interface SessionAdapter {
  getActiveUserEmail(): string;
}

export interface UtilitiesAdapter {
  nowIso(): string;
  randomInt(maxExclusive: number): number;
  sha256Hex(input: string): string;
}

export interface StorageAdapters {
  spreadsheet: SpreadsheetAdapter;
  lock: LockAdapter;
  cache: CacheAdapter;
  session: SessionAdapter;
  utilities: UtilitiesAdapter;
  defaultClassId?: string;
  retryAfterMs?: number;
}
