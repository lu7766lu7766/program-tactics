import { describe, expect, it } from 'vitest';
import preflightCode from '../preflight/Preflight.js?raw';
import workerHtml from '../preflight/WorkerCheck.html?raw';
import { loadGasScripts } from './gas-runner';

describe('IT 預檢腳本（preflight）', () => {
  it('正常學生帳號執行項目 1–4，建立並立刻刪除觸發器且只寄信給自己', () => {
    const gas = loadGasScripts([{ name: 'Preflight.js', code: preflightCode }], {
      userEmail: 'student01@example.edu',
      webAppUrl: 'https://script.google.com/a/macros/example.edu/s/AKfycb/exec',
      htmlFiles: { WorkerCheck: workerHtml },
    });

    const results = gas.call<Array<{ id: string; status: string; fallback: string }>>('runPreflightChecks');
    expect(results).toHaveLength(5);

    expect(results[0]?.status).toBe('通過');
    expect(results[1]?.status).toBe('通過');
    expect(results[2]?.status).toBe('通過');
    expect(results[3]?.status).toBe('待開啟驗證');
    expect(results[4]?.status).toBe('待開啟 Web App 測試');

    // 觸發器建立後必須立刻刪除，不可殘留
    expect(gas.env.deletedTriggerIds).toHaveLength(1);
    expect(gas.env.triggers).toHaveLength(0);

    // 寄信只寄給執行帳號本人
    expect(gas.env.sentEmails).toHaveLength(1);
    expect(gas.env.sentEmails[0]?.to).toBe('student01@example.edu');

    // 每個項目都必須有「被擋時的降級方案」
    for (const item of results) {
      expect(item.fallback.trim().length).toBeGreaterThan(10);
    }

    // 結果已寫入「預檢結果」分頁
    const sheet = gas.env.spreadsheet.getSheetByName('預檢結果');
    expect(sheet).not.toBeNull();
    const rows = sheet!.getDataRange().getValues();
    expect(rows).toHaveLength(6); // 1 標題列 + 5 檢查列
    expect(rows[0]?.[6]).toBe('被擋時的降級方案');
  });

  it('doGet 回傳 WorkerCheck.html，且 recordWebAppAndWorkerResult 回寫項目 4 與 5', () => {
    const gas = loadGasScripts([{ name: 'Preflight.js', code: preflightCode }], {
      userEmail: 'student01@example.edu',
      webAppUrl: 'https://script.google.com/a/macros/example.edu/s/AKfycb/exec',
      htmlFiles: { WorkerCheck: workerHtml },
    });

    gas.call('runPreflightChecks');

    const htmlOut = gas.call<{ getContent(): string }>('doGet');
    const htmlContent = htmlOut.getContent();
    expect(htmlContent).toContain('Blob');
    expect(htmlContent).toContain('URL.createObjectURL');
    expect(htmlContent).toContain('new Worker');
    expect(htmlContent).toContain('google.script.run');
    expect(htmlContent).toContain('recordWebAppAndWorkerResult');

    const cbRes = gas.call<{ ok: boolean; workerOk: boolean }>('recordWebAppAndWorkerResult', {
      workerOk: true,
      detail: 'sum=42, tag=gas-preflight',
    });
    expect(cbRes.ok).toBe(true);
    expect(cbRes.workerOk).toBe(true);

    const sheet = gas.env.spreadsheet.getSheetByName('預檢結果')!;
    const rows = sheet.getDataRange().getValues();
    expect(rows[4]?.[2]).toBe('通過'); // 項目 4
    expect(rows[5]?.[2]).toBe('通過'); // 項目 5
  });

  it('觸發器、MailApp 或 Blob Worker 被擋時記錄失敗並保留降級方案', () => {
    const gas = loadGasScripts([{ name: 'Preflight.js', code: preflightCode }], {
      userEmail: 'student01@example.edu',
      blockTriggers: true,
      blockMail: true,
      htmlFiles: { WorkerCheck: workerHtml },
    });

    const results = gas.call<Array<{ id: string; status: string; fallback: string }>>('runPreflightChecks');
    expect(results[1]?.status).toBe('失敗（被擋）');
    expect(results[1]?.fallback).toContain('觸發器');
    expect(results[2]?.status).toBe('失敗（被擋）');
    expect(results[2]?.fallback).toContain('MailApp');
    expect(results[3]?.status).toBe('尚未部署');
    expect(gas.env.sentEmails).toHaveLength(0);

    gas.call('recordWebAppAndWorkerResult', {
      workerOk: false,
      error: 'SecurityError: Blocked by CSP',
    });
    const sheet = gas.env.spreadsheet.getSheetByName('預檢結果')!;
    const rows = sheet.getDataRange().getValues();
    expect(rows[5]?.[2]).toBe('失敗（被擋）');
    expect(String(rows[5]?.[3])).toContain('Blocked by CSP');
    expect(String(rows[5]?.[6])).toContain('CSP');
  });
});
