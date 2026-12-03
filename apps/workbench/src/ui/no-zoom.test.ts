import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { installNoZoom } from './no-zoom';

const workbench = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

type Handler = (e: Event) => void;

function fakeTarget() {
  const handlers = new Map<string, { fn: Handler; opts: unknown }>();
  return {
    handlers,
    addEventListener: ((type: string, fn: Handler, opts?: unknown) => handlers.set(type, { fn, opts })) as Document['addEventListener'],
  };
}

function fakeEvent(touches?: number) {
  let prevented = false;
  const e = { preventDefault: () => (prevented = true), ...(touches === undefined ? {} : { touches: { length: touches } }) } as unknown as Event;
  return { e, prevented: () => prevented };
}

describe('手機防縮放', () => {
  it('index.html 的 viewport 禁止縮放', () => {
    const html = readFileSync(resolve(workbench, 'index.html'), 'utf8');
    const meta = html.match(/<meta name="viewport" content="([^"]+)"/)?.[1] ?? '';
    expect(meta).toContain('maximum-scale=1');
    expect(meta).toContain('user-scalable=no');
  });

  it('擋下 iOS 的雙指手勢事件', () => {
    const t = fakeTarget();
    installNoZoom(t);
    for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
      const ev = fakeEvent();
      t.handlers.get(type)!.fn(ev.e);
      expect(ev.prevented()).toBe(true);
    }
  });

  it('兩指移動被擋、單指捲動不受影響', () => {
    const t = fakeTarget();
    installNoZoom(t);
    const move = t.handlers.get('touchmove')!;
    expect(move.opts).toEqual({ passive: false });
    const two = fakeEvent(2);
    move.fn(two.e);
    expect(two.prevented()).toBe(true);
    const one = fakeEvent(1);
    move.fn(one.e);
    expect(one.prevented()).toBe(false);
  });
});
