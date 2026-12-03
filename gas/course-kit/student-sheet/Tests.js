/**
 * 個人練習表 — 測資系統（runTests）
 *
 * 使用方式：
 * - runTests('u01') 執行單位 1 測資
 * - runTests('u02') 執行單位 2 測資
 * - runTests('u03') 執行單位 3 測資
 * - runTests('u04') 執行單位 4 測資
 * - runTests('all') 執行全部單位測資
 *
 * 執行結果會寫入「測資／戰報」分頁，方便學生得到即時中文回饋。
 */

function runTests(unitId, ss) {
  const book = ss || SpreadsheetApp.getActiveSpreadsheet();
  const targetUnit = (unitId || 'all').toLowerCase();

  if (!book.getSheetByName(SHEET_NAMES.REPORT)) {
    setupReportSheet_(ensureSheet_(book, SHEET_NAMES.REPORT));
  }

  const runners = {
    u01: runUnit01Tests_,
    u02: runUnit02Tests_,
    u03: runUnit03Tests_,
    u04: runUnit04Tests_,
  };

  let cases = [];
  if (targetUnit === 'all') {
    const order = ['u01', 'u02', 'u03', 'u04'];
    for (let i = 0; i < order.length; i += 1) {
      const part = runners[order[i]](book);
      for (let j = 0; j < part.length; j += 1) {
        cases.push(part[j]);
      }
    }
  } else if (runners[targetUnit]) {
    cases = runners[targetUnit](book);
  } else {
    throw new Error('未知的單位代號：' + String(unitId) + '（請輸入 u01、u02、u03、u04 或 all）');
  }

  writeTestReport_(book, targetUnit, cases);
  SpreadsheetApp.flush();

  let passedCount = 0;
  for (let i = 0; i < cases.length; i += 1) {
    if (cases[i].passed) {
      passedCount += 1;
    }
  }

  const summary = {
    unitId: targetUnit,
    passedCount: passedCount,
    totalCount: cases.length,
    allPassed: cases.length > 0 && passedCount === cases.length,
    cases: cases,
  };

  Logger.log('[' + targetUnit + '] 測資結果：' + passedCount + '/' + cases.length + ' 通過');
  return summary;
}

function makeTestResult_(id, tier, name, passed, message) {
  return {
    id: id,
    tier: tier,
    name: name,
    passed: Boolean(passed),
    message: message,
  };
}

// ==========================================
// 單位 1 測資：第一個 function 與 Logger
// ==========================================
function runUnit01Tests_(_book) {
  const results = [];

  // basic: 函式存在且 Logger.log 印出「主將已就緒！」
  if (typeof helloHero !== 'function') {
    results.push(makeTestResult_('u01-basic', 'basic', '宣告 helloHero 函式並使用 Logger.log', false, '找不到 helloHero() 函式'));
    results.push(makeTestResult_('u01-normal', 'normal', 'helloHero() 回傳正確文字「主將已就緒！」', false, '找不到 helloHero() 函式'));
    return results;
  }

  Logger.clear();
  let returnVal;
  let errMsg = '';
  try {
    returnVal = helloHero();
  } catch (err) {
    errMsg = String(err);
  }
  const logText = Logger.getLog();

  if (errMsg) {
    results.push(makeTestResult_('u01-basic', 'basic', '宣告 helloHero 函式並使用 Logger.log', false, '執行發生錯誤：' + errMsg));
    results.push(makeTestResult_('u01-normal', 'normal', 'helloHero() 回傳正確文字「主將已就緒！」', false, '執行發生錯誤：' + errMsg));
    return results;
  }

  const hasLog = logText.indexOf('主將已就緒！') !== -1;
  results.push(
    makeTestResult_(
      'u01-basic',
      'basic',
      '宣告 helloHero 函式並使用 Logger.log',
      hasLog,
      hasLog ? 'Logger 已成功紀錄「主將已就緒！」' : 'Logger.getLog() 尚未包含「主將已就緒！」，實際內容：' + (logText || '（空白）')
    )
  );

  const hasReturn = returnVal === '主將已就緒！';
  results.push(
    makeTestResult_(
      'u01-normal',
      'normal',
      'helloHero() 回傳正確文字「主將已就緒！」',
      hasReturn,
      hasReturn ? '回傳值正確' : '預期回傳「主將已就緒！」，實際回傳：' + String(returnVal)
    )
  );

  return results;
}

