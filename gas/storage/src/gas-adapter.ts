import type { CellValue, SheetHandle, StorageAdapters } from './adapters';
import { MAX_CACHE_VALUE_BYTES } from './schema';

function normalizeCell(value: unknown): CellValue {
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'string') {
    return value;
  }
  if (value === null || value === undefined) {
    return '';
  }
  return String(value);
}

function utf8ByteLength(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i += 1;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

function wrapGasSheet(sheet: GoogleAppsScript.Spreadsheet.Sheet): SheetHandle {
  const writeRows = (rows: CellValue[][]): void => {
    if (rows.length === 0) return;
    const width = rows[0]?.length ?? 0;
    if (width === 0) return;
    const startRow = sheet.getLastRow() + 1;
    const range = sheet.getRange(startRow, 1, rows.length, width);
    // Force plain-text format so student code or IDs starting with =/+/-/@ are never evaluated as formulas.
    range.setNumberFormat('@');
    range.setValues(rows);
  };

  return {
    getDataRows(): CellValue[][] {
      const lastRow = sheet.getLastRow();
      const lastCol = sheet.getLastColumn();
      if (lastRow <= 1 || lastCol === 0) {
        return [];
      }
      const values = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
      return values.map((row) => row.map(normalizeCell));
    },
    getColumnValues(colIndex: number): CellValue[] {
      const lastRow = sheet.getLastRow();
      if (lastRow <= 1) {
        return [];
      }
      return sheet
        .getRange(2, colIndex + 1, lastRow - 1, 1)
        .getValues()
        .map((row) => normalizeCell(row[0]));
    },
    appendRow(row: CellValue[]): void {
      writeRows([row]);
    },
    appendRows(rows: CellValue[][]): void {
      writeRows(rows);
    },
  };
}

/**
 * Create StorageAdapters backed by real Google Apps Script globals.
 */
export function createGasAdapters(spreadsheetId?: string): StorageAdapters {
  const spreadsheet = spreadsheetId
    ? SpreadsheetApp.openById(spreadsheetId)
    : SpreadsheetApp.getActiveSpreadsheet();
  const lock = LockService.getScriptLock();
  const cache = CacheService.getScriptCache();

  return {
    spreadsheet: {
      ensureSheet(name: string, headers: readonly string[]): SheetHandle {
        let sheet = spreadsheet.getSheetByName(name);
        if (!sheet) {
          sheet = spreadsheet.insertSheet(name);
        }
        if (sheet.getLastRow() === 0) {
          sheet.appendRow([...headers]);
          sheet.setFrozenRows(1);
        }
        return wrapGasSheet(sheet);
      },
    },
    lock: {
      tryLock(timeoutMs: number): boolean {
        return lock.tryLock(timeoutMs);
      },
      releaseLock(): void {
        lock.releaseLock();
      },
    },
    cache: {
      get(key: string): string | null {
        return cache.get(key);
      },
      put(key: string, value: string, expirationInSeconds?: number): void {
        if (utf8ByteLength(value) > MAX_CACHE_VALUE_BYTES) {
          return;
        }
        if (expirationInSeconds !== undefined) {
          cache.put(key, value, expirationInSeconds);
        } else {
          cache.put(key, value);
        }
      },
      remove(key: string): void {
        cache.remove(key);
      },
    },
    session: {
      getActiveUserEmail(): string {
        return Session.getActiveUser().getEmail();
      },
    },
    utilities: {
      nowIso(): string {
        return new Date().toISOString();
      },
      randomInt(maxExclusive: number): number {
        return Math.floor(Math.random() * maxExclusive);
      },
      sha256Hex(input: string): string {
        const digest = Utilities.computeDigest(
          Utilities.DigestAlgorithm.SHA_256,
          input,
          Utilities.Charset.UTF_8,
        );
        return digest
          .map((b) => ((b + 256) % 256).toString(16).padStart(2, '0'))
          .join('');
      },
    },
  };
}
