import type { CellValue, SheetHandle, StorageAdapters } from './adapters';
import { RpcError } from './errors';
import { MAX_CACHE_VALUE_BYTES, PROPERTY_KEYS } from './schema';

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
  const writeRows = (startRow: number, rows: CellValue[][]): void => {
    if (rows.length === 0) return;
    const width = rows[0]?.length ?? 0;
    if (width === 0) return;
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
      writeRows(sheet.getLastRow() + 1, [row]);
    },
    appendRows(rows: CellValue[][]): void {
      writeRows(sheet.getLastRow() + 1, rows);
    },
    updateRow(rowIndex: number, row: CellValue[]): void {
      writeRows(rowIndex + 2, [row]);
    },
  };
}

/** 取 UUID v4 的前 32 bit（全部為隨機位元）當作不可預測的亂數來源。 */
function randomUint32(): number {
  return parseInt(Utilities.getUuid().replace(/-/g, '').slice(0, 8), 16);
}

/**
 * Create StorageAdapters backed by real Google Apps Script globals.
 * Services are resolved lazily so lightweight routes (doGet) avoid extra RPCs.
 * Spreadsheet 以 Script Property SPREADSHEET_ID 用 openById 開啟（Web App 沒有「目前使用中的試算表」）。
 */
export function createGasAdapters(solutions: Readonly<Record<string, string>>): StorageAdapters {
  let spreadsheetCache: GoogleAppsScript.Spreadsheet.Spreadsheet | null = null;
  let lockCache: GoogleAppsScript.Lock.Lock | null = null;
  let scriptCache: GoogleAppsScript.Cache.Cache | null = null;
  let propsCache: GoogleAppsScript.Properties.Properties | null = null;

  const getProps = (): GoogleAppsScript.Properties.Properties => {
    if (!propsCache) propsCache = PropertiesService.getScriptProperties();
    return propsCache;
  };

  const getSpreadsheet = (): GoogleAppsScript.Spreadsheet.Spreadsheet => {
    if (!spreadsheetCache) {
      const id = (getProps().getProperty(PROPERTY_KEYS.spreadsheetId) ?? '').trim();
      if (!id) {
        throw new RpcError('INTERNAL', '後端尚未設定完成：缺少指令碼屬性 SPREADSHEET_ID。');
      }
      try {
        spreadsheetCache = SpreadsheetApp.openById(id);
      } catch {
        throw new RpcError(
          'INTERNAL',
          '後端無法開啟儲存用的試算表，請站長確認 SPREADSHEET_ID 正確，且部署者帳號對該試算表有編輯權限。',
        );
      }
    }
    return spreadsheetCache;
  };
  const getLock = (): GoogleAppsScript.Lock.Lock => {
    if (!lockCache) lockCache = LockService.getScriptLock();
    return lockCache;
  };
  const getCache = (): GoogleAppsScript.Cache.Cache => {
    if (!scriptCache) scriptCache = CacheService.getScriptCache();
    return scriptCache;
  };

  return {
    spreadsheet: {
      ensureSheet(name: string, headers: readonly string[]): SheetHandle {
        const spreadsheet = getSpreadsheet();
        let sheet = spreadsheet.getSheetByName(name);
        if (!sheet) {
          try {
            sheet = spreadsheet.insertSheet(name);
          } catch {
            // 兩個請求同時第一次建立同名分頁時，後到者會丟例外；改為取用已存在的分頁
            sheet = spreadsheet.getSheetByName(name);
            if (!sheet) throw new RpcError('INTERNAL', '無法建立資料分頁，請稍後再試。');
          }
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
        return getLock().tryLock(timeoutMs);
      },
      releaseLock(): void {
        getLock().releaseLock();
      },
    },
    cache: {
      get(key: string): string | null {
        return getCache().get(key);
      },
      put(key: string, value: string, expirationInSeconds?: number): void {
        if (utf8ByteLength(value) > MAX_CACHE_VALUE_BYTES) {
          return;
        }
        const cache = getCache();
        if (expirationInSeconds !== undefined) {
          cache.put(key, value, expirationInSeconds);
        } else {
          cache.put(key, value);
        }
      },
      remove(key: string): void {
        getCache().remove(key);
      },
    },
    properties: {
      get(key: string): string | null {
        return getProps().getProperty(key);
      },
    },
    urlFetch: {
      get(url: string) {
        const response = UrlFetchApp.fetch(url, { method: 'get', muteHttpExceptions: true });
        return { status: response.getResponseCode(), body: response.getContentText() };
      },
    },
    content: {
      createJson(text: string): unknown {
        return ContentService.createTextOutput(text).setMimeType(ContentService.MimeType.JSON);
      },
      createText(text: string): unknown {
        return ContentService.createTextOutput(text).setMimeType(ContentService.MimeType.TEXT);
      },
    },
    utilities: {
      nowMs(): number {
        return Date.now();
      },
      randomInt(maxExclusive: number): number {
        // 拒絕取樣，避免取餘數造成偏差
        const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
        for (;;) {
          const v = randomUint32();
          if (v < limit) return v % maxExclusive;
        }
      },
      randomId(): string {
        return Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
      },
      hmacSha256(key: string, message: string): number[] {
        // GAS 回傳有號位元組（-128–127），正規化成 0–255
        return Utilities.computeHmacSha256Signature(message, key).map((b) => (b + 256) % 256);
      },
    },
    solutions,
    log: (message: string) => console.error(message),
  };
}
