export type CellValue = string | number | boolean;

export interface SheetHandle {
  /** Returns all rows after the header row. */
  getDataRows(): CellValue[][];
  /** Returns one column (0-based index) of all rows after the header row; avoids reading large columns. */
  getColumnValues(colIndex: number): CellValue[];
  appendRow(row: CellValue[]): void;
  appendRows(rows: CellValue[][]): void;
  /** 覆寫資料列（rowIndex 以標題後的第一列為 0）；只用於 classes、solution_release 這類小表。 */
  updateRow(rowIndex: number, row: CellValue[]): void;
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

/** 指令碼屬性（PropertiesService.getScriptProperties） */
export interface PropertiesAdapter {
  get(key: string): string | null;
}

export interface UrlFetchResponse {
  status: number;
  body: string;
}

export interface UrlFetchAdapter {
  /** GET；不因 4xx／5xx 丟例外（回傳 status），網路層失敗才丟例外。 */
  get(url: string): UrlFetchResponse;
}

/** ContentService：輸出型別因環境而異（GAS 的 TextOutput／測試的假物件），後端不檢視它。 */
export interface ContentAdapter {
  createJson(text: string): unknown;
  createText(text: string): unknown;
}

export interface UtilitiesAdapter {
  nowMs(): number;
  /** 0 ≤ n < maxExclusive；GAS 版本以 UUID 的隨機位元取樣，非 Math.random */
  randomInt(maxExclusive: number): number;
  /** 隨機識別碼（hex，≥ 16 bytes 熵），用於 Session jti */
  randomId(): string;
  /** HMAC-SHA256，回傳 0–255 的位元組陣列；key 與 message 皆以 UTF-8 解讀 */
  hmacSha256(key: string, message: string): number[];
}

export interface DoPostEvent {
  postData?: { contents?: string; length?: number; type?: string };
}

export interface StorageAdapters {
  spreadsheet: SpreadsheetAdapter;
  lock: LockAdapter;
  cache: CacheAdapter;
  properties: PropertiesAdapter;
  urlFetch: UrlFetchAdapter;
  content: ContentAdapter;
  utilities: UtilitiesAdapter;
  /** 打包時嵌入的標準解：levelId → solution。不含在任何會送到前端的產物裡。 */
  solutions: Readonly<Record<string, string>>;
  retryAfterMs?: number;
  /** 記錄內部錯誤（不得包含使用者資料）；GAS 版接 console.error */
  log?: (message: string) => void;
}
