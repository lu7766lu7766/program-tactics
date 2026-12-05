/**
 * IT 預檢腳本（獨立 GAS 專案）
 *
 * 用途：開課前請學校 IT 或老師使用「真實學生帳號（例如 student01@example.edu）」執行本腳本，
 * 實測 Google Workspace 網域對以下 5 項權限與功能的限制，並將結果與降級方案寫入「預檢結果」分頁。
 *
 * 1. 授權未驗證的指令碼
 * 2. 建立可安裝觸發器（建立後立刻刪除）
 * 3. MailApp 寄信給自己
 * 4. 部署 Web App 的說明與檢查
 * 5. 在 HtmlService iframe 內用 Blob URL 建立 Web Worker（透過 doGet + google.script.run 回報）
 */

const PREFLIGHT_SHEET_NAME = '預檢結果';
const PREFLIGHT_DUMMY_HANDLER = 'preflightDummyHandler_';

const PREFLIGHT_HEADERS = [
  '項目編號',
  '檢查項目',
  '狀態',
  '詳細訊息 / 實測結果',
  '測試時間',
  '測試帳號',
  '被擋時的降級方案',
];

const FALLBACK_PLANS = {
  auth: '若學生無法授權未驗證指令碼：請學校 IT 將本專案 OAuth 用戶端 ID 加入 Google Workspace 管理員後台「受信任應用程式」白名單，或連結至校內 GCP 專案設為「內部（Internal）」應用程式；若仍全面封鎖 Apps Script，前 9 週改以課程網頁工作台（無需 GAS 授權）進行教學。',
  trigger: '若學生帳號被禁止建立可安裝觸發器：單位 8（表單與自動觸發）改由教師主控台統一接收表單並執行批次結算，或改由學生在自訂選單手動點選「結算最新表單回覆」，不依賴 ScriptApp.newTrigger。',
  mail: '若校方停用 Gmail / MailApp 或隱藏學生 Email：單位 9（寄信通知）改為將個人戰報寫入試算表「測資／戰報」分頁並以 SpreadsheetApp.getUi().alert() 顯示摘要，或改用 Google 試算表內建「通知規則」代替程式寄信。',
  webapp: '若學生帳號被禁止部署 Web App：單位 10（排行榜 Web App）改由教師部署單一共享 Web App，讀取學生設定為「同網域唯讀」的試算表資料，或改用試算表內建圖表與樞紐分析製作排行榜。',
  worker: '若 HtmlService iframe 的 CSP 封鎖 blob: URL Web Worker：網頁工作台（WP2）改用主執行緒時間切片（async stepper）搭配步數上限執行學生程式；課程單位 10（排行榜 Web App）僅使用 google.script.run 與一般前端 DOM，不使用 Web Worker。',
};

function onOpen() {
  try {
    SpreadsheetApp.getUi()
      .createMenu('IT 預檢選單')
      .addItem('1. 執行完整預檢（項目 1–4）', 'runPreflightChecks')
      .addItem('2. 查看 Web App 部署與 Worker 測試說明', 'showWebAppGuide')
      .addToUi();
  } catch (_err) {
    // 非 UI 環境略過
  }
}

/**
 * 執行項目 1–4 的自動檢查，並寫入項目 5 的待測列（由 doGet 頁面自動回填）。
 */
function runPreflightChecks() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ensurePreflightSheet_(ss);
  const userEmail = getActiveEmailSafe_();
  const results = [];

  results.push(checkUnverifiedScriptAuth_(ss, userEmail));
  results.push(checkInstallableTrigger_(userEmail));
  results.push(checkMailAppSelfSend_(userEmail));
  results.push(checkWebAppDeployment_(userEmail));
  results.push(buildPendingWorkerRow_(userEmail));

  writePreflightRows_(sheet, results);
  SpreadsheetApp.flush();

  try {
    SpreadsheetApp.getUi().alert(
      'IT 預檢已完成項目 1–4，結果已寫入「' + PREFLIGHT_SHEET_NAME + '」分頁。\n\n' +
        '請接著依項目 4 的說明部署為 Web App 並開啟網址，系統會自動完成項目 4 連線確認與項目 5（Blob Web Worker）實測！'
    );
  } catch (_err) {
    // 測試環境或無 UI 時略過彈窗
  }

  return results;
}

