import { describe, expect, it } from 'vitest';
import { configProblem, readConfig } from './config';

describe('readConfig／configProblem', () => {
  it('空字串與空白視為沒設定', () => {
    expect(readConfig({ VITE_GAS_API_URL: '  ', VITE_GOOGLE_CLIENT_ID: '', VITE_CONTACT_EMAIL: undefined })).toEqual({ gasApiUrl: null, googleClientId: null, contactEmail: null });
  });

  it('沒有 GAS 網址 → 本機 Mock 模式，不算設定錯誤', () => {
    expect(configProblem(readConfig({}))).toBeNull();
  });

  it('有 GAS 網址但沒有 Client ID → 說明缺什麼；不是 https → 說明', () => {
    expect(configProblem(readConfig({ VITE_GAS_API_URL: 'https://script.google.com/macros/s/x/exec' }))).toContain('VITE_GOOGLE_CLIENT_ID');
    expect(configProblem(readConfig({ VITE_GAS_API_URL: 'http://example.test', VITE_GOOGLE_CLIENT_ID: 'id' }))).toContain('https');
    expect(configProblem(readConfig({ VITE_GAS_API_URL: 'https://script.google.com/macros/s/x/exec', VITE_GOOGLE_CLIENT_ID: 'id' }))).toBeNull();
  });
});
