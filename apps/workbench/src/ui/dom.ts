/** 極簡 DOM 輔助：不用框架，用 h() 組元素。文字一律用 textContent，避免 XSS。 */

type Child = Node | string | number | false | null | undefined;
type Props = {
  class?: string;
  text?: string;
  title?: string;
  type?: string;
  disabled?: boolean;
  value?: string;
  id?: string;
  rows?: number;
  placeholder?: string;
  maxLength?: number;
  name?: string;
  href?: string;
  target?: string;
  rel?: string;
  checked?: boolean;
  min?: number | string;
  max?: number | string;
  step?: number | string;
  dataset?: Record<string, string>;
  attrs?: Record<string, string>;
  on?: { [K in keyof HTMLElementEventMap]?: (ev: HTMLElementEventMap[K]) => void };
};

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  const { class: cls, text, dataset, attrs, on, ...rest } = props;
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  for (const [k, v] of Object.entries(rest)) {
    if (v !== undefined) (el as unknown as Record<string, unknown>)[k] = v;
  }
  if (dataset) for (const [k, v] of Object.entries(dataset)) el.dataset[k] = v;
  if (attrs) for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (on) {
    for (const [ev, fn] of Object.entries(on)) el.addEventListener(ev, fn as EventListener);
  }
  append(el, children);
  return el;
}

export function append(parent: Node, children: Child[]): void {
  for (const c of children) {
    if (c === false || c === null || c === undefined) continue;
    parent.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c)));
  }
}

export function clear(el: Element): void {
  while (el.firstChild) el.removeChild(el.firstChild);
}

export function setChildren(el: Element, ...children: Child[]): void {
  clear(el);
  append(el, children);
}