/**
 * 項目 1：授權未驗證的指令碼
 */
function checkUnverifiedScriptAuth_(ss, userEmail) {
  try {
    const sheetCount = ss.getSheets().length;
    const identityText = userEmail || '（未取得 Email，可能受網域隱私政策限制）';
    return {
      id: '1',
      name: '授權未驗證的指令碼',
      status: '通過',
      detail: '成功執行未驗證 Apps Script 並讀寫試算表（目前分頁數：' + sheetCount + '，帳號：' + identityText + '）。',
      timestamp: formatNow_(),
      account: identityText,
      fallback: FALLBACK_PLANS.auth,
    };
  } catch (err) {
    return {
      id: '1',
      name: '授權未驗證的指令碼',
      status: '失敗（被擋）',
      detail: '授權或讀取試算表失敗：' + String(err),
      timestamp: formatNow_(),
      account: userEmail || '未知',
      fallback: FALLBACK_PLANS.auth,
    };
  }
}

/**
 * 項目 2：建立可安裝觸發器（建立後立刻刪除）
 */
function checkInstallableTrigger_(userEmail) {
  let createdTrigger = null;
  try {
    createdTrigger = ScriptApp.newTrigger(PREFLIGHT_DUMMY_HANDLER)
      .timeBased()
      .after(10 * 60 * 1000)
      .create();
    const triggerId = createdTrigger.getUniqueId();
    return {
      id: '2',
      name: '建立可安裝觸發器（建立後立刻刪除）',
      status: '通過',
      detail: '成功建立時間型可安裝觸發器（ID：' + triggerId + '）並已立即刪除，無殘留觸發器。',
      timestamp: formatNow_(),
      account: userEmail || '未知',
      fallback: FALLBACK_PLANS.trigger,
    };
  } catch (err) {
    return {
      id: '2',
      name: '建立可安裝觸發器（建立後立刻刪除）',
      status: '失敗（被擋）',
      detail: '無法建立可安裝觸發器：' + String(err),
      timestamp: formatNow_(),
      account: userEmail || '未知',
      fallback: FALLBACK_PLANS.trigger,
    };
  } finally {
    if (createdTrigger) {
      try {
        ScriptApp.deleteTrigger(createdTrigger);
      } catch (_cleanupErr) {
        // 忽略清理例外
      }
    }
    cleanupPreflightTriggers_();
  }
}

/**
 * 項目 3：MailApp 寄信給自己（嚴格只寄給 Session.getActiveUser().getEmail()）
 */
function checkMailAppSelfSend_(userEmail) {
  if (!userEmail) {
    return {
      id: '3',
      name: 'MailApp 寄信給自己',
      status: '失敗（被擋）',
      detail: 'Session.getActiveUser().getEmail() 回傳空字串，無法確認本人信箱，已中止寄信。',
      timestamp: formatNow_(),
      account: '（空值）',
      fallback: FALLBACK_PLANS.mail,
    };
  }

  try {
    const quotaBefore = MailApp.getRemainingDailyQuota();
    MailApp.sendEmail({
      to: userEmail,
      subject: '[GAS 課程 IT 預檢] MailApp 自我寄信測試成功',
      body:
        '您好，這是一封來自 Google Apps Script IT 預檢腳本的測試信件。\n' +
        '收件人為目前執行帳號本人：' + userEmail + '\n' +
        '測試時間：' + formatNow_() + '\n' +
        '如果您收到此信，代表學校 Workspace 允許使用 MailApp 寄信給自己。',
    });
    const quotaAfter = MailApp.getRemainingDailyQuota();
    return {
      id: '3',
      name: 'MailApp 寄信給自己',
      status: '通過',
      detail: '已寄送測試信給本人（' + userEmail + '），今日剩餘配額：' + quotaAfter + '（寄信前 ' + quotaBefore + '）。',
      timestamp: formatNow_(),
      account: userEmail,
      fallback: FALLBACK_PLANS.mail,
    };
  } catch (err) {
    return {
      id: '3',
      name: 'MailApp 寄信給自己',
      status: '失敗（被擋）',
      detail: 'MailApp.sendEmail 執行失敗：' + String(err),
      timestamp: formatNow_(),
      account: userEmail,
      fallback: FALLBACK_PLANS.mail,
    };
  }
}

