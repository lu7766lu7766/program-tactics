/**
 * Worker 端入口。打包成單一 IIFE 後以字串形式 inline 進主程式（見 scripts/build-worker.mjs），
 * 執行時由主執行緒用 Blob URL 建立 Worker。這個檔案只能 import 純邏輯模組，不可 import index.ts。
 *
 * 防偽造：
 * 1. nonce 只存在這個閉包的區域變數裡，不掛在任何全域物件上。
 * 2. 啟動時先把真正的 postMessage 抓進閉包，再把全域的 postMessage／self／importScripts／fetch／
 *    XMLHttpRequest／WebSocket 等覆寫成 undefined（不可寫、不可設定）。
 *    學生程式另外還會在 compile.ts 被這些名稱的函式參數遮蔽。
 * 3. 即使學生程式繞過遮蔽（例如經由函式的 constructor 取得全域物件）呼叫原型上的 postMessage，
 *    它不知道 nonce，主執行緒會忽略那則訊息。
 */
import { runBattleSync } from '../battle';
import { checkSync } from '../check';
import { runTestsSync } from '../task';
import type { WorkerReply, WorkerRequest } from './protocol';

type Post = (message: WorkerReply) => void;

/** 學生程式不該碰到的 Worker 全域（覆寫成 undefined）。 */
const LOCKED_GLOBALS = [
  'postMessage', 'self', 'importScripts', 'fetch', 'XMLHttpRequest', 'WebSocket',
  'EventSource', 'Worker', 'SharedWorker', 'BroadcastChannel', 'MessageChannel',
  'indexedDB', 'caches', 'close', 'onmessage', 'onmessageerror',
];

function lockdown(g: Record<string, unknown>): void {
  for (const name of LOCKED_GLOBALS) {
    try {
      Object.defineProperty(g, name, { value: undefined, writable: false, configurable: false, enumerable: false });
    } catch {
      /* 某些環境不允許覆寫就算了；nonce 仍然有效 */
    }
  }
}

function describeFailure(e: unknown): string {
  if (e !== null && typeof e === 'object' && 'message' in e) return String((e as { message: unknown }).message);
  return String(e);
}

function handle(req: WorkerRequest, post: Post): void {
  const { nonce } = req;
  post({ nonce, type: 'started' });
  switch (req.kind) {
    case 'runTests': {
      const result = runTestsSync(req.input, (index, r) => post({ nonce, type: 'progress', index, result: r }));
      post({ nonce, type: 'done', kind: 'runTests', result });
      return;
    }
    case 'runBattle':
      post({ nonce, type: 'done', kind: 'runBattle', result: runBattleSync(req.input) });
      return;
    case 'check':
      post({ nonce, type: 'done', kind: 'check', result: checkSync(req.input.code) });
      return;
  }
}

(() => {
  const g = globalThis as unknown as Record<string, unknown>;
  const rawPost = g.postMessage as (m: unknown) => void;
  const addListener = g.addEventListener as (type: string, fn: (ev: { data: unknown }) => void) => void;
  const removeListener = g.removeEventListener as (type: string, fn: (ev: { data: unknown }) => void) => void;
  // 呼叫時用 g 當 this（真正的 Worker 的 postMessage 需要 this 是全域物件）
  const post: Post = (m) => rawPost.call(g, m);

  const onMessage = (ev: { data: unknown }): void => {
    // 只處理第一則訊息：之後不再接收任何輸入
    removeListener.call(g, 'message', onMessage);
    const req = ev.data as WorkerRequest;
    const nonce = req && typeof req.nonce === 'string' ? req.nonce : '';
    lockdown(g);
    try {
      handle(req, post);
    } catch (e) {
      post({ nonce, type: 'failed', error: describeFailure(e) });
    }
  };
  addListener.call(g, 'message', onMessage);
})();
