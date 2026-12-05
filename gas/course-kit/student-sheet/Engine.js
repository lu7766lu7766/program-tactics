/**
 * 戰棋課個人練習表 — 老師端引擎（請學生勿修改此檔案）
 *
 * 座標慣例：
 * - 0-based：(x, y)，x 為欄（0..7），y 為列（0..5）
 * - 棋盤位於「棋盤」分頁 B2:I7，故 row = y + 2，col = x + 2
 */

const BOARD_WIDTH = 8;
const BOARD_HEIGHT = 6;
const BOARD_TOP_ROW = 2;
const BOARD_LEFT_COL = 2;

const SHEET_NAMES = {
  BOARD: '棋盤',
  UNITS: '單位資料',
  REPORT: '測資／戰報',
};

const UNIT_HEADERS = ['單位ID', '名稱', '陣營', 'x', 'y', 'HP', '最大HP', '攻擊力', '移動力', '狀態'];

const BOARD_COLORS = {
  EMPTY: { bg: '#FFFFFF', fg: '#0F172A' },
  OBSTACLE: { bg: '#475569', fg: '#FFFFFF' },
  GOAL: { bg: '#FEF3C7', fg: '#92400E' },
  PLAYER: { bg: '#DBEAFE', fg: '#1E3A8A' },
  NPC: { bg: '#FEE2E2', fg: '#991B1B' },
};

const DEFAULT_OBSTACLES = [
  { x: 3, y: 1 },
  { x: 3, y: 2 },
  { x: 3, y: 3 },
];

const DEFAULT_GOAL = { x: 6, y: 2 };

const DEFAULT_UNITS = [
  ['hero-01', '主將', '玩家', 1, 2, 20, 20, 6, 2, '存活'],
  ['slime-01', '黃巾兵', 'NPC', 5, 2, 10, 10, 3, 1, '存活'],
];

/**
 * 將 0-based (x, y) 轉換為試算表 1-based { row, col }。
 */
function toBoardRowCol(x, y) {
  return {
    row: y + BOARD_TOP_ROW,
    col: x + BOARD_LEFT_COL,
  };
}

/**
 * 將 0-based (x, y) 轉換為棋盤儲存格 A1 標記法（例如 (0,0) -> "B2"）。
 */
function toA1(x, y) {
  const colLetter = String.fromCharCode(64 + BOARD_LEFT_COL + x);
  const rowNumber = BOARD_TOP_ROW + y;
  return colLetter + String(rowNumber);
}

/**
 * 初始化或重置練習表的三個分頁（棋盤、單位資料、測資／戰報）。
 * 老師建立範本時請先執行一次本函式。
 */
function initCourseSheets(ss) {
  const book = ss || SpreadsheetApp.getActiveSpreadsheet();
  const boardSheet = ensureSheet_(book, SHEET_NAMES.BOARD);
  const unitsSheet = ensureSheet_(book, SHEET_NAMES.UNITS);
  const reportSheet = ensureSheet_(book, SHEET_NAMES.REPORT);

  setupBoardSheet_(boardSheet);
  setupUnitsSheet_(unitsSheet);
  setupReportSheet_(reportSheet);
  syncDefaultBoardState_(boardSheet, unitsSheet);
  SpreadsheetApp.flush();

  return {
    boardSheet: boardSheet,
    unitsSheet: unitsSheet,
    reportSheet: reportSheet,
  };
}

function ensureSheet_(book, name) {
  let sheet = book.getSheetByName(name);
  if (!sheet) {
    sheet = book.insertSheet(name);
  }
  return sheet;
}

function setupBoardSheet_(sheet) {
  sheet.clear();
  sheet.getRange('A1').setValue('y \\ x').setBackground('#1E293B').setFontColor('#FFFFFF').setFontWeight('bold').setHorizontalAlignment('center');

  const xHeaders = [];
  for (let x = 0; x < BOARD_WIDTH; x += 1) {
    xHeaders.push(x);
  }
  sheet
    .getRange(1, BOARD_LEFT_COL, 1, BOARD_WIDTH)
    .setValues([xHeaders])
    .setBackground('#334155')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold')
    .setHorizontalAlignment('center');

  const yHeaders = [];
  for (let y = 0; y < BOARD_HEIGHT; y += 1) {
    yHeaders.push([y]);
  }
  sheet
    .getRange(BOARD_TOP_ROW, 1, BOARD_HEIGHT, 1)
    .setValues(yHeaders)
    .setBackground('#334155')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold')
    .setHorizontalAlignment('center');

  sheet.getRange(BOARD_TOP_ROW, BOARD_LEFT_COL, BOARD_HEIGHT, BOARD_WIDTH).setHorizontalAlignment('center').setFontWeight('bold');

  sheet.getRange('A9').setValue('圖例說明').setFontWeight('bold');
  sheet.getRange('B9:F9').setValues([['主將 = 玩家單位', '黃巾兵 = 敵方 NPC', '# = 障礙物（不可走）', '★ = 目標格', '空白 = 可通行空地']]);
  sheet.getRange('A10:F10').setValues([['座標換算', 'x 為欄 (0..7)', 'y 為列 (0..5)', 'row = y + 2', 'col = x + 2', '例：(1,2) = C4']]);
}