/**
 * 項目 4：部署 Web App 的說明與檢查
 */
function checkWebAppDeployment_(userEmail) {
  const guide =
    '部署步驟：編輯器右上角「部署」→「新增部署作業」→ 類型選「網頁應用程式」→ ' +
    '執行身分選「存取網頁應用程式的使用者」→ 誰可以存取選「同網域內的所有使用者」→ 部署後開啟該網址。';
  try {
    const url = ScriptApp.getService().getUrl();
    if (url) {
      return {
        id: '4',
        name: '部署 Web App 的說明與檢查',
        status: '待開啟驗證',
        detail: '已偵測到服務網址：' + url + '。請以學生帳號開啟此網址確認無 403/權限阻擋（開啟後會自動更新為「通過」）。' + guide,
        timestamp: formatNow_(),
        account: userEmail || '未知',
        fallback: FALLBACK_PLANS.webapp,
      };
    }
    return {
      id: '4',
      name: '部署 Web App 的說明與檢查',
      status: '尚未部署',
      detail: '目前尚未取得 Web App 部署網址（getService().getUrl() 為空）。' + guide,
      timestamp: formatNow_(),
      account: userEmail || '未知',
      fallback: FALLBACK_PLANS.webapp,
    };
  } catch (err) {
    return {
      id: '4',
      name: '部署 Web App 的說明與檢查',
      status: '失敗（被擋）',
      detail: '檢查 Web App 狀態失敗：' + String(err) + '。' + guide,
      timestamp: formatNow_(),
      account: userEmail || '未知',
      fallback: FALLBACK_PLANS.webapp,
    };
  }
}

function buildPendingWorkerRow_(userEmail) {
  return {
    id: '5',
    name: 'HtmlService iframe 內用 Blob URL 建立 Web Worker',
    status: '待開啟 Web App 測試',
    detail: '請開啟項目 4 部署的 Web App 網址，頁面會自動建立 Blob URL Web Worker 並透過 google.script.run 回寫結果。',
    timestamp: formatNow_(),
    account: userEmail || '未知',
    fallback: FALLBACK_PLANS.worker,
  };
}

/**
 * Web App 進入點：提供 WorkerCheck.html，於 HtmlService iframe 內測試 Blob URL Web Worker。
 */
function doGet() {
  return HtmlService.createHtmlOutputFromFile('WorkerCheck')
    .setTitle('IT 預檢：Web App 與 Blob Web Worker 實測');
}

/**
 * 由 WorkerCheck.html 透過 google.script.run 呼叫，將項目 4 與項目 5 的實測結果寫入「預檢結果」分頁。
 */
function recordWebAppAndWorkerResult(report) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ensurePreflightSheet_(ss);
  const userEmail = getActiveEmailSafe_() || '未知';
  const now = formatNow_();
  const safeReport = report || {};

  const webAppUrl = getWebAppUrlSafe_();
  const row4 = {
    id: '4',
    name: '部署 Web App 的說明與檢查',
    status: '通過',
    detail: '學生帳號已成功開啟 doGet Web App 頁面並透過 google.script.run 回傳資料。網址：' + (webAppUrl || '（執行中）'),
    timestamp: now,
    account: userEmail,
    fallback: FALLBACK_PLANS.webapp,
  };

  const workerOk = Boolean(safeReport.workerOk);
  const row5 = {
    id: '5',
    name: 'HtmlService iframe 內用 Blob URL 建立 Web Worker',
    status: workerOk ? '通過' : '失敗（被擋）',
    detail: workerOk
      ? '在 HtmlService iframe 內成功建立 blob: Web Worker 並完成訊息往返：' + String(safeReport.detail || 'OK')
      : '無法在 HtmlService iframe 內使用 Blob URL Web Worker：' + String(safeReport.error || '未知錯誤'),
    timestamp: now,
    account: userEmail,
    fallback: FALLBACK_PLANS.worker,
  };

  upsertPreflightRow_(sheet, row4);
  upsertPreflightRow_(sheet, row5);
  SpreadsheetApp.flush();

  return {
    ok: true,
    account: userEmail,
    workerOk: workerOk,
    updatedAt: now,
  };
}

