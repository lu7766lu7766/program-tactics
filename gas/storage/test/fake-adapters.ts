import { createHmac } from 'node:crypto';
import type {
  CacheAdapter,
  CellValue,
  ContentAdapter,
  LockAdapter,
  PropertiesAdapter,
  SheetHandle,
  SpreadsheetAdapter,
  StorageAdapters,
  UrlFetchAdapter,
  UrlFetchResponse,
  UtilitiesAdapter,
} from '../src';

export const TEST_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';
export const TEST_SESSION_SECRET = 'test-session-secret-0123456789-abcdefghij';
export const TEST_SPREADSHEET_ID = '<SPREADSHEET_ID>';

export interface FakeSheetData {
  headers: string[];
  rows: CellValue[][];
}

export interface FakeContentOutput {
  kind: 'json' | 'text';
  text: string;
}

export interface FetchCall {
  url: string;
}

export interface FakeAdaptersContext {
  adapters: StorageAdapters;
  sheets: Map<string, FakeSheetData>;
  cacheStore: Map<string, string>;
  properties: Map<string, string>;
  fetchCalls: FetchCall[];
  logs: string[];
  /** 自訂 tokeninfo 回應；回傳 undefined 表示使用預設行為（由 ID token 內容推導） */
  setFetchHandler(handler: ((url: string) => UrlFetchResponse | 'throw' | undefined) | null): void;
  setLockBusy(busy: boolean): void;
  advanceTimeMs(ms: number): void;
  nowSec(): number;
  getSheetReadCount(name: string): number;
  resetSheetReadCounts(): void;
}

export function createFakeAdapters(
  solutions: Record<string, string> = {},
): FakeAdaptersContext {
  const sheets = new Map<string, FakeSheetData>();
  const sheetReadCounts = new Map<string, number>();
  const cacheStore = new Map<string, string>();
  const properties = new Map<string, string>([
    ['GOOGLE_CLIENT_ID', TEST_CLIENT_ID],
    ['SESSION_SECRET', TEST_SESSION_SECRET],
    ['SPREADSHEET_ID', TEST_SPREADSHEET_ID],
  ]);
  const fetchCalls: FetchCall[] = [];
  const logs: string[] = [];

  let forceBusy = false;
  let lockHeld = false;
  let timeMs = Date.UTC(2026, 11, 3, 0, 0, 0);
  let rngSeed = 0x12345678;
  let idCounter = 0;
  let fetchHandler: ((url: string) => UrlFetchResponse | 'throw' | undefined) | null = null;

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
          for (const row of rows) sheetData.rows.push([...row]);
        },
        updateRow(rowIndex: number, row: CellValue[]): void {
          if (rowIndex < 0 || rowIndex >= sheetData.rows.length) {
            throw new Error(`updateRow 超出範圍：${rowIndex}`);
          }
          sheetData.rows[rowIndex] = [...row];
        },
      };
    },
  };

  const lock: LockAdapter = {
    tryLock(): boolean {
      if (forceBusy || lockHeld) return false;
      lockHeld = true;
      return true;
    },
    releaseLock(): void {
      lockHeld = false;
    },
  };

  const cache: CacheAdapter = {
    get: (key) => cacheStore.get(key) ?? null,
    put: (key, value) => {
      cacheStore.set(key, value);
    },
    remove: (key) => {
      cacheStore.delete(key);
    },
  };

  const propertiesAdapter: PropertiesAdapter = {
    get: (key) => properties.get(key) ?? null,
  };

  const urlFetch: UrlFetchAdapter = {
    get(url: string): UrlFetchResponse {
      fetchCalls.push({ url });
      const custom = fetchHandler?.(url);
      if (custom === 'throw') throw new Error('network down');
      if (custom) return custom;
      return defaultTokenInfo(url);
    },
  };

  const content: ContentAdapter = {
    createJson: (text): FakeContentOutput => ({ kind: 'json', text }),
    createText: (text): FakeContentOutput => ({ kind: 'text', text }),
  };

  const utilities: UtilitiesAdapter = {
    nowMs(): number {
      timeMs += 1;
      return timeMs;
    },
    randomInt: (maxExclusive) => Math.floor(nextRandom() * maxExclusive),
    randomId(): string {
      idCounter += 1;
      return `${idCounter.toString(16).padStart(8, '0')}${Math.floor(nextRandom() * 2 ** 32)
        .toString(16)
        .padStart(8, '0')}${Math.floor(nextRandom() * 2 ** 32)
        .toString(16)
        .padStart(8, '0')}${Math.floor(nextRandom() * 2 ** 32)
        .toString(16)
        .padStart(8, '0')}`;
    },
    hmacSha256(key, message) {
      return Array.from(createHmac('sha256', key).update(message).digest());
    },
  };

  return {
    adapters: {
      spreadsheet,
      lock,
      cache,
      properties: propertiesAdapter,
      urlFetch,
      content,
      utilities,
      solutions,
      retryAfterMs: 1_500,
      log: (message) => {
        logs.push(message);
      },
    },
    sheets,
    cacheStore,
    properties,
    fetchCalls,
    logs,
    setFetchHandler(handler) {
      fetchHandler = handler;
    },
    setLockBusy(busy) {
      forceBusy = busy;
    },
    advanceTimeMs(ms) {
      timeMs += ms;
    },
    nowSec: () => Math.floor(timeMs / 1000),
    getSheetReadCount: (name) => sheetReadCounts.get(name) ?? 0,
    resetSheetReadCounts: () => sheetReadCounts.clear(),
  };
}

/** 測試用的假 ID token：header.payload.sig，payload 即 tokeninfo 的來源。 */
export function fakeIdToken(claims: Record<string, unknown>): string {
  const b64 = (obj: unknown): string => {
    const bytes = new TextEncoder().encode(JSON.stringify(obj));
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  return `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64(claims)}.fake-signature`;
}

/** 預設的 tokeninfo：模擬 Google——用 JWT payload 回覆，exp／email_verified 轉成字串。 */
export function defaultTokenInfo(url: string): UrlFetchResponse {
  const token = decodeURIComponent(url.slice(url.indexOf('id_token=') + 'id_token='.length));
  const payloadPart = token.split('.')[1] ?? '';
  const padded = payloadPart.replace(/-/g, '+').replace(/_/g, '/');
  try {
    const bin = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const claims = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
    return {
      status: 200,
      body: JSON.stringify({
        ...claims,
        exp: String(claims.exp),
        email_verified: typeof claims.email_verified === 'boolean' ? String(claims.email_verified) : claims.email_verified,
      }),
    };
  } catch {
    return { status: 400, body: JSON.stringify({ error: 'invalid_token' }) };
  }
}
