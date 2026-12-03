import type { ToolboxEntry } from '@pt/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeNode, findAll, installFakeDom, textOf } from '../test-support/fake-dom';
import type { ToolboxView } from '../toolbox/toolbox-data';
import { renderToolboxPanel } from './toolbox-panel';

const e = (id: string, extra: Partial<ToolboxEntry> = {}): ToolboxEntry => ({ id, name: `名稱-${id}`, kind: 'function', desc: `說明-${id}`, example: `範例-${id}`, covers: [], ...extra });

beforeEach(() => installFakeDom());
afterEach(() => vi.unstubAllGlobals());

const render = (view: ToolboxView): FakeNode => {
  const root = new FakeNode('div');
  renderToolboxPanel(root as unknown as HTMLElement, view);
  return root;
};

describe('兵書面板', () => {
  it('本關工具：new 的卡片有「新」徽章、review 沒有；顯示名稱、說明、範例與結果', () => {
    const root = render({ newEntries: [e('n1', { result: '→ 3' })], reviewEntries: [e('r1')], learned: [] });
    const cards = findAll(root, (x) => x.className.startsWith('toolbox-entry'));
    expect(cards).toHaveLength(2);
    expect(cards[0]?.className).toContain('is-new');
    expect(cards[1]?.className).not.toContain('is-new');
    expect(findAll(cards[0] as FakeNode, (x) => x.className === 'toolbox-badge').map((x) => x.textContent)).toEqual(['新']);
    expect(findAll(cards[1] as FakeNode, (x) => x.className === 'toolbox-badge')).toHaveLength(0);
    const t = textOf(cards[0] as FakeNode);
    for (const s of ['名稱-n1', '說明-n1', '範例-n1', '→ 3']) expect(t).toContain(s);
  });

  it('範例沒有一鍵複製（沒有任何按鈕）', () => {
    const root = render({ newEntries: [e('n1')], reviewEntries: [e('r1')], learned: [e('l1')] });
    expect(findAll(root, (x) => x.tag === 'button')).toHaveLength(0);
  });

  it('全部已學：摺疊（<details>），數量只算沒有出現在「本關工具」的條目', () => {
    const view: ToolboxView = { newEntries: [e('n1')], reviewEntries: [e('r1')], learned: [e('r1'), e('l1'), e('l2')] };
    const root = render(view);
    const details = findAll(root, (x) => x.tag === 'details');
    expect(details).toHaveLength(1);
    expect(textOf(details[0] as FakeNode)).toContain('其他已學工具（2）');
    const learnedCards = findAll(details[0] as FakeNode, (x) => x.className.startsWith('toolbox-entry'));
    expect(learnedCards.map((c) => c.dataset.entry)).toEqual(['l1', 'l2']);
  });

  it('沒有已學的條目就不顯示摺疊區；本關沒有條目有提示文字', () => {
    const root = render({ newEntries: [], reviewEntries: [], learned: [] });
    expect(findAll(root, (x) => x.tag === 'details')).toHaveLength(0);
    expect(textOf(root)).toContain('沒有列出新的工具');
  });
});
