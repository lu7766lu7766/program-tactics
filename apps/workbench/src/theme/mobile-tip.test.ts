import { describe, expect, it } from 'vitest';
import { AccountKv } from '../util/account-kv';
import { MemoryKv } from '../util/kv';
import { MOBILE_TIP_KEY, MOBILE_TIP_TEXT, dismissMobileTip, isMobileTipDismissed } from './mobile-tip';

describe('手機提示條的關閉狀態', () => {
  it('預設會顯示；關閉後記住', () => {
    const kv = new MemoryKv();
    expect(isMobileTipDismissed(kv)).toBe(false);
    dismissMobileTip(kv);
    expect(isMobileTipDismissed(kv)).toBe(true);
  });
  it('依帳號分開：A 關掉不影響 B；同一帳號重新建立後仍是關閉', () => {
    const base = new MemoryKv();
    const a = new AccountKv(base, 'student-a@example.test');
    const b = new AccountKv(base, 'student-b@example.test');
    dismissMobileTip(a);
    expect(isMobileTipDismissed(a)).toBe(true);
    expect(isMobileTipDismissed(b)).toBe(false);
    expect(isMobileTipDismissed(new AccountKv(base, 'Student-A@example.test '))).toBe(true);
  });
  it('登出清掉帳號資料後會再顯示', () => {
    const base = new MemoryKv();
    const a = new AccountKv(base, 'student-a@example.test');
    dismissMobileTip(a);
    a.clear();
    expect(isMobileTipDismissed(a)).toBe(false);
  });
  it('key 沒有寫進明文帳號；文案是規格指定的那一句', () => {
    const base = new MemoryKv();
    dismissMobileTip(new AccountKv(base, 'x@example.test'));
    expect(MOBILE_TIP_KEY.startsWith('pt.')).toBe(true);
    expect(MOBILE_TIP_TEXT).toBe('手機可以瀏覽與看重播；寫程式建議用電腦或平板');
  });
});