function setupUnitsSheet_(sheet) {
  sheet.clear();
  sheet
    .getRange(1, 1, 1, UNIT_HEADERS.length)
    .setValues([UNIT_HEADERS])
    .setBackground('#1E293B')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold')
    .setHorizontalAlignment('center');
  sheet.setFrozenRows(1);
}

function setupReportSheet_(sheet) {
  sheet.clear();
  sheet
    .getRange(1, 1, 1, 7)
    .setValues([['戰棋課 測資與戰報中心', '目前單位', '尚未執行', '最近回合', 0, '勝敗狀態', '進行中']])
    .setBackground('#1E293B')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold');

  sheet.getRange(2, 1).setValue('【測資結果】').setFontWeight('bold');
  sheet
    .getRange(3, 1, 1, 7)
    .setValues([['測資編號', '難度', '測資名稱', '結果', '詳細說明', '執行時間', '']])
    .setBackground('#E2E8F0')
    .setFontWeight('bold');

  sheet.getRange(12, 1).setValue('【戰報紀錄】').setFontWeight('bold');
  sheet
    .getRange(13, 1, 1, 7)
    .setValues([['時間', '回合', '事件類型', '單位', '戰報內容', '詳細數值', '']])
    .setBackground('#E2E8F0')
    .setFontWeight('bold');
}

function syncDefaultBoardState_(boardSheet, unitsSheet) {
  const grid = createEmptyBoardGrid_();
  for (let i = 0; i < DEFAULT_OBSTACLES.length; i += 1) {
    const obs = DEFAULT_OBSTACLES[i];
    grid[obs.y][obs.x] = '#';
  }
  grid[DEFAULT_GOAL.y][DEFAULT_GOAL.x] = '★';

  const unitRows = [];
  for (let i = 0; i < DEFAULT_UNITS.length; i += 1) {
    const u = DEFAULT_UNITS[i].slice();
    unitRows.push(u);
    grid[u[4]][u[3]] = u[1];
  }

  boardSheet.getRange(BOARD_TOP_ROW, BOARD_LEFT_COL, BOARD_HEIGHT, BOARD_WIDTH).setValues(grid);
  if (unitsSheet.getLastRow() >= 2) {
    unitsSheet.getRange(2, 1, unitsSheet.getLastRow() - 1, UNIT_HEADERS.length).clearContent();
  }
  unitsSheet.getRange(2, 1, unitRows.length, UNIT_HEADERS.length).setValues(unitRows);
  renderBoardColors(boardSheet);
}

function createEmptyBoardGrid_() {
  const grid = [];
  for (let y = 0; y < BOARD_HEIGHT; y += 1) {
    const row = [];
    for (let x = 0; x < BOARD_WIDTH; x += 1) {
      row.push('');
    }
    grid.push(row);
  }
  return grid;
}

/**
 * 依據棋盤文字自動更新儲存格背景色與文字顏色。
 */
function renderBoardColors(boardSheet) {
  const range = boardSheet.getRange(BOARD_TOP_ROW, BOARD_LEFT_COL, BOARD_HEIGHT, BOARD_WIDTH);
  const grid = range.getValues();
  for (let y = 0; y < BOARD_HEIGHT; y += 1) {
    for (let x = 0; x < BOARD_WIDTH; x += 1) {
      const val = String(grid[y][x] || '').trim();
      let style = BOARD_COLORS.EMPTY;
      if (val === '#') {
        style = BOARD_COLORS.OBSTACLE;
      } else if (val === '★') {
        style = BOARD_COLORS.GOAL;
      } else if (val === '主將') {
        style = BOARD_COLORS.PLAYER;
      } else if (val !== '') {
        style = BOARD_COLORS.NPC;
      }
      boardSheet.getRange(BOARD_TOP_ROW + y, BOARD_LEFT_COL + x).setBackground(style.bg).setFontColor(style.fg);
    }
  }
}

