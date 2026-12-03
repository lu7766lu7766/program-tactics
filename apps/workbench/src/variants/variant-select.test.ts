import type { PublicLevel } from '@pt/contracts';
import { describe, expect, it } from 'vitest';
import { accountHash } from '../util/account-kv';
import { sha256Hex } from '../util/sha256';
import { chooseVariantId, studentVariantIndex, variantLabel } from './variant-select';

const lv = (n: number): Pick<PublicLevel, 'id' | 'task'> =>
  ({ id: 'js-s1-u04', task: { functionName: 'f', tests: [], variants: Array.from({ length: n }, (_, i) => ({ id: `v${i + 1}`, params: {}, tests: [] })) } }) as Pick<PublicLevel, 'id' | 'task'>;

describe('studentVariantIndex：依 sha256Hex(levelId:accountHash(email)) 前 8 碼 % N', () => {
  it('公式與設計一致、同一帳號同一關永遠同一版', () => {
    const email = 'student01@example.test';
    const expected = Number.parseInt(sha256Hex(`js-s1-u04:${accountHash(email)}`).slice(0, 8), 16) % 6;
    expect(studentVariantIndex('js-s1-u04', email, 6)).toBe(expected);
    expect(studentVariantIndex('js-s1-u04', email, 6)).toBe(expected);
    expect(studentVariantIndex('js-s1-u04', ' Student01@Example.test ', 6)).toBe(expected); // accountHash 會正規化
  });

  it('不同關卡可以拿到不同版；大量帳號大致平均分到每一版', () => {
    const counts = new Array<number>(6).fill(0);
    for (let i = 0; i < 600; i++) counts[studentVariantIndex('js-s1-u02', `s${i}@example.test`, 6)] = (counts[studentVariantIndex('js-s1-u02', `s${i}@example.test`, 6)] ?? 0) + 1;
    for (const c of counts) expect(c).toBeGreaterThan(60); // 期望 100，容許很大的誤差
    const perLevel = new Set(['js-s1-u01', 'js-s1-u02', 'js-s1-u03', 'js-s1-u04'].map((id) => studentVariantIndex(id, 'a@example.test', 6)));
    expect(perLevel.size).toBeGreaterThan(1);
  });

  it('沒有變體時回 -1；只有一個變體時一律是 0', () => {
    expect(studentVariantIndex('x', 'a@example.test', 0)).toBe(-1);
    expect(studentVariantIndex('x', 'a@example.test', 1)).toBe(0);
  });
});

describe('chooseVariantId', () => {
  const level = lv(6);

  it('學生：依雜湊固定一版（v1…vN），忽略網址的 ?variant=', () => {
    const email = 'student01@example.test';
    const i = studentVariantIndex(level.id, email, 6);
    const picked = chooseVariantId({ level, email, role: 'student' });
    expect(picked).toBe(`v${i + 1}`);
    expect(chooseVariantId({ level, email, role: 'student', requested: 'v3' })).toBe(picked);
    expect(chooseVariantId({ level, email, role: 'student', requested: 'v0' })).toBe(picked);
  });

  it('老師：預設 v0；?variant= 在清單裡才生效，亂填退回 v0', () => {
    const email = 'teacher@example.test';
    expect(chooseVariantId({ level, email, role: 'teacher' })).toBe('v0');
    expect(chooseVariantId({ level, email, role: 'teacher', requested: 'v3' })).toBe('v3');
    expect(chooseVariantId({ level, email, role: 'teacher', requested: 'v99' })).toBe('v0');
    expect(chooseVariantId({ level, email, role: 'teacher', requested: null })).toBe('v0');
  });

  it('關卡沒有變體：學生退回 v0', () => {
    expect(chooseVariantId({ level: lv(0), email: 'a@example.test', role: 'student' })).toBe('v0');
  });

  it('variantLabel：v0 標示示範版', () => {
    expect(variantLabel('v0')).toContain('示範');
    expect(variantLabel('v3')).toBe('v3');
  });
});
