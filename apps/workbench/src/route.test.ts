import { describe, expect, it } from 'vitest';
import { readQuery, viewFromQuery } from './route';

describe('viewFromQuery', () => {
  it('?view=teacher → teacher，其他 → student', () => {
    expect(viewFromQuery(new URLSearchParams('view=teacher'))).toBe('teacher');
    expect(viewFromQuery(new URLSearchParams('view=student'))).toBe('student');
    expect(viewFromQuery(new URLSearchParams(''))).toBe('student');
    expect(viewFromQuery(new URLSearchParams('view=Teacher'))).toBe('student');
  });
});

describe('readQuery', () => {
  it('不在 GAS：直接讀 location.search', async () => {
    const q = await readQuery('?view=teacher&speed=5', {});
    expect(q.get('view')).toBe('teacher');
    expect(q.get('speed')).toBe('5');
  });

  it('在 GAS：用 google.script.url.getLocation 的 parameter（iframe 看不到網址參數）', async () => {
    const env = { google: { script: { url: { getLocation: (cb: (l: unknown) => void) => cb({ parameter: { view: 'teacher' }, parameters: { view: ['teacher'] } }) } } } };
    const q = await readQuery('', env);
    expect(viewFromQuery(q)).toBe('teacher');
  });

  it('getLocation 沒有回應 → 逾時後退回 search', async () => {
    const env = { google: { script: { url: { getLocation: () => undefined } } } };
    const q = await readQuery('?view=teacher', env, 10);
    expect(q.get('view')).toBe('teacher');
  });

  it('getLocation 丟例外 → 退回 search', async () => {
    const env = {
      google: {
        script: {
          url: {
            getLocation: () => {
              throw new Error('x');
            },
          },
        },
      },
    };
    expect((await readQuery('?a=1', env)).get('a')).toBe('1');
  });
});
