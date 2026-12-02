/**
 * 本機測試用的記憶體版 Google Apps Script 模擬環境。
 * 以二維陣列模擬試算表儲存格，支援 getRange / getValue / setValue / getValues / setValues 與常用 GAS 服務。
 */

export interface RecordedMenuItem {
  caption: string;
  functionName: string;
}

export interface RecordedMenu {
  caption: string;
  items: RecordedMenuItem[];
  addedToUi: boolean;
}

export interface RecordedEmail {
  to: string;
  subject: string;
  body: string;
}

export interface FakeGasOptions {
  userEmail?: string;
  webAppUrl?: string | null;
  blockTriggers?: boolean;
  blockMail?: boolean;
  mailDailyQuota?: number;
  hasUi?: boolean;
  htmlFiles?: Record<string, string>;
}

function colLettersToNumber(letters: string): number {
  let col = 0;
  for (let i = 0; i < letters.length; i += 1) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return col;
}

function colNumberToLetters(col: number): string {
  let num = col;
  let result = '';
  while (num > 0) {
    const rem = (num - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    num = Math.floor((num - 1) / 26);
  }
  return result;
}

function parseA1(a1: string): { row: number; col: number; numRows: number; numCols: number } {
  const cleaned = a1.includes('!') ? (a1.split('!')[1] ?? a1) : a1;
  const parts = cleaned.trim().toUpperCase().split(':');
  const startMatch = /^([A-Z]+)(\d+)$/.exec(parts[0] ?? '');
  if (!startMatch) {
    throw new Error(`無效的 A1 標記法: ${a1}`);
  }
  const startCol = colLettersToNumber(startMatch[1] ?? '');
  const startRow = Number(startMatch[2]);

  if (parts.length === 1) {
    return { row: startRow, col: startCol, numRows: 1, numCols: 1 };
  }

  const endMatch = /^([A-Z]+)(\d+)$/.exec(parts[1] ?? '');
  if (!endMatch) {
    throw new Error(`無效的 A1 範圍標記法: ${a1}`);
  }
  const endCol = colLettersToNumber(endMatch[1] ?? '');
  const endRow = Number(endMatch[2]);

  return {
    row: Math.min(startRow, endRow),
    col: Math.min(startCol, endCol),
    numRows: Math.abs(endRow - startRow) + 1,
    numCols: Math.abs(endCol - startCol) + 1,
  };
}

export class FakeRange {
  constructor(
    private readonly sheet: FakeSheet,
    private readonly startRow: number,
    private readonly startCol: number,
    private readonly numRows: number,
    private readonly numCols: number,
  ) {}

  getValue(): unknown {
    return this.sheet.readCell(this.startRow, this.startCol);
  }

  setValue(value: unknown): this {
    for (let r = 0; r < this.numRows; r += 1) {
      for (let c = 0; c < this.numCols; c += 1) {
        this.sheet.writeCell(this.startRow + r, this.startCol + c, value);
      }
    }
    return this;
  }

  getValues(): unknown[][] {
    const out: unknown[][] = [];
    for (let r = 0; r < this.numRows; r += 1) {
      const row: unknown[] = [];
      for (let c = 0; c < this.numCols; c += 1) {
        row.push(this.sheet.readCell(this.startRow + r, this.startCol + c));
      }
      out.push(row);
    }
    return out;
  }

  setValues(values: unknown[][]): this {
    if (values.length !== this.numRows) {
      throw new Error(`setValues 列數不符: 預期 ${this.numRows}，實際 ${values.length}`);
    }
    for (let r = 0; r < this.numRows; r += 1) {
      const row = values[r];
      if (!row || row.length !== this.numCols) {
        throw new Error(`setValues 欄數不符: 第 ${r + 1} 列預期 ${this.numCols}，實際 ${row?.length ?? 0}`);
      }
      for (let c = 0; c < this.numCols; c += 1) {
        this.sheet.writeCell(this.startRow + r, this.startCol + c, row[c]);
      }
    }
    return this;
  }

  getRow(): number {
    return this.startRow;
  }

  getColumn(): number {
    return this.startCol;
  }

  getNumRows(): number {
    return this.numRows;
  }

  getNumColumns(): number {
    return this.numCols;
  }

  getA1Notation(): string {
    const start = `${colNumberToLetters(this.startCol)}${this.startRow}`;
    if (this.numRows === 1 && this.numCols === 1) {
      return start;
    }
    const end = `${colNumberToLetters(this.startCol + this.numCols - 1)}${this.startRow + this.numRows - 1}`;
    return `${start}:${end}`;
  }

  setBackground(color: string | null): this {
    for (let r = 0; r < this.numRows; r += 1) {
      for (let c = 0; c < this.numCols; c += 1) {
        this.sheet.setCellBackground(this.startRow + r, this.startCol + c, color ?? '#FFFFFF');
      }
    }
    return this;
  }

  getBackground(): string {
    return this.sheet.getCellBackground(this.startRow, this.startCol);
  }

  setFontColor(_color: string | null): this {
    return this;
  }

  setFontWeight(_weight: string | null): this {
    return this;
  }

  setFontSize(_size: number): this {
    return this;
  }

  setHorizontalAlignment(_alignment: string): this {
    return this;
  }

  setVerticalAlignment(_alignment: string): this {
    return this;
  }

  setWrap(_wrap: boolean): this {
    return this;
  }

  setBorder(..._args: unknown[]): this {
    return this;
  }

  clearContent(): this {
    return this.setValue('');
  }

  clearFormat(): this {
    return this.setBackground('#FFFFFF');
  }
}

export class FakeSheet {
  private grid: unknown[][] = [];
  private backgrounds: string[][] = [];
  private name: string;

  constructor(name: string) {
    this.name = name;
  }

  private ensureSize(row: number, col: number): void {
    if (row < 1 || col < 1) {
      throw new Error(`儲存格列與欄必須 >= 1，收到 (${row}, ${col})`);
    }
    while (this.grid.length < row) {
      this.grid.push([]);
      this.backgrounds.push([]);
    }
    for (let r = 0; r < row; r += 1) {
      const dataRow = this.grid[r];
      const bgRow = this.backgrounds[r];
      if (dataRow && dataRow.length < col) {
        while (dataRow.length < col) dataRow.push('');
      }
      if (bgRow && bgRow.length < col) {
        while (bgRow.length < col) bgRow.push('#FFFFFF');
      }
    }
  }

  readCell(row: number, col: number): unknown {
    if (row < 1 || col < 1) {
      throw new Error(`儲存格列與欄必須 >= 1，收到 (${row}, ${col})`);
    }
    const rowArr = this.grid[row - 1];
    if (!rowArr) return '';
    return rowArr[col - 1] ?? '';
  }

  writeCell(row: number, col: number, value: unknown): void {
    this.ensureSize(row, col);
    const rowArr = this.grid[row - 1];
    if (rowArr) {
      rowArr[col - 1] = value === undefined || value === null ? '' : value;
    }
  }

  setCellBackground(row: number, col: number, color: string): void {
    this.ensureSize(row, col);
    const bgRow = this.backgrounds[row - 1];
    if (bgRow) {
      bgRow[col - 1] = color;
    }
  }

  getCellBackground(row: number, col: number): string {
    const bgRow = this.backgrounds[row - 1];
    if (!bgRow) return '#FFFFFF';
    return bgRow[col - 1] ?? '#FFFFFF';
  }

  getName(): string {
    return this.name;
  }

  setName(name: string): this {
    this.name = name;
    return this;
  }

  getRange(a1OrRow: string | number, col?: number, numRows = 1, numCols = 1): FakeRange {
    if (typeof a1OrRow === 'string') {
      const parsed = parseA1(a1OrRow);
      return new FakeRange(this, parsed.row, parsed.col, parsed.numRows, parsed.numCols);
    }
    if (typeof col !== 'number') {
      throw new Error('getRange(row, col) 需要數字型的欄編號');
    }
    return new FakeRange(this, a1OrRow, col, numRows, numCols);
  }

  getLastRow(): number {
    for (let r = this.grid.length - 1; r >= 0; r -= 1) {
      const row = this.grid[r];
      if (row && row.some((v) => v !== '' && v !== undefined && v !== null)) {
        return r + 1;
      }
    }
    return 0;
  }

  getLastColumn(): number {
    let maxCol = 0;
    for (const row of this.grid) {
      for (let c = row.length - 1; c >= 0; c -= 1) {
        const v = row[c];
        if (v !== '' && v !== undefined && v !== null) {
          maxCol = Math.max(maxCol, c + 1);
          break;
        }
      }
    }
    return maxCol;
  }

  getDataRange(): FakeRange {
    const rows = Math.max(1, this.getLastRow());
    const cols = Math.max(1, this.getLastColumn());
    return new FakeRange(this, 1, 1, rows, cols);
  }

  appendRow(rowContents: unknown[]): this {
    const nextRow = this.getLastRow() + 1;
    this.ensureSize(nextRow, Math.max(1, rowContents.length));
    for (let c = 0; c < rowContents.length; c += 1) {
      this.writeCell(nextRow, c + 1, rowContents[c]);
    }
    return this;
  }

  clear(): this {
    this.grid = [];
    this.backgrounds = [];
    return this;
  }

  clearContents(): this {
    this.grid = [];
    return this;
  }

  setColumnWidth(_columnPosition: number, _width: number): this {
    return this;
  }

  setRowHeight(_rowPosition: number, _height: number): this {
    return this;
  }

  setFrozenRows(_rows: number): this {
    return this;
  }

  autoResizeColumns(_startColumn: number, _numColumns: number): this {
    return this;
  }

  getGridSnapshot(): unknown[][] {
    return this.grid.map((row) => [...row]);
  }
}

export class FakeSpreadsheet {
  private sheets: FakeSheet[] = [];
  private activeSheet: FakeSheet;

  constructor(private readonly name = '練習表範本（記憶體模擬）') {
    const initial = new FakeSheet('工作表1');
    this.sheets.push(initial);
    this.activeSheet = initial;
  }

  getName(): string {
    return this.name;
  }

  getId(): string {
    return 'fake-spreadsheet-id';
  }

  getUrl(): string {
    return 'https://docs.google.com/spreadsheets/d/fake-spreadsheet-id/edit';
  }

  getSheets(): FakeSheet[] {
    return [...this.sheets];
  }

  getSheetByName(name: string): FakeSheet | null {
    return this.sheets.find((s) => s.getName() === name) ?? null;
  }

  insertSheet(name: string): FakeSheet {
    if (this.getSheetByName(name)) {
      throw new Error(`工作表「${name}」已存在`);
    }
    const sheet = new FakeSheet(name);
    this.sheets.push(sheet);
    this.activeSheet = sheet;
    return sheet;
  }

  deleteSheet(sheet: FakeSheet): void {
    const idx = this.sheets.indexOf(sheet);
    if (idx !== -1) {
      this.sheets.splice(idx, 1);
    }
  }

  getActiveSheet(): FakeSheet {
    return this.activeSheet;
  }
}

export interface FakeTrigger {
  getUniqueId(): string;
  getHandlerFunction(): string;
}

export interface FakeGasEnvironment {
  spreadsheet: FakeSpreadsheet;
  menus: RecordedMenu[];
  alerts: string[];
  logs: string[];
  sentEmails: RecordedEmail[];
  triggers: FakeTrigger[];
  deletedTriggerIds: string[];
  globals: Record<string, unknown>;
}

export function createFakeGasEnvironment(options: FakeGasOptions = {}): FakeGasEnvironment {
  const spreadsheet = new FakeSpreadsheet();
  const menus: RecordedMenu[] = [];
  const alerts: string[] = [];
  const logs: string[] = [];
  const sentEmails: RecordedEmail[] = [];
  const triggers: Array<{ id: string; handler: string }> = [];
  const deletedTriggerIds: string[] = [];

  const userEmail = options.userEmail ?? 'student01@example.edu';
  const hasUi = options.hasUi ?? true;
  let remainingQuota = options.mailDailyQuota ?? 100;
  let triggerCounter = 0;

  const ui = {
    ButtonSet: {
      OK: 'OK',
      OK_CANCEL: 'OK_CANCEL',
      YES_NO: 'YES_NO',
    },
    createMenu(caption: string) {
      const record: RecordedMenu = { caption, items: [], addedToUi: false };
      const menuObj = {
        addItem(itemCaption: string, functionName: string) {
          record.items.push({ caption: itemCaption, functionName });
          return menuObj;
        },
        addSeparator() {
          return menuObj;
        },
        addSubMenu(_subMenu: unknown) {
          return menuObj;
        },
        addToUi() {
          record.addedToUi = true;
          menus.push(record);
        },
      };
      return menuObj;
    },
    alert(message: string) {
      alerts.push(String(message));
      return 'OK';
    },
  };

  const SpreadsheetApp = {
    getActiveSpreadsheet: () => spreadsheet,
    getActive: () => spreadsheet,
    getUi: () => {
      if (!hasUi) {
        throw new Error('Cannot call SpreadsheetApp.getUi() from this context.');
      }
      return ui;
    },
    flush: () => {},
    __getMenus: () => menus.map((m) => ({ ...m, items: [...m.items] })),
  };

  const Logger = {
    log(format: unknown, ...args: unknown[]) {
      const text = args.length > 0 ? `${String(format)} ${args.map(String).join(' ')}` : String(format);
      logs.push(text);
    },
    getLog() {
      return logs.join('\n');
    },
    clear() {
      logs.length = 0;
    },
  };

  const Session = {
    getActiveUser: () => ({
      getEmail: () => userEmail,
    }),
    getEffectiveUser: () => ({
      getEmail: () => userEmail,
    }),
  };

  const ScriptApp = {
    newTrigger(handlerName: string) {
      return {
        timeBased() {
          return {
            after(_ms: number) {
              return {
                create(): FakeTrigger {
                  if (options.blockTriggers) {
                    throw new Error('Exception: 網域管理員已停用建立可安裝觸發器');
                  }
                  triggerCounter += 1;
                  const id = `trig-${triggerCounter}`;
                  triggers.push({ id, handler: handlerName });
                  return {
                    getUniqueId: () => id,
                    getHandlerFunction: () => handlerName,
                  };
                },
              };
            },
          };
        },
      };
    },
    getProjectTriggers(): FakeTrigger[] {
      return triggers.map((t) => ({
        getUniqueId: () => t.id,
        getHandlerFunction: () => t.handler,
      }));
    },
    deleteTrigger(trigger: FakeTrigger) {
      const id = trigger.getUniqueId();
      const idx = triggers.findIndex((t) => t.id === id);
      if (idx !== -1) {
        triggers.splice(idx, 1);
      }
      deletedTriggerIds.push(id);
    },
    getService: () => ({
      getUrl: () => options.webAppUrl ?? null,
    }),
  };

  const MailApp = {
    getRemainingDailyQuota: () => remainingQuota,
    sendEmail(recipientOrParams: string | { to: string; subject: string; body: string }, subject?: string, body?: string) {
      if (options.blockMail) {
        throw new Error('Exception: 網域政策已停用 MailApp 寄信功能');
      }
      const record: RecordedEmail =
        typeof recipientOrParams === 'string'
          ? { to: recipientOrParams, subject: subject ?? '', body: body ?? '' }
          : { to: recipientOrParams.to, subject: recipientOrParams.subject, body: recipientOrParams.body };
      sentEmails.push(record);
      remainingQuota = Math.max(0, remainingQuota - 1);
    },
  };

  const makeHtmlOutput = (initialContent: string) => {
    let content = initialContent;
    let title = '';
    let xFrameMode = 'DEFAULT';
    const output = {
      setTitle(t: string) {
        title = t;
        return output;
      },
      setXFrameOptionsMode(mode: string) {
        xFrameMode = mode;
        return output;
      },
      getContent: () => content,
      getTitle: () => title,
      getXFrameOptionsMode: () => xFrameMode,
    };
    return output;
  };

  const HtmlService = {
    XFrameOptionsMode: {
      ALLOWALL: 'ALLOWALL',
      DEFAULT: 'DEFAULT',
    },
    createHtmlOutput: (html: string) => makeHtmlOutput(html),
    createHtmlOutputFromFile: (filename: string) => {
      const files = options.htmlFiles ?? {};
      const key = filename.endsWith('.html') ? filename : `${filename}.html`;
      const content = files[filename] ?? files[key];
      if (content === undefined) {
        throw new Error(`找不到 HTML 檔案: ${filename}`);
      }
      return makeHtmlOutput(content);
    },
  };

  const activeTriggersProxy: FakeTrigger[] = new Proxy([], {
    get(_target, prop) {
      const current = ScriptApp.getProjectTriggers();
      if (prop === 'length') return current.length;
      if (typeof prop === 'string' && /^\d+$/.test(prop)) return current[Number(prop)];
      return Reflect.get(current, prop);
    },
  });

  return {
    spreadsheet,
    menus,
    alerts,
    logs,
    sentEmails,
    triggers: activeTriggersProxy,
    deletedTriggerIds,
    globals: {
      SpreadsheetApp,
      Logger,
      Session,
      ScriptApp,
      MailApp,
      HtmlService,
      console,
    },
  };
}
