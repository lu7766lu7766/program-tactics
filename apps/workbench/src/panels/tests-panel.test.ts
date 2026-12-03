import type { PublicLevel, TestReport } from '@pt/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeEngineLevel } from '../engine/fake-level';
import { FakeNode, findAll, installFakeDom, textOf } from '../test-support/fake-dom';
import { renderTestsPanel } from './tests-panel';

beforeEach(() => installFakeDom());
afterEach(() => vi.unstubAllGlobals());

const level = fakeEngineLevel as PublicLevel;
const render = (st: Parameters<typeof renderTestsPanel>[2]): FakeNode => {
  const root = new FakeNode('div');
  renderTestsPanel(root as unknown as HTMLElement, level, st);
  return root;
};

describe('測資面板：還沒執行時就列出自己這一版的題目', () => {
  it('每一題都列出 label 與基本／挑戰標記，不顯示通過或失敗；角落小字「題組 vN」', () => {
    const root = render({ variantId: 'v3', report: null, reportCode: '', running: false, stale: false });
    const rows = findAll(root, (x) => x.className.startsWith('test-row'));
    expect(rows.map((r) => r.dataset.testId)).toEqual(level.task.tests.map((t) => t.id));
    for (const [i, t] of level.task.tests.entries()) expect(textOf(rows[i] as FakeNode)).toContain(t.label);
    for (const r of rows) {
      expect(r.className).toContain('pending');
      expect(r.className).not.toMatch(/\b(pass|fail)\b/);
    }
    expect(findAll(root, (x) => x.dataset.role === 'variant-tag').map((x) => x.textContent)).toEqual(['題組 v3']);
  });

  it('執行後顯示結果，角落仍標示題組', () => {
    const report: TestReport = {
      levelId: level.id,
      usedSkeleton: false,
      variantId: 'v3',
      results: level.task.tests.map((t) => ({ id: t.id, passed: true, message: '通過' })),
      basicPassed: 3,
      basicTotal: 3,
      hardPassed: 1,
      hardTotal: 1,
      actionPoints: 4,
    };
    const root = render({ variantId: 'v3', report, reportCode: '', running: false, stale: false });
    expect(findAll(root, (x) => x.className.startsWith('test-row pass'))).toHaveLength(level.task.tests.length);
    expect(findAll(root, (x) => x.dataset.role === 'variant-tag')).toHaveLength(1);
    expect(findAll(root, (x) => x.dataset.role === 'tests-preview')).toHaveLength(0);
  });

  it('沒給 variantId 就不顯示題組標示', () => {
    const root = render({ report: null, reportCode: '', running: false, stale: false });
    expect(findAll(root, (x) => x.dataset.role === 'variant-tag')).toHaveLength(0);
  });
});
