import './styles.css';
import { WorkbenchApp } from './app';
import { FakeEngine } from './engine/fake-engine';
import { parseDevParams } from './hints/hint-state';
import { loadLevel } from './level-source';
import { MockStorage } from './storage/mock-storage';
import { SafeLocalKv } from './util/kv';

async function main(): Promise<void> {
  const root = document.getElementById('app');
  if (!root) return;
  const dev = parseDevParams(location.search);
  const kv = new SafeLocalKv();
  const busy = Number(new URLSearchParams(location.search).get('busy'));

  // 開發期：假引擎＋記憶體儲存。串接真引擎（WP1）與 GAS 儲存層（WP3）時只換這兩行。
  const engine = new FakeEngine({ latencyMs: 150 });
  const storage = new MockStorage({ busyFirstN: Number.isFinite(busy) && busy > 0 ? busy : 0, retryAfterMs: 600 });

  const app = new WorkbenchApp({ root, level: loadLevel(dev.level), engine, storage, kv, dev, persistent: kv.persistent });
  await app.start();

  if (import.meta.env.DEV) {
    (window as unknown as { __pt: unknown }).__pt = { app, engine, storage };
  }
}

void main();