/**
 * 讀取「單位資料」分頁的所有單位物件。
 */
function readUnits_(unitsSheet) {
  const lastRow = unitsSheet.getLastRow();
  if (lastRow < 2) {
    return [];
  }
  const values = unitsSheet.getRange(2, 1, lastRow - 1, UNIT_HEADERS.length).getValues();
  const units = [];
  for (let i = 0; i < values.length; i += 1) {
    const r = values[i];
    if (!r[0]) continue;
    units.push({
      rowIndex: i + 2,
      id: String(r[0]),
      name: String(r[1]),
      faction: String(r[2]),
      x: Number(r[3]),
      y: Number(r[4]),
      hp: Number(r[5]),
      maxHp: Number(r[6]),
      atk: Number(r[7]),
      move: Number(r[8]),
      status: String(r[9] || '存活'),
    });
  }
  return units;
}

function writeUnits_(unitsSheet, units) {
  if (units.length === 0) return;
  const rows = [];
  for (let i = 0; i < units.length; i += 1) {
    const u = units[i];
    rows.push([u.id, u.name, u.faction, u.x, u.y, u.hp, u.maxHp, u.atk, u.move, u.status]);
  }
  unitsSheet.getRange(2, 1, rows.length, UNIT_HEADERS.length).setValues(rows);
}

/**
 * NPC 行動（老師引擎函式）：
 * - 每個存活的 NPC 朝玩家「主將」移動 1 步（曼哈頓距離縮短，避開障礙物與其他單位）
 * - 若距離主將剛好 1 格，則發動普通攻擊
 */
function npcAct(ss) {
  const book = ss || SpreadsheetApp.getActiveSpreadsheet();
  const boardSheet = book.getSheetByName(SHEET_NAMES.BOARD);
  const unitsSheet = book.getSheetByName(SHEET_NAMES.UNITS);
  const units = readUnits_(unitsSheet);
  const grid = boardSheet.getRange(BOARD_TOP_ROW, BOARD_LEFT_COL, BOARD_HEIGHT, BOARD_WIDTH).getValues();

  let hero = null;
  for (let i = 0; i < units.length; i += 1) {
    if (units[i].faction === '玩家' && units[i].status === '存活') {
      hero = units[i];
      break;
    }
  }

  const events = [];
  if (!hero) {
    return events;
  }

  for (let i = 0; i < units.length; i += 1) {
    const npc = units[i];
    if (npc.faction !== 'NPC' || npc.status !== '存活') {
      continue;
    }

    const dist = Math.abs(npc.x - hero.x) + Math.abs(npc.y - hero.y);
    if (dist === 1) {
      hero.hp = Math.max(0, hero.hp - npc.atk);
      if (hero.hp === 0) {
        hero.status = '倒下';
      }
      events.push({
        type: '攻擊',
        unit: npc.name,
        message: npc.name + ' 攻擊了 ' + hero.name + '，造成 ' + npc.atk + ' 點傷害！',
        detail: hero.name + ' HP: ' + hero.hp + '/' + hero.maxHp,
      });
      continue;
    }

    const dirs = [
      { dx: -1, dy: 0 },
      { dx: 1, dy: 0 },
      { dx: 0, dy: -1 },
      { dx: 0, dy: 1 },
    ];
    let bestStep = null;
    let bestDist = dist;

    for (let d = 0; d < dirs.length; d += 1) {
      const nx = npc.x + dirs[d].dx;
      const ny = npc.y + dirs[d].dy;
      if (nx < 0 || nx >= BOARD_WIDTH || ny < 0 || ny >= BOARD_HEIGHT) {
        continue;
      }
      const cell = String(grid[ny][nx] || '').trim();
      if (cell !== '') {
        continue;
      }
      const nextDist = Math.abs(nx - hero.x) + Math.abs(ny - hero.y);
      if (nextDist < bestDist) {
        bestDist = nextDist;
        bestStep = { x: nx, y: ny };
      }
    }

    if (bestStep) {
      grid[npc.y][npc.x] = '';
      npc.x = bestStep.x;
      npc.y = bestStep.y;
      grid[npc.y][npc.x] = npc.name;
      events.push({
        type: '移動',
        unit: npc.name,
        message: npc.name + ' 移動到 (' + npc.x + ', ' + npc.y + ')',
        detail: toA1(npc.x, npc.y),
      });
    } else {
      events.push({
        type: '待機',
        unit: npc.name,
        message: npc.name + ' 原地待機',
        detail: '(' + npc.x + ', ' + npc.y + ')',
      });
    }
  }

  boardSheet.getRange(BOARD_TOP_ROW, BOARD_LEFT_COL, BOARD_HEIGHT, BOARD_WIDTH).setValues(grid);
  writeUnits_(unitsSheet, units);
  renderBoardColors(boardSheet);
  return events;
}

