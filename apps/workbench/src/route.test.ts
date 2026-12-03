import { describe, expect, it } from 'vitest';
import { readQuery, viewFromQuery } from './route';

describe('viewFromQuery', () => {
  it('?view=teacher → teacher、?view=privacy → privacy，其他 → student', () => {
    expect(viewFromQuery(new URLSearchParams('view=teacher'))).toBe('teacher');
    expect(viewFromQuery(new URLSearchParams('view=privacy'))).toBe('privacy');
    expect(viewFromQuery(new URLSearchParams('view=student'))).toBe('student');
    expect(viewFromQuery(new URLSearchParams(''))).toBe('student');
    expect(viewFromQuery(new URLSearchParams('view=Teacher'))).toBe('student');
  });
});

describe('readQuery', () => {
  it('直接讀 location.search', () => {
    const q = readQuery('?view=teacher&speed=5');
    expect(q.get('view')).toBe('teacher');
    expect(q.get('speed')).toBe('5');
  });

  it('空字串 → 空參數', () => {
    expect(readQuery('').toString()).toBe('');
  });
});
