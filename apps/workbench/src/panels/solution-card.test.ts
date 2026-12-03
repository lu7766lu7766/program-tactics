import { describe, expect, it } from 'vitest';
import { RpcError } from '../storage/rpc-error';
import { NOT_RELEASED_TEXT, loadSolutionView } from './solution-card';

describe('loadSolutionView：缺課學生查看上一關標準解（呼叫 getSolution）', () => {
  it('呼叫 getSolution(classId, 上一關 id)；已開放 → 回傳程式碼', async () => {
    const calls: Array<[string, string]> = [];
    const v = await loadSolutionView(async (c, l) => {
      calls.push([c, l]);
      return { released: true, code: 'function f() {}' };
    }, 'c1', 'js-s1-u03');
    expect(calls).toEqual([['c1', 'js-s1-u03']]);
    expect(v).toEqual({ kind: 'code', code: 'function f() {}' });
  });

  it('尚未開放 → 「老師尚未開放這關的標準解」', async () => {
    const v = await loadSolutionView(async () => ({ released: false }), 'c1', 'L');
    expect(v).toEqual({ kind: 'not-released', text: '老師尚未開放這關的標準解' });
    expect(NOT_RELEASED_TEXT).toBe('老師尚未開放這關的標準解');
  });

  it('失敗（FORBIDDEN、斷線、過期）→ 中文錯誤，不丟例外', async () => {
    for (const code of ['FORBIDDEN', 'NETWORK', 'AUTH_EXPIRED'] as const) {
      const v = await loadSolutionView(async () => { throw new RpcError(code, 'x'); }, 'c1', 'L');
      expect(v.kind).toBe('error');
    }
  });
});
