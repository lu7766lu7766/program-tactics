/** 極簡假 DOM：只夠 h()／setChildren 組出元素樹並讀回文字（專案測試環境是 node，沒有 jsdom）。 */
import { vi } from 'vitest';

export class FakeNode {
  tag = '';
  children: FakeNode[] = [];
  firstChild: FakeNode | null = null;
  className = '';
  textContent = '';
  hidden = false;
  dataset: Record<string, string> = {};
  attrs: Record<string, string> = {};
  constructor(tag = '') {
    this.tag = tag;
  }
  setAttribute(k: string, v: string): void {
    this.attrs[k] = v;
  }
  addEventListener(): void {}
  appendChild(c: FakeNode): FakeNode {
    this.children.push(c);
    this.firstChild = this.children[0] ?? null;
    return c;
  }
  removeChild(c: FakeNode): FakeNode {
    this.children = this.children.filter((x) => x !== c);
    this.firstChild = this.children[0] ?? null;
    return c;
  }
}

export function installFakeDom(): void {
  vi.stubGlobal('document', {
    createElement: (tag: string) => new FakeNode(tag),
    createTextNode: (text: string) => Object.assign(new FakeNode('#text'), { textContent: text }),
  });
}

/** 元素樹所有文字（先自己的 textContent，再依序子節點） */
export function textOf(n: FakeNode): string {
  return [n.textContent, ...n.children.map(textOf)].filter((s) => s !== '').join(' ');
}

/** 找出所有符合條件的後代 */
export function findAll(n: FakeNode, pred: (x: FakeNode) => boolean): FakeNode[] {
  return [...(pred(n) ? [n] : []), ...n.children.flatMap((c) => findAll(c, pred))];
}
