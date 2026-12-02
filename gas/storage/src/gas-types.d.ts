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
      getDataRange(): Range;
      getRange(row: number, column: number, numRows: number, numColumns: number): Range;
      appendRow(rowContents: unknown[]): Sheet;
      setFrozenRows(rows: number): void;
    }
    interface Spreadsheet {
      getSheetByName(name: string): Sheet | null;
      insertSheet(sheetName: string): Sheet;
    }
    interface SpreadsheetApp {
      getActiveSpreadsheet(): Spreadsheet;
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
  namespace Base {
    interface User {
      getEmail(): string;
    }
    interface Session {
      getActiveUser(): User;
    }
  }
  namespace Utilities {
    enum DigestAlgorithm {
      SHA_256 = 0,
    }
    enum Charset {
      UTF_8 = 0,
    }
    interface Utilities {
      computeDigest(algorithm: DigestAlgorithm, value: string, charset: Charset): number[];
      DigestAlgorithm: typeof DigestAlgorithm;
      Charset: typeof Charset;
    }
  }
  namespace HTML {
    interface HtmlOutput {
      setTitle(title: string): HtmlOutput;
      addMetaTag(name: string, content: string): HtmlOutput;
      getContent(): string;
    }
    interface HtmlService {
      createHtmlOutput(html?: string): HtmlOutput;
      createHtmlOutputFromFile(filename: string): HtmlOutput;
    }
  }
  namespace Events {
    interface DoGet {
      queryString?: string;
      parameter?: Record<string, string>;
      parameters?: Record<string, string[]>;
      contentLength?: number;
    }
  }
}

declare const SpreadsheetApp: GoogleAppsScript.Spreadsheet.SpreadsheetApp;
declare const LockService: GoogleAppsScript.Lock.LockService;
declare const CacheService: GoogleAppsScript.Cache.CacheService;
declare const Session: GoogleAppsScript.Base.Session;
declare const Utilities: GoogleAppsScript.Utilities.Utilities;
declare const HtmlService: GoogleAppsScript.HTML.HtmlService;
