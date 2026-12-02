import type { DoGetAdapters, DoGetEvent, HtmlOutputHandle } from './adapters';
import { findTeacherEntry, normalizeEmail } from './storage-service';

export const WORKBENCH_HTML_FILE = 'Workbench';
export const LOADTEST_HTML_FILE = 'LoadTest';
export const WORKBENCH_PAGE_TITLE = '戰棋程式課';
export const LOADTEST_PAGE_TITLE = '併發壓測工具 — 戰棋程式課';
export const ACCESS_DENIED_PAGE_TITLE = '權限不足 — 戰棋程式課';

const ACCESS_DENIED_HTML = `<!DOCTYPE html>
<html lang="zh-Hant">
  <head>
    <meta charset="utf-8" />
    <style>
      body {
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans TC", sans-serif;
        max-width: 560px;
        margin: 48px auto;
        padding: 16px;
        line-height: 1.7;
        color: #0f172a;
        background: #f8fafc;
      }
      .card {
        background: #ffffff;
        border: 1px solid #fecaca;
        border-radius: 10px;
        padding: 24px;
      }
      h1 {
        margin: 0 0 12px;
        font-size: 20px;
        color: #991b1b;
      }
      p {
        margin: 8px 0;
        color: #334155;
      }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>權限不足：僅限老師開啟壓測工具</h1>
      <p>無法開啟併發壓測工具（<code>?mode=loadtest</code>）。</p>
      <p>請確認您已登入學校 Google Workspace 老師帳號，且該帳號已加入儲存層試算表的 <code>teachers</code> 分頁。</p>
      <p>如果您是學生，請移除網址列中的 <code>?mode=loadtest</code> 後重新開啟課程工作台。</p>
    </div>
  </body>
</html>`;

/**
 * Route GAS Web App GET requests between the student Workbench and teacher-only LoadTest tool.
 * Keeps default XFrameOptionsMode (no ALLOWALL override).
 */
export function handleDoGet(adapters: DoGetAdapters, e?: DoGetEvent): HtmlOutputHandle {
  const mode = e?.parameter?.mode;
  if (mode === 'loadtest') {
    const email = normalizeEmail(adapters.session.getActiveUserEmail());
    const isTeacher = email.length > 0 && findTeacherEntry(adapters.spreadsheet, email) !== null;
    if (!isTeacher) {
      return adapters.html
        .createHtmlOutput(ACCESS_DENIED_HTML)
        .setTitle(ACCESS_DENIED_PAGE_TITLE)
        .addMetaTag('viewport', 'width=device-width, initial-scale=1');
    }
    return adapters.html
      .createHtmlOutputFromFile(LOADTEST_HTML_FILE)
      .setTitle(LOADTEST_PAGE_TITLE)
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  }

  return adapters.html
    .createHtmlOutputFromFile(WORKBENCH_HTML_FILE)
    .setTitle(WORKBENCH_PAGE_TITLE)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}
