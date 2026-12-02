import { describe, expect, it } from 'vitest';
import {
  ACCESS_DENIED_PAGE_TITLE,
  LOADTEST_HTML_FILE,
  LOADTEST_PAGE_TITLE,
  SHEET_NAMES,
  TEACHERS_HEADERS,
  WORKBENCH_HTML_FILE,
  WORKBENCH_PAGE_TITLE,
  handleDoGet,
} from '../src';
import { createFakeAdapters, createFakeHtmlService } from './fake-adapters';

describe('doGet 路由與權限控制', () => {
  it('預設與非 loadtest 模式皆回傳 Workbench，並設定標題與 viewport', () => {
    const ctx = createFakeAdapters('student01@example.edu');
    const html = createFakeHtmlService();

    for (const event of [undefined, {}, { parameter: {} }, { parameter: { mode: 'workbench' } }]) {
      handleDoGet(
        {
          html,
          spreadsheet: ctx.adapters.spreadsheet,
          session: ctx.adapters.session,
        },
        event,
      );
    }

    expect(html.outputs).toHaveLength(4);
    for (const out of html.outputs) {
      expect(out.kind).toBe('file');
      expect(out.source).toBe(WORKBENCH_HTML_FILE);
      expect(out.title).toBe(WORKBENCH_PAGE_TITLE);
      expect(out.metaTags).toEqual([{ name: 'viewport', content: 'width=device-width, initial-scale=1' }]);
    }
  });

  it('mode=loadtest 時，老師帳號可開啟 LoadTest.html', () => {
    const ctx = createFakeAdapters('Teacher01@example.edu');
    ctx.adapters.spreadsheet
      .ensureSheet(SHEET_NAMES.teachers, TEACHERS_HEADERS)
      .appendRow(['teacher01@example.edu', 'class-101', '王老師']);
    const html = createFakeHtmlService();

    handleDoGet(
      {
        html,
        spreadsheet: ctx.adapters.spreadsheet,
        session: ctx.adapters.session,
      },
      { parameter: { mode: 'loadtest' } },
    );

    expect(html.outputs).toHaveLength(1);
    expect(html.outputs[0]).toEqual({
      kind: 'file',
      source: LOADTEST_HTML_FILE,
      title: LOADTEST_PAGE_TITLE,
      metaTags: [{ name: 'viewport', content: 'width=device-width, initial-scale=1' }],
    });
  });

  it('mode=loadtest 時，非老師（學生或無 email）會被拒絕且不載入 LoadTest.html', () => {
    const ctx = createFakeAdapters('student01@example.edu');
    ctx.adapters.spreadsheet
      .ensureSheet(SHEET_NAMES.teachers, TEACHERS_HEADERS)
      .appendRow(['teacher01@example.edu', 'class-101', '王老師']);
    const html = createFakeHtmlService();

    handleDoGet(
      {
        html,
        spreadsheet: ctx.adapters.spreadsheet,
        session: ctx.adapters.session,
      },
      { parameter: { mode: 'loadtest' } },
    );

    ctx.setActiveEmail('');
    handleDoGet(
      {
        html,
        spreadsheet: ctx.adapters.spreadsheet,
        session: ctx.adapters.session,
      },
      { parameter: { mode: 'loadtest' } },
    );

    expect(html.outputs).toHaveLength(2);
    for (const out of html.outputs) {
      expect(out.kind).toBe('html');
      expect(out.source).toContain('權限不足');
      expect(out.source).not.toContain('開始併發壓測');
      expect(out.title).toBe(ACCESS_DENIED_PAGE_TITLE);
      expect(out.metaTags).toEqual([{ name: 'viewport', content: 'width=device-width, initial-scale=1' }]);
    }
  });
});