function showWebAppGuide() {
  const url = getWebAppUrlSafe_();
  const msg =
    '【Web App 與 Web Worker 預檢步驟】\n' +
    '1. 在 Apps Script 編輯器右上角點「部署」→「新增部署作業」。\n' +
    '2. 類型選擇「網頁應用程式」。\n' +
    '3. 執行身分選「存取網頁應用程式的使用者」。\n' +
    '4. 誰可以存取選「同網域內的所有使用者」。\n' +
    '5. 部署完成後複製 Web App 網址，用學生帳號開啟。\n' +
    (url ? '\n目前偵測到的網址：\n' + url : '\n（目前尚未偵測到部署網址）');
  try {
    SpreadsheetApp.getUi().alert(msg);
  } catch (_err) {
    Logger.log(msg);
  }
  return msg;
}

function preflightDummyHandler_() {
  // 僅供項目 2 建立可安裝觸發器測試用，建立後會立刻刪除
}

function cleanupPreflightTriggers_() {
  try {
    const triggers = ScriptApp.getProjectTriggers();
    for (let i = 0; i < triggers.length; i += 1) {
      if (triggers[i].getHandlerFunction() === PREFLIGHT_DUMMY_HANDLER) {
        ScriptApp.deleteTrigger(triggers[i]);
      }
    }
  } catch (_err) {
    // 略過清理失敗
  }
}

function getActiveEmailSafe_() {
  try {
    return Session.getActiveUser().getEmail() || '';
  } catch (_err) {
    return '';
  }
}

function getWebAppUrlSafe_() {
  try {
    return ScriptApp.getService().getUrl() || '';
  } catch (_err) {
    return '';
  }
}

function formatNow_() {
  return new Date().toISOString();
}

function ensurePreflightSheet_(ss) {
  let sheet = ss.getSheetByName(PREFLIGHT_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(PREFLIGHT_SHEET_NAME);
  }
  if (sheet.getLastRow() === 0) {
    const headerRange = sheet.getRange(1, 1, 1, PREFLIGHT_HEADERS.length);
    headerRange.setValues([PREFLIGHT_HEADERS]);
    headerRange.setBackground('#1E293B').setFontColor('#FFFFFF').setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function rowToArray_(item) {
  return [
    item.id,
    item.name,
    item.status,
    item.detail,
    item.timestamp,
    item.account,
    item.fallback,
  ];
}

function writePreflightRows_(sheet, items) {
  sheet.clear();
  sheet.getRange(1, 1, 1, PREFLIGHT_HEADERS.length).setValues([PREFLIGHT_HEADERS]);
  sheet.getRange(1, 1, 1, PREFLIGHT_HEADERS.length).setBackground('#1E293B').setFontColor('#FFFFFF').setFontWeight('bold');
  sheet.setFrozenRows(1);

  const matrix = [];
  for (let i = 0; i < items.length; i += 1) {
    matrix.push(rowToArray_(items[i]));
  }
  if (matrix.length > 0) {
    sheet.getRange(2, 1, matrix.length, PREFLIGHT_HEADERS.length).setValues(matrix);
  }
}

function upsertPreflightRow_(sheet, item) {
  const lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < ids.length; i += 1) {
      if (String(ids[i][0]) === String(item.id)) {
        const targetRow = i + 2;
        sheet.getRange(targetRow, 1, 1, PREFLIGHT_HEADERS.length).setValues([rowToArray_(item)]);
        return;
      }
    }
  }
  sheet.appendRow(rowToArray_(item));
}
