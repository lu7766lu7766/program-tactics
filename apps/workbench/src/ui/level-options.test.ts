import { beforeAll, describe, expect, it } from 'vitest';
import { FakeNode, findAll, installFakeDom } from '../test-support/fake-dom';
import { SEMESTER_LABEL, levelOptionNodes } from './level-options';

beforeAll(installFakeDom);

const row = (id: string, semester: 1 | 2, unit: number) => ({ id, semester, unit, title: `T${id}` });
const text = (e: { unit: number; title: string }) => `第 ${e.unit} 關・${e.title}`;
const nodes = (items: ReturnType<typeof row>[]) => levelOptionNodes(items, text) as unknown as FakeNode[];

describe('levelOptionNodes：關卡選單分組', () => {
  it('只有上學期：維持扁平 <option>，沒有 optgroup', () => {
    const out = nodes([row('s1u1', 1, 1), row('s1u2', 1, 2)]);
    expect(out.map((n) => n.tag)).toEqual(['option', 'option']);
    expect(out.map((n) => n.textContent)).toEqual(['第 1 關・Ts1u1', '第 2 關・Ts1u2']);
  });

  it('只有下學期：同樣維持扁平（不加 optgroup）', () => {
    const out = nodes([row('s2u1', 2, 1), row('s2u2', 2, 2)]);
    expect(out.map((n) => n.tag)).toEqual(['option', 'option']);
  });

  it('空清單回空陣列', () => {
    expect(nodes([])).toEqual([]);
  });

  it('同時有上、下學期：兩個 optgroup（JS 上學期、JS 下學期），option 依序放進對應群組', () => {
    const out = nodes([row('s1u1', 1, 1), row('s1u2', 1, 2), row('s2u1', 2, 1)]);
    expect(out.map((n) => n.tag)).toEqual(['optgroup', 'optgroup']);
    expect(out.map((n) => n.attrs.label)).toEqual(['JS 上學期', 'JS 下學期']);
    expect(SEMESTER_LABEL).toEqual({ 1: 'JS 上學期', 2: 'JS 下學期' });
    expect(out[0]!.children.map((o) => o.tag)).toEqual(['option', 'option']);
    expect(out[0]!.children.map((o) => o.textContent)).toEqual(['第 1 關・Ts1u1', '第 2 關・Ts1u2']);
    expect(out[1]!.children.map((o) => o.textContent)).toEqual(['第 1 關・Ts2u1']);
    expect(findAll(out[1]!, (n) => n.tag === 'option')).toHaveLength(1);
  });

  it('群組順序固定上學期在前；option 的 value 是關卡 id', () => {
    const out = nodes([row('s2u1', 2, 1), row('s1u1', 1, 1)]);
    expect(out.map((n) => n.attrs.label)).toEqual(['JS 上學期', 'JS 下學期']);
    expect((out[1]!.children[0] as unknown as { value: string }).value).toBe('s2u1');
  });
});