/**
 * 結算一個回合（老師引擎函式）：
 * 1. 更新回合數
 * 2. 判定勝敗條件
 * 3. 執行 NPC 行動並寫入戰報
 */
function resolveRound(ss) {
  const book = ss || SpreadsheetApp.getActiveSpreadsheet();
  if (!book.getSheetByName(SHEET_NAMES.BOARD) || !book.getSheetByName(SHEET_NAMES.UNITS) || !book.getSheetByName(SHEET_NAMES.REPORT)) {
    initCourseSheets(book);
  }

  const boardSheet = book.getSheetByName(SHEET_NAMES.BOARD);
  const unitsSheet = book.getSheetByName(SHEET_NAMES.UNITS);
  const reportSheet = book.getSheetByName(SHEET_NAMES.REPORT);

  const currentRound = Number(reportSheet.getRange('E1').getValue() || 0) + 1;
  reportSheet.getRange('E1').setValue(currentRound);

  renderBoardColors(boardSheet);

  const unitsBefore = readUnits_(unitsSheet);
  const hero = findPlayerUnit_(unitsBefore);
  const npcsAlive = unitsBefore.filter(function (u) {
    return u.faction === 'NPC' && u.status === '存活';
  });

  let outcome = '進行中';
  const roundEvents = [];

  if (hero && hero.x === DEFAULT_GOAL.x && hero.y === DEFAULT_GOAL.y) {
    outcome = '勝利（抵達目標）';
    roundEvents.push({
      type: '結算',
      unit: hero.name,
      message: hero.name + ' 已抵達目標格 ★，主將勝利！',
      detail: '第 ' + currentRound + ' 回合',
    });
  } else if (npcsAlive.length === 0) {
    outcome = '勝利（擊敗全部敵人）';
    roundEvents.push({
      type: '結算',
      unit: hero ? hero.name : '主將',
      message: '場上已無敵方單位，主將勝利！',
      detail: '第 ' + currentRound + ' 回合',
    });
  } else {
    const npcEvents = npcAct(book);
    for (let i = 0; i < npcEvents.length; i += 1) {
      roundEvents.push(npcEvents[i]);
    }
    const unitsAfter = readUnits_(unitsSheet);
    const heroAfter = findPlayerUnit_(unitsAfter);
    if (!heroAfter || heroAfter.status !== '存活' || heroAfter.hp <= 0) {
      outcome = '戰敗';
      roundEvents.push({
        type: '結算',
        unit: '系統',
        message: '主將 HP 歸零，本局戰敗。',
        detail: '第 ' + currentRound + ' 回合',
      });
    }
  }

  if (roundEvents.length === 0) {
    roundEvents.push({
      type: '結算',
      unit: '系統',
      message: '第 ' + currentRound + ' 回合結束',
      detail: outcome,
    });
  }

  reportSheet.getRange('G1').setValue(outcome);
  appendBattleLogs_(reportSheet, currentRound, roundEvents);
  SpreadsheetApp.flush();

  return {
    round: currentRound,
    status: outcome,
    events: roundEvents,
  };
}

/**
 * 供學生「結束回合」按鈕呼叫的引擎入口。
 */
function engineEndTurn(ss) {
  return resolveRound(ss);
}

function findPlayerUnit_(units) {
  for (let i = 0; i < units.length; i += 1) {
    if (units[i].faction === '玩家') {
      return units[i];
    }
  }
  return null;
}

function appendBattleLogs_(reportSheet, roundNumber, events) {
  const nowStr = new Date().toISOString();
  const startRow = Math.max(14, reportSheet.getLastRow() + 1);
  const rows = [];
  for (let i = 0; i < events.length; i += 1) {
    const ev = events[i];
    rows.push([nowStr, roundNumber, ev.type, ev.unit, ev.message, ev.detail, '']);
  }
  if (rows.length > 0) {
    reportSheet.getRange(startRow, 1, rows.length, 7).setValues(rows);
  }
}

/**
 * 將測資結果寫入「測資／戰報」分頁（保留下方戰報紀錄）。
 */