// ==========================================
// 單位 2 測資：onOpen 自訂選單與 endTurn
// ==========================================
function runUnit02Tests_(book) {
  const results = [];

  if (typeof onOpen !== 'function') {
    results.push(makeTestResult_('u02-basic', 'basic', 'onOpen 建立「戰棋選單」與「結束回合」項目', false, '找不到 onOpen() 函式'));
  } else {
    let openErr = '';
    try {
      onOpen();
    } catch (err) {
      openErr = String(err);
    }

    if (openErr) {
      results.push(makeTestResult_('u02-basic', 'basic', 'onOpen 建立「戰棋選單」與「結束回合」項目', false, '執行 onOpen() 發生錯誤：' + openErr));
    } else if (typeof SpreadsheetApp.__getMenus === 'function') {
      // 本機模擬環境可直接檢查建立的選單物件
      const menus = SpreadsheetApp.__getMenus();
      const matched = menus.some(function (m) {
        return (
          m.addedToUi &&
          m.caption === '戰棋選單' &&
          m.items.some(function (it) {
            return it.caption === '結束回合' && it.functionName === 'endTurn';
          })
        );
      });
      results.push(
        makeTestResult_(
          'u02-basic',
          'basic',
          'onOpen 建立「戰棋選單」與「結束回合」項目',
          matched,
          matched ? '已成功註冊「戰棋選單」→「結束回合 (endTurn)」' : '尚未建立包含「結束回合」→「endTurn」的「戰棋選單」並呼叫 addToUi()'
        )
      );
    } else {
      // 真實 GAS 環境下確認執行成功且程式碼含關鍵呼叫
      const src = onOpen.toString();
      const hasCalls =
        src.indexOf('createMenu') !== -1 &&
        src.indexOf('戰棋選單') !== -1 &&
        src.indexOf('結束回合') !== -1 &&
        src.indexOf('endTurn') !== -1 &&
        src.indexOf('addToUi') !== -1;
      results.push(
        makeTestResult_(
          'u02-basic',
          'basic',
          'onOpen 建立「戰棋選單」與「結束回合」項目',
          hasCalls,
          hasCalls ? 'onOpen() 執行成功並包含完整選單呼叫' : '請確認 onOpen() 有呼叫 createMenu("戰棋選單")、addItem("結束回合", "endTurn") 與 addToUi()'
        )
      );
    }
  }

  // normal: 呼叫 endTurn() 能推進回合數並寫入戰報
  if (typeof endTurn !== 'function') {
    results.push(makeTestResult_('u02-normal', 'normal', 'endTurn() 觸發回合結算', false, '找不到 endTurn() 函式'));
  } else {
    setupScenario_(book, {
      obstacles: DEFAULT_OBSTACLES,
      goal: DEFAULT_GOAL,
      units: [
        { id: 'hero-01', name: '主將', faction: '玩家', x: 1, y: 2, hp: 20, maxHp: 20, atk: 6, move: 2 },
        { id: 'slime-01', name: '黃巾兵', faction: 'NPC', x: 5, y: 2, hp: 10, maxHp: 10, atk: 3, move: 1 },
      ],
    });
    const reportSheet = book.getSheetByName(SHEET_NAMES.REPORT);
    const roundBefore = Number(reportSheet.getRange('E1').getValue() || 0);
    let endErr = '';
    try {
      endTurn();
    } catch (err) {
      endErr = String(err);
    }
    const roundAfter = Number(reportSheet.getRange('E1').getValue() || 0);
    const ok = !endErr && roundAfter === roundBefore + 1;
    results.push(
      makeTestResult_(
        'u02-normal',
        'normal',
        'endTurn() 觸發回合結算',
        ok,
        endErr ? '執行錯誤：' + endErr : ok ? '回合數已從 ' + roundBefore + ' 推進至 ' + roundAfter : 'endTurn() 未呼叫 engineEndTurn() 推進回合數'
      )
    );
    syncDefaultBoardState_(book.getSheetByName(SHEET_NAMES.BOARD), book.getSheetByName(SHEET_NAMES.UNITS));
  }

  return results;
}

// ==========================================
// 單位 3 測資：getRange / getValue / setValue 向右移動
// ==========================================
function runUnit03Tests_(book) {
  const results = [];
  if (typeof moveHeroRight !== 'function') {
    results.push(makeTestResult_('u03-basic', 'basic', '從 (1, 2) 向右移動一格至 (2, 2)', false, '找不到 moveHeroRight 函式'));
    return results;
  }

  const cases = [
    { id: 'u03-basic', tier: 'basic', name: '從 (1, 2) 向右移動一格至 (2, 2)', startX: 1, startY: 2, steps: 1 },
    { id: 'u03-normal', tier: 'normal', name: '從左上角 (0, 0) 向右移動至 (1, 0)', startX: 0, startY: 0, steps: 1 },
    { id: 'u03-hard', tier: 'hard', name: '連續呼叫兩次向右移動，從 (2, 4) 走到 (4, 4)', startX: 2, startY: 4, steps: 2 },
  ];

  for (let i = 0; i < cases.length; i += 1) {
    const tc = cases[i];
    setupScenario_(book, {
      obstacles: [],
      goal: { x: 7, y: 5 },
      units: [{ id: 'hero-01', name: '主將', faction: '玩家', x: tc.startX, y: tc.startY }],
    });

    let errMsg = '';
    try {
      for (let s = 0; s < tc.steps; s += 1) {
        moveHeroRight(book);
      }
    } catch (err) {
      errMsg = String(err);
    }

    if (errMsg) {
      results.push(makeTestResult_(tc.id, tc.tier, tc.name, false, '執行錯誤：' + errMsg));
      continue;
    }

    const board = book.getSheetByName(SHEET_NAMES.BOARD);
    const units = book.getSheetByName(SHEET_NAMES.UNITS);
    const expectedX = tc.startX + tc.steps;
    const oldCell = board.getRange(tc.startY + BOARD_TOP_ROW, tc.startX + BOARD_LEFT_COL).getValue();
    const newCell = board.getRange(tc.startY + BOARD_TOP_ROW, expectedX + BOARD_LEFT_COL).getValue();
    const savedX = units.getRange('D2').getValue();
    const savedY = units.getRange('E2').getValue();

    const passed = oldCell === '' && newCell === '主將' && Number(savedX) === expectedX && Number(savedY) === tc.startY;
    results.push(
      makeTestResult_(
        tc.id,
        tc.tier,
        tc.name,
        passed,
        passed
          ? '主將已正確移動到 (' + expectedX + ', ' + tc.startY + ')'
          : '移動結果不符：原格="' + oldCell + '"，新格="' + newCell + '"，單位資料=(' + savedX + ', ' + savedY + ')'
      )
    );
  }

  syncDefaultBoardState_(book.getSheetByName(SHEET_NAMES.BOARD), book.getSheetByName(SHEET_NAMES.UNITS));
  return results;
}

