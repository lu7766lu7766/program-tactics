// Minimal ambient declarations for Google Apps Script V8 runtime globals.
declare namespace GoogleAppsScript {
  namespace Spreadsheet {
    interface Range {
      getValues(): unknown[][];
      setValues(values: unknown[][]): Range;
      setNumberFormat(numberFormat: string): Range;
    }
    interface Sheet {
      getLastRow(): number;
      getLastColumn(): number;
      getRange(row: number, column: number, numRows: number, numColumns: number): Range;
      appendRow(rowContents: unknown[]): Sheet;
      setFrozenRows(rows: number): void;
    }
    interface Spreadsheet {
      getSheetByName(name: string): Sheet | null;
      insertSheet(sheetName: string): Sheet;
    }
    interface SpreadsheetApp {
      openById(id: string): Spreadsheet;
    }
  }
  namespace Lock {
    interface Lock {
      tryLock(timeoutInMillis: number): boolean;
      releaseLock(): void;
    }
    interface LockService {
      getScriptLock(): Lock;
    }
  }
  namespace Cache {
    interface Cache {
      get(key: string): string | null;
      put(key: string, value: string, expirationInSeconds?: number): void;
      remove(key: string): void;
    }
    interface CacheService {
      getScriptCache(): Cache;
    }
  }
  namespace Properties {
    interface Properties {
      getProperty(key: string): string | null;
    }
    interface PropertiesService {
      getScriptProperties(): Properties;
    }
  }
  namespace URL_Fetch {
    interface HTTPResponse {
      getResponseCode(): number;
      getContentText(): string;
    }
    interface URLFetchRequestOptions {
      method?: string;
      muteHttpExceptions?: boolean;
    }
    interface UrlFetchApp {
      fetch(url: string, params?: URLFetchRequestOptions): HTTPResponse;
    }
  }
  namespace Content {
    enum MimeType {
      JSON = 0,
      TEXT = 1,
    }
    interface TextOutput {
      setMimeType(mimeType: MimeType): TextOutput;
    }
    interface ContentService {
      MimeType: typeof MimeType;
      createTextOutput(content?: string): TextOutput;
    }
  }
  namespace Utilities {
    interface Utilities {
      getUuid(): string;
      computeHmacSha256Signature(value: string, key: string): number[];
    }
  }
  namespace Events {
    interface DoPost {
      postData?: { contents?: string; length?: number; type?: string };
    }
    interface DoGet {
      parameter?: Record<string, string>;
    }
  }
}

declare const SpreadsheetApp: GoogleAppsScript.Spreadsheet.SpreadsheetApp;
declare const LockService: GoogleAppsScript.Lock.LockService;
declare const CacheService: GoogleAppsScript.Cache.CacheService;
declare const PropertiesService: GoogleAppsScript.Properties.PropertiesService;
declare const UrlFetchApp: GoogleAppsScript.URL_Fetch.UrlFetchApp;
declare const ContentService: GoogleAppsScript.Content.ContentService;
declare const Utilities: GoogleAppsScript.Utilities.Utilities;

/** 打包時由 build.mjs 以 esbuild define 注入：levelId → 標準解 */
declare const __PT_SOLUTIONS__: Record<string, string>;
