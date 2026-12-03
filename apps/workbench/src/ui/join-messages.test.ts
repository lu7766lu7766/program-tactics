import type { ClassInfo, JoinClassResult } from '@pt/contracts';
import { describe, expect, it } from 'vitest';
import { submitJoinCode } from '../pages/home-page';
import { RpcError } from '../storage/rpc-error';
import { joinCodeProblem, joinErrorNotice, joinResultNotice, normalizeJoinCode, sortClasses } from './join-messages';

const cls = (over: Partial<ClassInfo> = {}): ClassInfo => ({ classId: 'c1', name: '高一 3 班', myRole: 'student', alias: '藍色獅鷲 #07', archived: false, ...over });

describe('加入代碼輸入檢查', () => {
  it('去空白與連字號、轉大寫', () => {
    expect(normalizeJoinCode(' k7m-2qx ')).toBe('K7M2QX');
    expect(normalizeJoinCode('k7m 2qx')).toBe('K7M2QX');
  });

  it('長度、字元不對 → 中文說明；正確 → null', () => {
    expect(joinCodeProblem('')).toContain('請輸入');
    expect(joinCodeProblem('ABC')).toContain('6 個字元');
    expect(joinCodeProblem('ABCDE0')).toContain('0');
    expect(joinCodeProblem('ABCDEO')).toContain('O');
    expect(joinCodeProblem('ABCDE1')).toContain('1');
    expect(joinCodeProblem('K7M2QX')).toBeNull();
  });
});

describe('JoinClassResult 的每一種結果都有對應的提示', () => {
  it('成功：寫出班名與匿名代號', () => {
    const n = joinResultNotice({ ok: true, class: cls() });
    expect(n.kind).toBe('ok');
    expect(n.text).toContain('高一 3 班');
    expect(n.text).toContain('藍色獅鷲 #07');
  });

  it.each([
    ['NOT_FOUND', 'error', '找不到'],
    ['ARCHIVED', 'error', '已經結束'],
    ['FULL', 'error', '人數已滿'],
    ['ALREADY_MEMBER', 'info', '已經在這個班級'],
  ] as const)('%s → %s「%s」', (reason, kind, text) => {
    const n = joinResultNotice({ ok: false, reason } as JoinClassResult);
    expect(n.kind).toBe(kind);
    expect(n.text).toContain(text);
  });

  it('RATE_LIMITED（例外）：告訴學生要等幾分鐘', () => {
    const n = joinErrorNotice(new RpcError('RATE_LIMITED', '', 9 * 60_000 + 30_000));
    expect(n.kind).toBe('error');
    expect(n.text).toContain('10 分鐘');
    expect(joinErrorNotice(new RpcError('RATE_LIMITED', '', undefined)).text).toContain('1 分鐘');
  });

  it('其他例外（斷線、過期…）→ 加入失敗＋原因', () => {
    expect(joinErrorNotice(new RpcError('NETWORK', '')).text).toContain('連不上伺服器');
    expect(joinErrorNotice(new RpcError('AUTH_EXPIRED', '')).text).toContain('重新登入');
  });
});

describe('submitJoinCode（首頁「加入班級」按鈕的邏輯）', () => {
  const storageReturning = (r: JoinClassResult | Error) => {
    const calls: string[] = [];
    return {
      calls,
      storage: {
        async joinClass(code: string) {
          calls.push(code);
          if (r instanceof Error) throw r;
          return r;
        },
      },
    };
  };

  it('格式錯誤時不呼叫伺服器', async () => {
    const s = storageReturning({ ok: false, reason: 'NOT_FOUND' });
    const r = await submitJoinCode(s.storage, 'abc');
    expect(r.joined).toBe(false);
    expect(r.notice.kind).toBe('error');
    expect(s.calls).toHaveLength(0);
  });

  it('送出正規化後的代碼；成功 → joined', async () => {
    const s = storageReturning({ ok: true, class: cls() });
    const r = await submitJoinCode(s.storage, ' k7m-2qx ');
    expect(s.calls).toEqual(['K7M2QX']);
    expect(r).toMatchObject({ joined: true, notice: { kind: 'ok' } });
  });

  it('各種失敗結果與 RATE_LIMITED 都回對應提示且 joined=false', async () => {
    for (const reason of ['NOT_FOUND', 'ARCHIVED', 'FULL', 'ALREADY_MEMBER'] as const) {
      const r = await submitJoinCode(storageReturning({ ok: false, reason }).storage, 'K7M2QX');
      expect(r.joined, reason).toBe(false);
      expect(r.notice.text, reason).not.toBe('');
    }
    const limited = await submitJoinCode(storageReturning(new RpcError('RATE_LIMITED', '', 4 * 60_000)).storage, 'K7M2QX');
    expect(limited.joined).toBe(false);
    expect(limited.notice.text).toContain('4 分鐘');
  });
});

describe('sortClasses：進行中在前，已結束在後', () => {
  it('依封存與名稱排序', () => {
    const list = [cls({ classId: '1', name: 'B', archived: true }), cls({ classId: '2', name: 'C' }), cls({ classId: '3', name: 'A' })];
    expect(sortClasses(list).map((c) => c.classId)).toEqual(['3', '2', '1']);
  });
});
