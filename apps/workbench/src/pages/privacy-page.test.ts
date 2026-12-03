import { describe, expect, it } from 'vitest';
import { privacySections } from './privacy-page';

const text = (email: string | null): string => privacySections(email).map((s) => `${s.title}\n${s.body.join('\n')}`).join('\n');

describe('隱私權政策內容', () => {
  it('涵蓋：收集的資料、存放位置、用途、保存期限、刪除申請、未成年人', () => {
    const t = text('contact@example.test');
    for (const k of ['email', '顯示名稱', '匿名代號', '提交', '成績', 'Google 試算表', 'Vercel', '用途', '保存期限', '封存', '刪除', '未成年', '法定代理人']) expect(t, k).toContain(k);
    expect(privacySections(null)).toHaveLength(6);
  });

  it('聯絡信箱來自參數，沒設定時不會出現 undefined／null，也不寫死任何 email', () => {
    expect(text('contact@example.test')).toContain('contact@example.test');
    const without = text(null);
    expect(without).not.toMatch(/undefined|null/);
    expect(without).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
    expect(without).toContain('尚未設定聯絡信箱');
  });

  it('說明不使用追蹤器、自由練習不送資料', () => {
    const t = text(null);
    expect(t).toContain('追蹤器');
    expect(t).toContain('自由練習');
  });
});
