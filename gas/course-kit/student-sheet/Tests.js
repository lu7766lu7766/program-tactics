/**
 * 個人練習表 — 測資系統（runTests）
 *
 * 使用方式：
 * - runTests('u01') ～ runTests('u10') 執行指定單位測資
 * - runTests('all') 執行全部 10 個單位測資（共 28 題）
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
    u05: runUnit05Tests_,
    u06: runUnit06Tests_,
    u07: runUnit07Tests_,
    u08: runUnit08Tests_,
    u09: runUnit09Tests_,
    u10: runUnit10Tests_,
  };

  let cases = [];
  if (targetUnit === 'all') {
    const order = ['u01', 'u02', 'u03', 'u04', 'u05', 'u06', 'u07', 'u08', 'u09', 'u10'];
    for (let i = 0; i < order.length; i += 1) {
      const part = runners[order[i]](book);
      for (let j = 0; j < part.length; j += 1) {
        cases.push(part[j]);
      }
    }
  } else if (runners[targetUnit]) {
    cases = runners[targetUnit](book);
  } else {
    throw new Error('未知的單位代號：' + String(unitId) + '（請輸入 u01～u10 或 all）');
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

// ==========================================
// 單位 5 測資：邊界、障礙與佔據檢查（safeMoveHero）
// ==========================================
function runUnit05Tests_(book) {
  const results = [];
  if (typeof safeMoveHero !== 'function') {
    results.push(makeTestResult_('u05-basic', 'basic', '合法空地移動回傳 true 且座標更新', false, '找不到 safeMoveHero 函式'));
    results.push(makeTestResult_('u05-normal', 'normal', '撞障礙 # 回傳 false 且原格與座標不變', false, '找不到 safeMoveHero 函式'));
    results.push(makeTestResult_('u05-hard', 'hard', '越界與撞敵人皆回傳 false 且不覆蓋棋盤', false, '找不到 safeMoveHero 函式'));
    return results;
  }

  // basic: 合法空地移動 (1, 2) -> (2, 2) 與走上目標格 ★
  setupScenario_(book, {
    obstacles: DEFAULT_OBSTACLES,
    goal: DEFAULT_GOAL,
    units: [{ id: 'hero-01', name: '主將', faction: '玩家', x: 1, y: 2 }],
  });
  let basicErr = '';
  let basicRet = null;
  let goalRet = null;
  let goalOk = false;
  try {
    basicRet = safeMoveHero(1, 0, book);
  } catch (err) {
    basicErr = String(err);
  }
  const board5 = book.getSheetByName(SHEET_NAMES.BOARD);
  const units5 = book.getSheetByName(SHEET_NAMES.UNITS);
  const emptyMoveOk =
    !basicErr &&
    basicRet === true &&
    board5.getRange(2 + BOARD_TOP_ROW, 1 + BOARD_LEFT_COL).getValue() === '' &&
    board5.getRange(2 + BOARD_TOP_ROW, 2 + BOARD_LEFT_COL).getValue() === '主將' &&
    Number(units5.getRange('D2').getValue()) === 2 &&
    Number(units5.getRange('E2').getValue()) === 2;

  if (emptyMoveOk) {
    setupScenario_(book, {
      obstacles: [],
      goal: { x: 6, y: 2 },
      units: [{ id: 'hero-01', name: '主將', faction: '玩家', x: 5, y: 2 }],
    });
    try {
      goalRet = safeMoveHero(1, 0, book);
      goalOk =
        goalRet === true &&
        board5.getRange(2 + BOARD_TOP_ROW, 5 + BOARD_LEFT_COL).getValue() === '' &&
        board5.getRange(2 + BOARD_TOP_ROW, 6 + BOARD_LEFT_COL).getValue() === '主將' &&
        Number(units5.getRange('D2').getValue()) === 6 &&
        Number(units5.getRange('E2').getValue()) === 2;
    } catch (err) {
      basicErr = String(err);
      goalOk = false;
    }
  }

  const basicOk = emptyMoveOk && goalOk;
  results.push(
    makeTestResult_(
      'u05-basic',
      'basic',
      '合法空地移動與走上 ★ 回傳 true 且座標更新',
      basicOk,
      basicErr
        ? '執行錯誤：' + basicErr
        : basicOk
          ? '成功移動至空地 (2, 2) 並可走上 ★ 目標格，回傳 true'
          : !emptyMoveOk
            ? '空地移動結果或座標不符，回傳值=' + String(basicRet)
            : '走上目標格 ★ 失敗（應回傳 true 並更新座標），回傳值=' + String(goalRet)
    )
  );

  // normal: 撞障礙 '#' (2, 2) + (1, 0) -> (3, 2) 為 '#'
  setupScenario_(book, {
    obstacles: [{ x: 3, y: 2 }],
    goal: DEFAULT_GOAL,
    units: [{ id: 'hero-01', name: '主將', faction: '玩家', x: 2, y: 2 }],
  });
  let normalErr = '';
  let normalRet = null;
  try {
    normalRet = safeMoveHero(1, 0, book);
  } catch (err) {
    normalErr = String(err);
  }
  const normalOk =
    !normalErr &&
    normalRet === false &&
    board5.getRange(2 + BOARD_TOP_ROW, 2 + BOARD_LEFT_COL).getValue() === '主將' &&
    board5.getRange(2 + BOARD_TOP_ROW, 3 + BOARD_LEFT_COL).getValue() === '#' &&
    Number(units5.getRange('D2').getValue()) === 2 &&
    Number(units5.getRange('E2').getValue()) === 2;
  results.push(
    makeTestResult_(
      'u05-normal',
      'normal',
      '撞障礙 # 回傳 false 且原格與座標不變',
      normalOk,
      normalErr ? '執行錯誤：' + normalErr : normalOk ? '已正確擋下撞牆移動' : '撞牆時不應移動或回傳 true，回傳值=' + String(normalRet)
    )
  );

  // hard: 越界 (x < 0 / y >= 6) 與撞敵人 '黃巾兵'
  let hardOk = true;
  let hardMsg = '越界與撞敵人皆正確阻擋';

  setupScenario_(book, {
    obstacles: [],
    goal: DEFAULT_GOAL,
    units: [{ id: 'hero-01', name: '主將', faction: '玩家', x: 0, y: 5 }],
  });
  try {
    const rLeft = safeMoveHero(-1, 0, book);
    const rDown = safeMoveHero(0, 1, book);
    if (
      rLeft !== false ||
      rDown !== false ||
      board5.getRange(5 + BOARD_TOP_ROW, 0 + BOARD_LEFT_COL).getValue() !== '主將' ||
      Number(units5.getRange('D2').getValue()) !== 0 ||
      Number(units5.getRange('E2').getValue()) !== 5
    ) {
      hardOk = false;
      hardMsg = '越界移動未正確阻擋（rLeft=' + String(rLeft) + ', rDown=' + String(rDown) + '）';
    }
  } catch (err) {
    hardOk = false;
    hardMsg = '越界檢查發生錯誤：' + String(err);
  }

  if (hardOk) {
    setupScenario_(book, {
      obstacles: [],
      goal: DEFAULT_GOAL,
      units: [
        { id: 'hero-01', name: '主將', faction: '玩家', x: 4, y: 2 },
        { id: 'slime-01', name: '黃巾兵', faction: 'NPC', x: 5, y: 2 },
      ],
    });
    try {
      const rEnemy = safeMoveHero(1, 0, book);
      if (
        rEnemy !== false ||
        board5.getRange(2 + BOARD_TOP_ROW, 4 + BOARD_LEFT_COL).getValue() !== '主將' ||
        board5.getRange(2 + BOARD_TOP_ROW, 5 + BOARD_LEFT_COL).getValue() !== '黃巾兵' ||
        Number(units5.getRange('D2').getValue()) !== 4 ||
        Number(units5.getRange('E2').getValue()) !== 2
      ) {
        hardOk = false;
        hardMsg = '撞到敵人時未正確阻擋或覆蓋了棋盤（回傳值=' + String(rEnemy) + '）';
      }
    } catch (err) {
      hardOk = false;
      hardMsg = '敵人佔據檢查發生錯誤：' + String(err);
    }
  }

  results.push(makeTestResult_('u05-hard', 'hard', '越界與撞敵人皆回傳 false 且不覆蓋棋盤', hardOk, hardMsg));
  syncDefaultBoardState_(board5, units5);
  return results;
}

// ==========================================
// 單位 6 測資：曼哈頓距離與近戰攻擊結算（attackAdjacent）
// ==========================================
function runUnit06Tests_(book) {
  const results = [];
  if (typeof attackAdjacent !== 'function') {
    results.push(makeTestResult_('u06-basic', 'basic', '距離 1 攻擊存活黃巾兵並扣血', false, '找不到 attackAdjacent 函式'));
    results.push(makeTestResult_('u06-normal', 'normal', '距離大於 1 揮空且敵血不變', false, '找不到 attackAdjacent 函式'));
    results.push(makeTestResult_('u06-hard', 'hard', '最後一擊歸零清格，且再攻已倒下目標回傳 hit=false', false, '找不到 attackAdjacent 函式'));
    return results;
  }

  const board6 = book.getSheetByName(SHEET_NAMES.BOARD);
  const units6 = book.getSheetByName(SHEET_NAMES.UNITS);

  // basic: 距離 1 攻擊存活黃巾兵
  setupScenario_(book, {
    obstacles: [],
    goal: DEFAULT_GOAL,
    units: [
      { id: 'hero-01', name: '主將', faction: '玩家', x: 4, y: 2, hp: 20, maxHp: 20, atk: 6 },
      { id: 'slime-01', name: '黃巾兵', faction: 'NPC', x: 5, y: 2, hp: 10, maxHp: 10, atk: 3, status: '存活' },
    ],
  });
  let basicOk = false;
  let basicMsg = '';
  try {
    const res = attackAdjacent(book);
    const hpAfter = Number(units6.getRange('F3').getValue());
    const statusAfter = String(units6.getRange('J3').getValue());
    basicOk = Boolean(res && res.hit === true && res.damage === 6 && res.defeated === false && hpAfter === 4 && statusAfter === '存活');
    basicMsg = basicOk ? '相鄰攻擊命中，黃巾兵剩餘 HP 4' : '攻擊結果或數值不符：' + JSON.stringify(res) + ' / HP=' + hpAfter;
  } catch (err) {
    basicMsg = '執行錯誤：' + String(err);
  }
  results.push(makeTestResult_('u06-basic', 'basic', '距離 1 攻擊存活黃巾兵並扣血', basicOk, basicMsg));

  // normal: 距離 > 1 揮空
  setupScenario_(book, {
    obstacles: [],
    goal: DEFAULT_GOAL,
    units: [
      { id: 'hero-01', name: '主將', faction: '玩家', x: 1, y: 2, hp: 20, maxHp: 20, atk: 6 },
      { id: 'slime-01', name: '黃巾兵', faction: 'NPC', x: 5, y: 2, hp: 10, maxHp: 10, atk: 3, status: '存活' },
    ],
  });
  let normalOk = false;
  let normalMsg = '';
  try {
    const res = attackAdjacent(book);
    const hpAfter = Number(units6.getRange('F3').getValue());
    normalOk = Boolean(res && res.hit === false && res.damage === 0 && res.defeated === false && hpAfter === 10);
    normalMsg = normalOk ? '距離過遠已正確揮空' : '距離 > 1 時不應命中：' + JSON.stringify(res) + ' / HP=' + hpAfter;
  } catch (err) {
    normalMsg = '執行錯誤：' + String(err);
  }
  results.push(makeTestResult_('u06-normal', 'normal', '距離大於 1 揮空且敵血不變', normalOk, normalMsg));

  // hard: 最後一擊歸零（不負）、J3='倒下'、清棋盤，再攻已倒下目標回傳 hit=false
  setupScenario_(book, {
    obstacles: [],
    goal: DEFAULT_GOAL,
    units: [
      { id: 'hero-01', name: '主將', faction: '玩家', x: 4, y: 2, hp: 20, maxHp: 20, atk: 6 },
      { id: 'slime-01', name: '黃巾兵', faction: 'NPC', x: 5, y: 2, hp: 4, maxHp: 10, atk: 3, status: '存活' },
    ],
  });
  let hardOk = false;
  let hardMsg = '';
  try {
    const first = attackAdjacent(book);
    const hp1 = Number(units6.getRange('F3').getValue());
    const status1 = String(units6.getRange('J3').getValue());
    const cell1 = board6.getRange(2 + BOARD_TOP_ROW, 5 + BOARD_LEFT_COL).getValue();

    const second = attackAdjacent(book);
    const hp2 = Number(units6.getRange('F3').getValue());
    const status2 = String(units6.getRange('J3').getValue());

    hardOk = Boolean(
      first &&
        first.hit === true &&
        first.damage === 6 &&
        first.defeated === true &&
        hp1 === 0 &&
        status1 === '倒下' &&
        cell1 === '' &&
        second &&
        second.hit === false &&
        second.damage === 0 &&
        second.defeated === false &&
        hp2 === 0 &&
        status2 === '倒下'
    );
    hardMsg = hardOk
      ? '最後一擊歸零且已正確清理棋盤與防止重複鞭屍'
      : '結算不符：first=' + JSON.stringify(first) + ', second=' + JSON.stringify(second) + ', cell="' + cell1 + '"';
  } catch (err) {
    hardMsg = '執行錯誤：' + String(err);
  }
  results.push(makeTestResult_('u06-hard', 'hard', '最後一擊歸零清格，且再攻已倒下目標回傳 hit=false', hardOk, hardMsg));

  syncDefaultBoardState_(board6, units6);
  return results;
}

// ==========================================
// 單位 7 測資：陣列批次讀寫與迴圈範圍攻擊（resolveAreaAttack）
// ==========================================
function runUnit07Tests_(book) {
  const results = [];
  if (typeof resolveAreaAttack !== 'function') {
    results.push(makeTestResult_('u07-basic', 'basic', '射程內 1 敵命中、射程外 1 敵無傷，回傳 1', false, '找不到 resolveAreaAttack 函式'));
    results.push(makeTestResult_('u07-normal', 'normal', '射程內 2 敵同時受創並處理擊倒清格，回傳 2', false, '找不到 resolveAreaAttack 函式'));
    results.push(makeTestResult_('u07-hard', 'hard', '已倒下敵人不重複計算，射程全空回傳 0', false, '找不到 resolveAreaAttack 函式'));
    return results;
  }

  const board7 = book.getSheetByName(SHEET_NAMES.BOARD);
  const units7 = book.getSheetByName(SHEET_NAMES.UNITS);

  // basic: 射程內 1 敵、射程外 1 敵
  setupScenario_(book, {
    obstacles: [],
    goal: DEFAULT_GOAL,
    units: [
      { id: 'hero-01', name: '主將', faction: '玩家', x: 2, y: 2, hp: 20, maxHp: 20, atk: 6 },
      { id: 'slime-01', name: '黃巾兵甲', faction: 'NPC', x: 3, y: 3, hp: 10, maxHp: 10, atk: 3, status: '存活' },
      { id: 'slime-02', name: '黃巾兵乙', faction: 'NPC', x: 6, y: 2, hp: 10, maxHp: 10, atk: 3, status: '存活' },
    ],
  });
  let basicOk = false;
  let basicMsg = '';
  try {
    const count = resolveAreaAttack(book);
    const hp1 = Number(units7.getRange('F3').getValue());
    const hp2 = Number(units7.getRange('F4').getValue());
    basicOk = count === 1 && hp1 === 4 && hp2 === 10;
    basicMsg = basicOk ? '範圍內 1 敵扣血、範圍外無傷' : '結果不符：count=' + String(count) + ', hp1=' + hp1 + ', hp2=' + hp2;
  } catch (err) {
    basicMsg = '執行錯誤：' + String(err);
  }
  results.push(makeTestResult_('u07-basic', 'basic', '射程內 1 敵命中、射程外 1 敵無傷，回傳 1', basicOk, basicMsg));

  // normal: 射程內 2 敵同時受創，其中 1 敵歸零倒下並清空棋盤
  setupScenario_(book, {
    obstacles: [],
    goal: DEFAULT_GOAL,
    units: [
      { id: 'hero-01', name: '主將', faction: '玩家', x: 2, y: 2, hp: 20, maxHp: 20, atk: 6 },
      { id: 'slime-01', name: '黃巾兵甲', faction: 'NPC', x: 2, y: 3, hp: 10, maxHp: 10, atk: 3, status: '存活' },
      { id: 'slime-02', name: '黃巾兵乙', faction: 'NPC', x: 4, y: 2, hp: 5, maxHp: 10, atk: 3, status: '存活' },
    ],
  });
  let normalOk = false;
  let normalMsg = '';
  try {
    const count = resolveAreaAttack(book);
    const hp1 = Number(units7.getRange('F3').getValue());
    const st1 = String(units7.getRange('J3').getValue());
    const hp2 = Number(units7.getRange('F4').getValue());
    const st2 = String(units7.getRange('J4').getValue());
    const clearedCell = board7.getRange(2 + BOARD_TOP_ROW, 4 + BOARD_LEFT_COL).getValue();
    normalOk = count === 2 && hp1 === 4 && st1 === '存活' && hp2 === 0 && st2 === '倒下' && clearedCell === '';
    normalMsg = normalOk
      ? '同時命中 2 敵，血量歸零者已倒下並清空棋盤'
      : '結果不符：count=' + String(count) + ', hp1=' + hp1 + ', hp2=' + hp2 + ', st2=' + st2 + ', cell="' + clearedCell + '"';
  } catch (err) {
    normalMsg = '執行錯誤：' + String(err);
  }
  results.push(makeTestResult_('u07-normal', 'normal', '射程內 2 敵同時受創並處理擊倒清格，回傳 2', normalOk, normalMsg));

  // hard: 已倒下敵人不重複計算；射程內全空回傳 0
  let hardOk = true;
  let hardMsg = '已倒下敵人與空場情境皆正確回傳 0';

  setupScenario_(book, {
    obstacles: [],
    goal: DEFAULT_GOAL,
    units: [
      { id: 'hero-01', name: '主將', faction: '玩家', x: 2, y: 2, hp: 20, maxHp: 20, atk: 6 },
      { id: 'slime-01', name: '黃巾兵甲', faction: 'NPC', x: 3, y: 2, hp: 0, maxHp: 10, atk: 3, status: '倒下' },
    ],
  });
  try {
    const c1 = resolveAreaAttack(book);
    if (c1 !== 0 || Number(units7.getRange('F3').getValue()) !== 0) {
      hardOk = false;
      hardMsg = '已倒下敵人不應計入命中數：c1=' + String(c1);
    }
  } catch (err) {
    hardOk = false;
    hardMsg = '已倒下情境發生錯誤：' + String(err);
  }

  if (hardOk) {
    setupScenario_(book, {
      obstacles: [],
      goal: DEFAULT_GOAL,
      units: [
        { id: 'hero-01', name: '主將', faction: '玩家', x: 2, y: 2, hp: 20, maxHp: 20, atk: 6 },
        { id: 'slime-01', name: '黃巾兵遠', faction: 'NPC', x: 6, y: 5, hp: 10, maxHp: 10, atk: 3, status: '存活' },
      ],
    });
    try {
      const c2 = resolveAreaAttack(book);
      if (c2 !== 0 || Number(units7.getRange('F3').getValue()) !== 10) {
        hardOk = false;
        hardMsg = '射程內無活敵時應回傳 0：c2=' + String(c2);
      }
    } catch (err) {
      hardOk = false;
      hardMsg = '無敵人情境發生錯誤：' + String(err);
    }
  }

  results.push(makeTestResult_('u07-hard', 'hard', '已倒下敵人不重複計算，射程全空回傳 0', hardOk, hardMsg));
  syncDefaultBoardState_(board7, units7);
  return results;
}

// ==========================================
// 單位 8 測資：表單事件驅動與戰報寫入（onFormSubmit）
// ==========================================
function runUnit08Tests_(book) {
  const results = [];
  if (typeof onFormSubmit !== 'function') {
    results.push(makeTestResult_('u08-basic', 'basic', '表單移動指令成功移動主將並寫入戰報', false, '找不到 onFormSubmit 函式'));
    results.push(makeTestResult_('u08-normal', 'normal', '表單攻擊指令命中敵人並寫入戰報', false, '找不到 onFormSubmit 函式'));
    results.push(makeTestResult_('u08-hard', 'hard', '無效行動或撞牆不當機並寫入戰報', false, '找不到 onFormSubmit 函式'));
    return results;
  }

  const board8 = book.getSheetByName(SHEET_NAMES.BOARD);
  const units8 = book.getSheetByName(SHEET_NAMES.UNITS);
  const report8 = ensureSheet_(book, SHEET_NAMES.REPORT);
  if (report8.getLastRow() < 13) {
    setupReportSheet_(report8);
  }

  const savedE1 = report8.getRange('E1').getValue();
  const savedG1 = report8.getRange('G1').getValue();
  const savedLastRow8 = report8.getLastRow();
  const savedLogs8 = savedLastRow8 >= 14 ? report8.getRange(14, 1, savedLastRow8 - 13, 7).getValues() : [];

  if (savedLastRow8 >= 14) {
    report8.getRange(14, 1, savedLastRow8 - 13, 7).clearContent();
  }

  try {
    // basic: 表單移動
    setupScenario_(book, {
      obstacles: DEFAULT_OBSTACLES,
      goal: DEFAULT_GOAL,
      units: [{ id: 'hero-01', name: '主將', faction: '玩家', x: 1, y: 2 }],
    });
    const rowsBefore1 = report8.getLastRow();
    let basicOk = false;
    let basicMsg = '';
    try {
      const res = onFormSubmit({ namedValues: { 行動: ['移動'], dx: ['1'], dy: ['0'] } }, book);
      const rowsAfter1 = report8.getLastRow();
      basicOk = Boolean(
        res &&
          res.ok === true &&
          res.action === '移動' &&
          board8.getRange(2 + BOARD_TOP_ROW, 2 + BOARD_LEFT_COL).getValue() === '主將' &&
          Number(units8.getRange('D2').getValue()) === 2 &&
          Number(units8.getRange('E2').getValue()) === 2 &&
          rowsAfter1 >= Math.max(14, rowsBefore1 + 1)
      );
      basicMsg = basicOk ? '表單移動成功並寫入戰報第 ' + rowsAfter1 + ' 列' : '表單移動結果不符：' + JSON.stringify(res);
    } catch (err) {
      basicMsg = '執行錯誤：' + String(err);
    }
    results.push(makeTestResult_('u08-basic', 'basic', '表單移動指令成功移動主將並寫入戰報', basicOk, basicMsg));

    // normal: 表單攻擊
    setupScenario_(book, {
      obstacles: [],
      goal: DEFAULT_GOAL,
      units: [
        { id: 'hero-01', name: '主將', faction: '玩家', x: 4, y: 2, hp: 20, maxHp: 20, atk: 6 },
        { id: 'slime-01', name: '黃巾兵', faction: 'NPC', x: 5, y: 2, hp: 10, maxHp: 10, atk: 3, status: '存活' },
      ],
    });
    const rowsBefore2 = report8.getLastRow();
    let normalOk = false;
    let normalMsg = '';
    try {
      const res = onFormSubmit({ namedValues: { 行動: ['攻擊'], dx: ['0'], dy: ['0'] } }, book);
      const rowsAfter2 = report8.getLastRow();
      const hpAfter = Number(units8.getRange('F3').getValue());
      normalOk = Boolean(res && res.ok === true && res.action === '攻擊' && hpAfter === 4 && rowsAfter2 >= Math.max(14, rowsBefore2 + 1));
      normalMsg = normalOk ? '表單攻擊命中敵人，戰報新增至第 ' + rowsAfter2 + ' 列' : '表單攻擊結果不符：' + JSON.stringify(res) + ' / HP=' + hpAfter;
    } catch (err) {
      normalMsg = '執行錯誤：' + String(err);
    }
    results.push(makeTestResult_('u08-normal', 'normal', '表單攻擊指令命中敵人並寫入戰報', normalOk, normalMsg));

    // hard: 無效行動、撞牆移動與非數字位移不當機、回 ok=false 並寫戰報
    setupScenario_(book, {
      obstacles: [{ x: 3, y: 2 }],
      goal: DEFAULT_GOAL,
      units: [{ id: 'hero-01', name: '主將', faction: '玩家', x: 2, y: 2 }],
    });
    let hardOk = false;
    let hardMsg = '';
    try {
      const rowsBefore3 = report8.getLastRow();
      const rInvalid = onFormSubmit({ namedValues: { 行動: ['撤退'], dx: ['0'], dy: ['0'] } }, book);
      const rowsMid = report8.getLastRow();
      const rWall = onFormSubmit({ namedValues: { 行動: ['移動'], dx: ['1'], dy: ['0'] } }, book);
      const rowsAfterWall = report8.getLastRow();
      const rNaN = onFormSubmit({ namedValues: { 行動: ['移動'], dx: ['abc'], dy: ['0'] } }, book);
      const rowsAfterNaN = report8.getLastRow();
      const nanRowValues = rowsAfterNaN >= 14 ? report8.getRange(rowsAfterNaN, 1, 1, 7).getValues()[0] : [];
      const nanMessageNonEmpty = String(nanRowValues[4] || '').trim().length > 0;
      const nanActionNonEmpty = String(nanRowValues[5] || '').trim().length > 0;

      hardOk = Boolean(
        rInvalid &&
          rInvalid.ok === false &&
          rowsMid >= Math.max(14, rowsBefore3 + 1) &&
          rWall &&
          rWall.ok === false &&
          rowsAfterWall >= rowsMid + 1 &&
          rNaN &&
          rNaN.ok === false &&
          rowsAfterNaN >= rowsAfterWall + 1 &&
          nanMessageNonEmpty &&
          nanActionNonEmpty &&
          Number(units8.getRange('D2').getValue()) === 2 &&
          board8.getRange(2 + BOARD_TOP_ROW, 3 + BOARD_LEFT_COL).getValue() === '#'
      );
      hardMsg = hardOk
        ? '無效行動、撞牆與非數字位移皆安全回傳 false 並寫入戰報'
        : '防呆不符：invalid=' + JSON.stringify(rInvalid) + ', wall=' + JSON.stringify(rWall) + ', nan=' + JSON.stringify(rNaN);
    } catch (err) {
      hardMsg = '無效輸入時發生未捕捉錯誤：' + String(err);
    }
    results.push(makeTestResult_('u08-hard', 'hard', '無效行動或撞牆不當機並寫入戰報', hardOk, hardMsg));
  } finally {
    const curLastRow8 = report8.getLastRow();
    if (curLastRow8 >= 14) {
      report8.getRange(14, 1, curLastRow8 - 13, 7).clearContent();
    }
    if (savedLogs8.length > 0) {
      report8.getRange(14, 1, savedLogs8.length, 7).setValues(savedLogs8);
    }
    report8.getRange('E1').setValue(savedE1);
    report8.getRange('G1').setValue(savedG1);
  }

  syncDefaultBoardState_(board8, units8);
  return results;
}

// ==========================================
// 單位 9 測資：MailApp 戰報寄信與配額防呆（notifyBattleResult）
// ==========================================
function runUnit09Tests_(book) {
  const results = [];
  if (typeof notifyBattleResult !== 'function') {
    results.push(makeTestResult_('u09-basic', 'basic', '合法 Email 寄出戰報並回傳 sent=true', false, '找不到 notifyBattleResult 函式'));
    results.push(makeTestResult_('u09-normal', 'normal', '無效 Email 不寄信並回傳 sent=false', false, '找不到 notifyBattleResult 函式'));
    results.push(makeTestResult_('u09-hard', 'hard', '寄信配額為 0 時安全降級不寄信', false, '找不到 notifyBattleResult 函式'));
    return results;
  }

  const board9 = book.getSheetByName(SHEET_NAMES.BOARD);
  const units9 = book.getSheetByName(SHEET_NAMES.UNITS);
  const report9 = ensureSheet_(book, SHEET_NAMES.REPORT);
  if (report9.getLastRow() < 13) {
    setupReportSheet_(report9);
  }

  const savedE1_9 = report9.getRange('E1').getValue();
  const savedG1_9 = report9.getRange('G1').getValue();
  const savedLastRow9 = report9.getLastRow();
  const savedLogs9 = savedLastRow9 >= 14 ? report9.getRange(14, 1, savedLastRow9 - 13, 7).getValues() : [];

  const origSendEmail = MailApp.sendEmail;
  const origGetQuota = MailApp.getRemainingDailyQuota;
  const captured = [];

  const spySend = function (recipientOrParams, subject, body) {
    if (typeof recipientOrParams === 'string') {
      captured.push({ to: recipientOrParams, subject: subject || '', body: body || '' });
    } else if (recipientOrParams && typeof recipientOrParams === 'object') {
      captured.push({
        to: recipientOrParams.to || '',
        subject: recipientOrParams.subject || '',
        body: recipientOrParams.body || '',
      });
    }
    // 絕對不可呼叫 origSendEmail，避免在真實 GAS 環境真的寄信
  };

  let canSpySend = false;
  let canSpyQuota = false;
  try {
    MailApp.sendEmail = spySend;
    canSpySend = MailApp.sendEmail === spySend;
  } catch (_err) {
    canSpySend = false;
  }

  try {
    MailApp.getRemainingDailyQuota = function () {
      return 0;
    };
    canSpyQuota = MailApp.getRemainingDailyQuota() === 0;
  } catch (_err) {
    canSpyQuota = false;
  } finally {
    try {
      MailApp.getRemainingDailyQuota = origGetQuota;
    } catch (_restoreErr) {}
  }

  const canInterceptSafely = canSpySend && canSpyQuota;

  try {
    setupScenario_(book, {
      obstacles: DEFAULT_OBSTACLES,
      goal: DEFAULT_GOAL,
      units: [{ id: 'hero-01', name: '主將', faction: '玩家', x: 6, y: 2, hp: 14, maxHp: 20, atk: 6 }],
    });
    report9.getRange('E1').setValue(3);
    report9.getRange('G1').setValue('勝利（抵達目標）');

    // basic: 合法 email
    captured.length = 0;
    let basicOk = false;
    let basicMsg = '';
    if (!canInterceptSafely) {
      basicOk = false;
      basicMsg = '此環境無法攔截寄信，為避免真的寄信，請老師手動驗證';
    } else {
      try {
        const res = notifyBattleResult('student01@example.com', book);
        const hasSubjectInfo = Boolean(res && typeof res.subject === 'string' && res.subject.indexOf('3') !== -1);
        const mail = captured[0];
        basicOk = Boolean(
          res &&
            res.sent === true &&
            hasSubjectInfo &&
            captured.length === 1 &&
            mail &&
            mail.to === 'student01@example.com' &&
            String(mail.subject).indexOf('3') !== -1 &&
            String(mail.body).indexOf('3') !== -1 &&
            String(mail.body).indexOf('14') !== -1
        );
        basicMsg = basicOk ? '已寄出包含回合與血量資訊的戰報信件' : '寄信回傳或內容不符：' + JSON.stringify(res);
      } catch (err) {
        basicMsg = '執行錯誤：' + String(err);
      }
    }
    results.push(makeTestResult_('u09-basic', 'basic', '合法 Email 寄出戰報並回傳 sent=true', basicOk, basicMsg));

    // normal: 空白或無 '@'（無效 email 不會真的寄信，可安全檢查）
    captured.length = 0;
    let normalOk = false;
    let normalMsg = '';
    try {
      const rEmpty = notifyBattleResult('', book);
      const rNoAt = notifyBattleResult('invalid-email', book);
      normalOk = Boolean(
        rEmpty &&
          rEmpty.sent === false &&
          rNoAt &&
          rNoAt.sent === false &&
          (!canSpySend || captured.length === 0)
      );
      normalMsg = normalOk
        ? '空白與缺 @ 的信箱皆未寄信並回傳 sent=false'
        : '無效信箱防呆不符：empty=' + JSON.stringify(rEmpty) + ', noAt=' + JSON.stringify(rNoAt);
    } catch (err) {
      normalMsg = '無效信箱檢查發生錯誤：' + String(err);
    }
    results.push(makeTestResult_('u09-normal', 'normal', '無效 Email 不寄信並回傳 sent=false', normalOk, normalMsg));

    // hard: 配額為 0 安全降級
    captured.length = 0;
    let hardOk = false;
    let hardMsg = '';
    if (!canInterceptSafely) {
      hardOk = false;
      hardMsg = '此環境無法攔截寄信，為避免真的寄信，請老師手動驗證';
    } else {
      try {
        MailApp.getRemainingDailyQuota = function () {
          return 0;
        };
        const rQuota = notifyBattleResult('student01@example.com', book);
        hardOk = Boolean(rQuota && rQuota.sent === false && captured.length === 0);
        hardMsg = hardOk ? '配額為 0 時安全降級且未寄信' : '配額為 0 處理不符：' + JSON.stringify(rQuota);
      } catch (err) {
        hardMsg = '配額為 0 時不應拋出錯誤：' + String(err);
      } finally {
        try {
          MailApp.getRemainingDailyQuota = origGetQuota;
        } catch (_restoreErr) {}
      }
    }
    results.push(makeTestResult_('u09-hard', 'hard', '寄信配額為 0 時安全降級不寄信', hardOk, hardMsg));
  } finally {
    try {
      MailApp.sendEmail = origSendEmail;
      MailApp.getRemainingDailyQuota = origGetQuota;
    } catch (_restoreErr) {}
    const curLastRow9 = report9.getLastRow();
    if (curLastRow9 >= 14) {
      report9.getRange(14, 1, curLastRow9 - 13, 7).clearContent();
    }
    if (savedLogs9.length > 0) {
      report9.getRange(14, 1, savedLogs9.length, 7).setValues(savedLogs9);
    }
    report9.getRange('E1').setValue(savedE1_9);
    report9.getRange('G1').setValue(savedG1_9);
  }

  syncDefaultBoardState_(board9, units9);
  return results;
}

// ==========================================
// 單位 10 測資：Web App 排行榜與 XSS 防護（doGet）
// ==========================================
function runUnit10Tests_(book) {
  const results = [];
  if (typeof doGet !== 'function') {
    results.push(makeTestResult_('u10-basic', 'basic', 'doGet 回傳含排行榜標題與表格的 HtmlOutput', false, '找不到 doGet 函式'));
    results.push(makeTestResult_('u10-normal', 'normal', '排行榜依「存活優先、血量由高到低、名稱字典序」排序', false, '找不到 doGet 函式'));
    results.push(makeTestResult_('u10-hard', 'hard', '含 script 標籤的單位名稱已 HTML 跳脫防 XSS', false, '找不到 doGet 函式'));
    return results;
  }

  const board10 = book.getSheetByName(SHEET_NAMES.BOARD);
  const units10 = book.getSheetByName(SHEET_NAMES.UNITS);

  // basic: HtmlOutput title & table content
  setupScenario_(book, {
    obstacles: DEFAULT_OBSTACLES,
    goal: DEFAULT_GOAL,
    units: [
      { id: 'hero-01', name: '主將', faction: '玩家', x: 1, y: 2, hp: 20, maxHp: 20, atk: 6, status: '存活' },
      { id: 'slime-01', name: '黃巾兵', faction: 'NPC', x: 5, y: 2, hp: 10, maxHp: 10, atk: 3, status: '存活' },
    ],
  });
  let basicOk = false;
  let basicMsg = '';
  try {
    const out = doGet({}, book);
    const hasApi = Boolean(out && typeof out.getTitle === 'function' && typeof out.getContent === 'function');
    if (hasApi) {
      const title = String(out.getTitle());
      const content = String(out.getContent());
      basicOk =
        title.indexOf('排行榜') !== -1 &&
        content.indexOf('<table') !== -1 &&
        content.indexOf('主將') !== -1 &&
        content.indexOf('20') !== -1 &&
        content.indexOf('黃巾兵') !== -1 &&
        content.indexOf('10') !== -1;
      basicMsg = basicOk ? '已正確回傳排行榜 HtmlOutput' : '標題或表格內容缺漏：title="' + title + '"';
    } else {
      basicMsg = '回傳值並非 HtmlService.createHtmlOutput() 產生的 HtmlOutput 物件';
    }
  } catch (err) {
    basicMsg = '執行錯誤：' + String(err);
  }
  results.push(makeTestResult_('u10-basic', 'basic', 'doGet 回傳含排行榜標題與表格的 HtmlOutput', basicOk, basicMsg));

  // normal: 排序（存活高血 > 存活低血(同血字典序) > 倒下）
  setupScenario_(book, {
    obstacles: [],
    goal: DEFAULT_GOAL,
    units: [
      { id: 'u-1', name: '鐵衛', faction: 'NPC', x: 0, y: 0, hp: 12, maxHp: 20, status: '存活' },
      { id: 'u-2', name: '倒下將', faction: 'NPC', x: 1, y: 0, hp: 99, maxHp: 99, status: '倒下' },
      { id: 'u-3', name: '主將', faction: '玩家', x: 2, y: 0, hp: 20, maxHp: 20, status: '存活' },
      { id: 'u-4', name: '弓手', faction: 'NPC', x: 3, y: 0, hp: 12, maxHp: 20, status: '存活' },
    ],
  });
  let normalOk = false;
  let normalMsg = '';
  try {
    const out = doGet({}, book);
    const html = out && typeof out.getContent === 'function' ? String(out.getContent()) : '';
    const idxHero = html.indexOf('主將');
    const idxArcher = html.indexOf('弓手');
    const idxGuard = html.indexOf('鐵衛');
    const idxDown = html.indexOf('倒下將');
    normalOk = idxHero !== -1 && idxArcher !== -1 && idxGuard !== -1 && idxDown !== -1 && idxHero < idxArcher && idxArcher < idxGuard && idxGuard < idxDown;
    normalMsg = normalOk
      ? '排序完全符合「存活優先 → HP 降冪 → 名稱字典序」'
      : '排序順序有誤（主將=' + idxHero + ', 弓手=' + idxArcher + ', 鐵衛=' + idxGuard + ', 倒下將=' + idxDown + '）';
  } catch (err) {
    normalMsg = '執行錯誤：' + String(err);
  }
  results.push(makeTestResult_('u10-normal', 'normal', '排行榜依「存活優先、血量由高到低、名稱字典序」排序', normalOk, normalMsg));

  // hard: XSS 跳脫檢查
  setupScenario_(book, {
    obstacles: [],
    goal: DEFAULT_GOAL,
    units: [
      { id: 'hero-01', name: '主將', faction: '玩家', x: 1, y: 2, hp: 20, maxHp: 20, status: '存活' },
      { id: 'xss-01', name: '<script>alert(1)</script>', faction: 'NPC', x: 5, y: 2, hp: 10, maxHp: 10, status: '存活' },
      { id: 'xss-02', name: 'Tom & "Jerry\'s"', faction: 'NPC', x: 6, y: 2, hp: 10, maxHp: 10, status: '存活' },
    ],
  });
  let hardOk = false;
  let hardMsg = '';
  try {
    const out = doGet({}, book);
    const html = out && typeof out.getContent === 'function' ? String(out.getContent()) : '';
    hardOk =
      html.length > 0 &&
      html.indexOf('<script>') === -1 &&
      html.indexOf('&lt;script&gt;alert(1)&lt;/script&gt;') !== -1 &&
      html.indexOf('Tom &amp; &quot;Jerry&#39;s&quot;') !== -1 &&
      html.indexOf('&amp;lt;') === -1;
    hardMsg = hardOk ? '已安全跳脫惡意 <script> 標籤與特殊字元（無雙重跳脫）' : 'XSS 防護失敗：輸出仍含原始 <script>、特殊字元未跳脫或發生雙重跳脫';
  } catch (err) {
    hardMsg = '執行錯誤：' + String(err);
  }
  results.push(makeTestResult_('u10-hard', 'hard', '含 script 標籤的單位名稱已 HTML 跳脫防 XSS', hardOk, hardMsg));

  syncDefaultBoardState_(board10, units10);
  return results;
}
