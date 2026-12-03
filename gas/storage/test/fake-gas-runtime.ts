import { createHmac } from 'node:crypto';
import { defaultTokenInfo } from './fake-adapters';

/**
 * 假的 GAS 全域物件，用來在 Node VM 裡執行「真正打包出來的 Code.gs」。
 * 試算表模擬 GAS 的行為：文字格式（'@'）會把寫入的值轉成字串，讀回來也是字串。
 */
export interface FakeGasRuntime {
  globals: Record<string, unknown>;
  properties: Map<string, string>;
  /** 試算表資料：分頁名稱 → 二維陣列（含標題列） */
  sheets: Map<string, unknown[][]>;
  fetchUrls: string[];
  openedSpreadsheetIds: string[];
  setSpreadsheetOpenFails(fail: boolean): void;
}

export function createFakeGasRuntime(): FakeGasRuntime {
  const properties = new Map<string, string>();
  const sheets = new Map<string, unknown[][]>();
  const textFormatted = new Map<string, Set<string>>(); // sheet → "row,col"
  const cache = new Map<string, string>();
  const fetchUrls: string[] = [];
  const openedSpreadsheetIds: string[] = [];
  let openFails = false;
  let uuidCounter = 0;

  const makeSheet = (name: string) => {
    const grid = sheets.get(name) ?? [];
    sheets.set(name, grid);
    const formatted = textFormatted.get(name) ?? new Set<string>();
    textFormatted.set(name, formatted);
    const width = (): number => grid.reduce((m, r) => Math.max(m, r.length), 0);
    return {
      getLastRow: () => grid.length,
      getLastColumn: () => width(),
      appendRow(row: unknown[]) {
        grid.push([...row]);
        return this;
      },
      setFrozenRows() {},
      getRange(row: number, col: number, numRows: number, numCols: number) {
        return {
          getValues: () =>
            Array.from({ length: numRows }, (_, r) =>
              Array.from({ length: numCols }, (_, c) => grid[row - 1 + r]?.[col - 1 + c] ?? ''),
            ),
          setNumberFormat(format: string) {
            if (format === '@') {
              for (let r = 0; r < numRows; r++)
                for (let c = 0; c < numCols; c++) formatted.add(`${row + r},${col + c}`);
            }
            return this;
          },
          setValues(values: unknown[][]) {
            values.forEach((vals, r) => {
              const target = (grid[row - 1 + r] ??= []);
              vals.forEach((v, c) => {
                target[col - 1 + c] = formatted.has(`${row + r},${col + c}`) ? String(v) : v;
              });
            });
            return this;
          },
        };
      },
    };
  };

  const spreadsheet = {
    getSheetByName: (name: string) => (sheets.has(name) ? makeSheet(name) : null),
    insertSheet(name: string) {
      if (sheets.has(name)) throw new Error('同名分頁已存在');
      sheets.set(name, []);
      return makeSheet(name);
    },
  };

  const textOutput = (text: string) => {
    const out = {
      text,
      mimeType: 'TEXT',
      setMimeType(m: string) {
        out.mimeType = m;
        return out;
      },
    };
    return out;
  };

  const globals: Record<string, unknown> = {
    console: { error: () => undefined, log: () => undefined },
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: (k: string) => properties.get(k) ?? null }),
    },
    SpreadsheetApp: {
      openById(id: string) {
        openedSpreadsheetIds.push(id);
        if (openFails) throw new Error('Exception: Unexpected error while getting the method or property openById');
        return spreadsheet;
      },
    },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => undefined }) },
    CacheService: {
      getScriptCache: () => ({
        get: (k: string) => cache.get(k) ?? null,
        put: (k: string, v: string) => void cache.set(k, v),
        remove: (k: string) => void cache.delete(k),
      }),
    },
    UrlFetchApp: {
      fetch(url: string) {
        fetchUrls.push(url);
        const res = defaultTokenInfo(url);
        return { getResponseCode: () => res.status, getContentText: () => res.body };
      },
    },
    ContentService: {
      MimeType: { JSON: 'JSON', TEXT: 'TEXT' },
      createTextOutput: textOutput,
    },
    Utilities: {
      getUuid(): string {
        uuidCounter += 1;
        const hex = (uuidCounter * 2654435761 + 12345).toString(16).padStart(8, '0').slice(-8);
        return `${hex}-0000-4000-8000-${String(uuidCounter).padStart(12, '0')}`;
      },
      // GAS 回傳有號位元組
      computeHmacSha256Signature(value: string, key: string): number[] {
        return Array.from(createHmac('sha256', key).update(value).digest()).map((b) => (b > 127 ? b - 256 : b));
      },
    },
  };

  return {
    globals,
    properties,
    sheets,
    fetchUrls,
    openedSpreadsheetIds,
    setSpreadsheetOpenFails(fail) {
      openFails = fail;
    },
  };
}
