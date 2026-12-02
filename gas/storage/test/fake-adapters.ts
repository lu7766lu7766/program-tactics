import type {
  CacheAdapter,
  CellValue,
  HtmlOutputHandle,
  HtmlServiceAdapter,
  LockAdapter,
  SessionAdapter,
  SheetHandle,
  SpreadsheetAdapter,
  StorageAdapters,
  UtilitiesAdapter,
} from '../src';

export interface FakeHtmlOutputRecord {
  kind: 'file' | 'html';
  source: string;
  title?: string;
  metaTags: Array<{ name: string; content: string }>;
}

export interface FakeHtmlService extends HtmlServiceAdapter {
  outputs: FakeHtmlOutputRecord[];
}

export function createFakeHtmlService(): FakeHtmlService {
  const outputs: FakeHtmlOutputRecord[] = [];

  const makeHandle = (record: FakeHtmlOutputRecord): HtmlOutputHandle => {
    const handle: HtmlOutputHandle = {
      setTitle(title: string): HtmlOutputHandle {
        record.title = title;
        return handle;
      },
      addMetaTag(name: string, content: string): HtmlOutputHandle {
        record.metaTags.push({ name, content });
        return handle;
      },
    };
    return handle;
  };

  return {
    outputs,
    createHtmlOutputFromFile(filename: string): HtmlOutputHandle {
      const record: FakeHtmlOutputRecord = { kind: 'file', source: filename, metaTags: [] };
      outputs.push(record);
      return makeHandle(record);
    },
    createHtmlOutput(html: string): HtmlOutputHandle {
      const record: FakeHtmlOutputRecord = { kind: 'html', source: html, metaTags: [] };
      outputs.push(record);
      return makeHandle(record);
    },
  };
}

export interface FakeSheetData {
  headers: string[];
  rows: CellValue[][];
}

export interface FakeAdaptersContext {
  adapters: StorageAdapters;
  sheets: Map<string, FakeSheetData>;
  cacheStore: Map<string, string>;
  setActiveEmail(email: string): void;
  setLockBusy(busy: boolean): void;
  /** Simulate contention where every N-th lock attempt succeeds while busy budget > 0. */
  setLockContentionModulo(modulo: number): void;
  advanceTimeMs(ms: number): void;
  getSheetReadCount(name: string): number;
  resetSheetReadCounts(): void;
}

export function createFakeAdapters(initialEmail = 'student01@example.edu'): FakeAdaptersContext {
  const sheets = new Map<string, FakeSheetData>();
  const sheetReadCounts = new Map<string, number>();
  const cacheStore = new Map<string, string>();

  let currentEmail = initialEmail;
  let forceBusy = false;
  let lockHeld = false;
  let contentionModulo = 0;
  let lockAttemptCount = 0;
  let timeMs = Date.UTC(2026, 11, 3, 0, 0, 0);
  let rngSeed = 0x12345678;

  const nextRandom = (): number => {
    // Deterministic PRNG (mulberry32) for reproducible tests.
    rngSeed |= 0;
    rngSeed = (rngSeed + 0x6d2b79f5) | 0;
    let t = Math.imul(rngSeed ^ (rngSeed >>> 15), 1 | rngSeed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const spreadsheet: SpreadsheetAdapter = {
    ensureSheet(name: string, headers: readonly string[]): SheetHandle {
      let data = sheets.get(name);
      if (!data) {
        data = { headers: [...headers], rows: [] };
        sheets.set(name, data);
      }
      const sheetData = data;
      return {
        getDataRows(): CellValue[][] {
          sheetReadCounts.set(name, (sheetReadCounts.get(name) ?? 0) + 1);
          return sheetData.rows.map((row) => [...row]);
        },
        getColumnValues(colIndex: number): CellValue[] {
          return sheetData.rows.map((row) => row[colIndex] ?? '');
        },
        appendRow(row: CellValue[]): void {
          sheetData.rows.push([...row]);
        },
        appendRows(rows: CellValue[][]): void {
          for (const row of rows) {
            sheetData.rows.push([...row]);
          }
        },
      };
    },
  };

  const lock: LockAdapter = {
    tryLock(_timeoutMs: number): boolean {
      lockAttemptCount += 1;
      if (forceBusy || lockHeld) {
        return false;
      }
      if (contentionModulo > 1 && lockAttemptCount % contentionModulo !== 0) {
        return false;
      }
      lockHeld = true;
      return true;
    },
    releaseLock(): void {
      lockHeld = false;
    },
  };

  const cache: CacheAdapter = {
    get(key: string): string | null {
      return cacheStore.get(key) ?? null;
    },
    put(key: string, value: string): void {
      cacheStore.set(key, value);
    },
    remove(key: string): void {
      cacheStore.delete(key);
    },
  };

  const session: SessionAdapter = {
    getActiveUserEmail(): string {
      return currentEmail;
    },
  };

  const utilities: UtilitiesAdapter = {
    nowIso(): string {
      timeMs += 1;
      return new Date(timeMs).toISOString();
    },
    randomInt(maxExclusive: number): number {
      return Math.floor(nextRandom() * maxExclusive);
    },
    sha256Hex(input: string): string {
      // Simple deterministic hex digest for fake adapter tests.
      let h1 = 0xdeadbeef;
      let h2 = 0x41c6ce57;
      for (let i = 0; i < input.length; i++) {
        const ch = input.charCodeAt(i);
        h1 = Math.imul(h1 ^ ch, 2654435761);
        h2 = Math.imul(h2 ^ ch, 1597334677);
      }
      return (
        ((h1 >>> 0).toString(16).padStart(8, '0') +
          (h2 >>> 0).toString(16).padStart(8, '0')).repeat(4)
      );
    },
  };

  return {
    adapters: {
      spreadsheet,
      lock,
      cache,
      session,
      utilities,
      defaultClassId: 'class-101',
      retryAfterMs: 1_500,
    },
    sheets,
    cacheStore,
    setActiveEmail(email: string) {
      currentEmail = email;
    },
    setLockBusy(busy: boolean) {
      forceBusy = busy;
    },
    setLockContentionModulo(modulo: number) {
      contentionModulo = modulo;
      lockAttemptCount = 0;
    },
    advanceTimeMs(ms: number) {
      timeMs += ms;
    },
    getSheetReadCount(name: string) {
      return sheetReadCounts.get(name) ?? 0;
    },
    resetSheetReadCounts() {
      sheetReadCounts.clear();
    },
  };
}