// ==========================================
// 單位 4 測資：getRange / getValue / setValue 依位移移動並檢查目標格
// ==========================================
function runUnit04Tests_(book) {
  const results = [];
  if (typeof moveHeroBy !== 'function') {
    results.push(makeTestResult_('u04-basic', 'basic', '向下移動一格至空地回傳 false', false, '找不到 moveHeroBy 函式'));
    return results;
  }

  // basic: (1, 1) + (0, 1) -> (1, 2), not goal
  results.push(
    runSingleUnit04Case_(book, {
      id: 'u04-basic',
      tier: 'basic',
      name: '向下移動一格至空地回傳 false',
      start: { x: 1, y: 1 },
      goal: { x: 6, y: 2 },
      moves: [{ dx: 0, dy: 1, expectGoal: false }],
      expectFinal: { x: 1, y: 2 },
    })
  );

  // normal: (3, 3) + (1, -1) -> (4, 2) hits goal ★
  results.push(
    runSingleUnit04Case_(book, {
      id: 'u04-normal',
      tier: 'normal',
      name: '斜向移動並踩上目標格 ★ 回傳 true',
      start: { x: 3, y: 3 },
      goal: { x: 4, y: 2 },
      moves: [{ dx: 1, dy: -1, expectGoal: true }],
      expectFinal: { x: 4, y: 2 },
    })
  );

  // hard: two moves to reach goal ★
  results.push(
    runSingleUnit04Case_(book, {
      id: 'u04-hard',
      tier: 'hard',
      name: '連續兩次移動抵達目標格 ★',
      start: { x: 1, y: 1 },
      goal: { x: 3, y: 2 },
      moves: [
        { dx: 1, dy: 0, expectGoal: false },
        { dx: 1, dy: 1, expectGoal: true },
      ],
      expectFinal: { x: 3, y: 2 },
    })
  );

  syncDefaultBoardState_(book.getSheetByName(SHEET_NAMES.BOARD), book.getSheetByName(SHEET_NAMES.UNITS));
  return results;
}

function runSingleUnit04Case_(book, tc) {
  setupScenario_(book, {
    obstacles: [],
    goal: tc.goal,
    units: [{ id: 'hero-01', name: '主將', faction: '玩家', x: tc.start.x, y: tc.start.y }],
  });

  let lastReturn = null;
  for (let m = 0; m < tc.moves.length; m += 1) {
    const step = tc.moves[m];
    try {
      lastReturn = moveHeroBy(step.dx, step.dy, book);
    } catch (err) {
      return makeTestResult_(tc.id, tc.tier, tc.name, false, '執行錯誤：' + String(err));
    }
    if (lastReturn !== step.expectGoal) {
      return makeTestResult_(
        tc.id,
        tc.tier,
        tc.name,
        false,
        '第 ' + (m + 1) + ' 步回傳值錯誤：預期 ' + String(step.expectGoal) + '，實際 ' + String(lastReturn)
      );
    }
  }

  const board = book.getSheetByName(SHEET_NAMES.BOARD);
  const units = book.getSheetByName(SHEET_NAMES.UNITS);
  const startCell = board.getRange(tc.start.y + BOARD_TOP_ROW, tc.start.x + BOARD_LEFT_COL).getValue();
  const finalCell = board.getRange(tc.expectFinal.y + BOARD_TOP_ROW, tc.expectFinal.x + BOARD_LEFT_COL).getValue();
  const savedX = Number(units.getRange('D2').getValue());
  const savedY = Number(units.getRange('E2').getValue());

  const passed = startCell === '' && finalCell === '主將' && savedX === tc.expectFinal.x && savedY === tc.expectFinal.y;
  return makeTestResult_(
    tc.id,
    tc.tier,
    tc.name,
    passed,
    passed
      ? '已正確移動至 (' + tc.expectFinal.x + ', ' + tc.expectFinal.y + ') 且回傳值正確'
      : '座標或棋盤格不符：原格="' + startCell + '"，終點格="' + finalCell + '"，單位資料=(' + savedX + ', ' + savedY + ')'
  );
}