function writeTestReport_(ss, unitId, results) {
  const reportSheet = ensureSheet_(ss, SHEET_NAMES.REPORT);
  if (reportSheet.getLastRow() < 13) {
    setupReportSheet_(reportSheet);
  }
  reportSheet.getRange('C1').setValue(unitId);

  // 清空第 4..10 列舊測資列
  reportSheet.getRange(4, 1, 7, 7).clearContent();

  const nowStr = new Date().toISOString();
  const rows = [];
  let passedCount = 0;
  const failedIds = [];
  for (let i = 0; i < results.length; i += 1) {
    const item = results[i];
    if (item.passed) {
      passedCount += 1;
    } else {
      failedIds.push(item.id);
    }
    rows.push([
      item.id,
      item.tier,
      item.name,
      item.passed ? '通過' : '未通過',
      item.message,
      nowStr,
      '',
    ]);
  }

  if (unitId !== 'all' && results.length <= 7) {
    if (rows.length > 0) {
      reportSheet.getRange(4, 1, rows.length, 7).setValues(rows);
    }
    return;
  }

  // runTests('all') 或超過 7 筆測資：摘要寫在第 4 列，完整明細寫入「測資總表」分頁，避免覆寫第 12 列起【戰報紀錄】
  const summaryDetail =
    failedIds.length === 0
      ? '全部通過！完整明細請見「測資總表」分頁'
      : '未通過：' + failedIds.join(', ') + '（完整明細請見「測資總表」分頁）';
  reportSheet
    .getRange(4, 1, 1, 7)
    .setValues([['ALL', '總結', '全部測資（U1–U10）', passedCount + '/' + results.length + ' 通過', summaryDetail, nowStr, '']]);

  const summarySheet = ensureSheet_(ss, '測資總表');
  summarySheet.clear();
  summarySheet
    .getRange(1, 1, 1, 7)
    .setValues([['測資編號', '難度', '測資名稱', '結果', '詳細說明', '執行時間', '']])
    .setBackground('#E2E8F0')
    .setFontWeight('bold');
  if (rows.length > 0) {
    summarySheet.getRange(2, 1, rows.length, 7).setValues(rows);
  }
}

/**
 * 老師或學生快速建立單一情境用（主要供測資呼叫）。
 */
function setupScenario_(ss, scenario) {
  const book = ss || SpreadsheetApp.getActiveSpreadsheet();
  const boardSheet = ensureSheet_(book, SHEET_NAMES.BOARD);
  const unitsSheet = ensureSheet_(book, SHEET_NAMES.UNITS);
  if (!book.getSheetByName(SHEET_NAMES.REPORT)) {
    setupReportSheet_(ensureSheet_(book, SHEET_NAMES.REPORT));
  }

  setupBoardSheet_(boardSheet);
  setupUnitsSheet_(unitsSheet);

  const grid = createEmptyBoardGrid_();
  const obstacles = scenario.obstacles || [];
  for (let i = 0; i < obstacles.length; i += 1) {
    grid[obstacles[i].y][obstacles[i].x] = '#';
  }
  if (scenario.goal) {
    grid[scenario.goal.y][scenario.goal.x] = '★';
  }

  const units = scenario.units || [];
  const unitRows = [];
  for (let i = 0; i < units.length; i += 1) {
    const u = units[i];
    unitRows.push([
      u.id,
      u.name,
      u.faction,
      u.x,
      u.y,
      u.hp !== undefined ? u.hp : 20,
      u.maxHp !== undefined ? u.maxHp : 20,
      u.atk !== undefined ? u.atk : 6,
      u.move !== undefined ? u.move : 2,
      u.status || '存活',
    ]);
    grid[u.y][u.x] = u.name;
  }

  boardSheet.getRange(BOARD_TOP_ROW, BOARD_LEFT_COL, BOARD_HEIGHT, BOARD_WIDTH).setValues(grid);
  if (unitRows.length > 0) {
    unitsSheet.getRange(2, 1, unitRows.length, UNIT_HEADERS.length).setValues(unitRows);
  }
  renderBoardColors(boardSheet);
}

/**
 * 選單捷徑函式（供自訂選單呼叫各單位測資）。
 */
function runTestsU01() {
  return runTests('u01');
}

function runTestsU02() {
  return runTests('u02');
}

function runTestsU03() {
  return runTests('u03');
}

function runTestsU04() {
  return runTests('u04');
}

function runTestsU05() {
  return runTests('u05');
}

function runTestsU06() {
  return runTests('u06');
}

function runTestsU07() {
  return runTests('u07');
}

function runTestsU08() {
  return runTests('u08');
}

function runTestsU09() {
  return runTests('u09');
}

function runTestsU10() {
  return runTests('u10');
}

function runAllTests() {
  return runTests('all');
}

function resetPracticeBoard() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  initCourseSheets(ss);
  return true;
}
