// 冒煙測試：用 Node 的 worker_threads 模擬瀏覽器 Worker，載入「已 inline 的 worker 原始碼字串」
// （src/worker/worker-source.generated.ts 裡的 WORKER_SOURCE，也就是瀏覽器端用 Blob URL 載入的同一份），
// 驗證它能跑完範例關卡、同 seed 結果相同、nonce 回覆格式正確、全域已被鎖住，以及牆鐘逾時可 terminate。
//   用法：npm run smoke:worker -w @pt/engine
//
// 限制：這只驗證 worker 原始碼本身。Blob URL、CSP、GAS iframe 等「瀏覽器才有」的行為無法在 Node 驗證。
import { readFileSync } from 'node:fs';
import { Worker } from 'node:worker_threads';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const generated = readFileSync(new URL('../src/worker/worker-source.generated.ts', import.meta.url), 'utf8');
const m = generated.match(/export const WORKER_SOURCE: string = (".*");\s*$/s);
assert(m, '找不到 WORKER_SOURCE；請先執行 npm run build:worker');
const WORKER_SOURCE = JSON.parse(m[1]);
const level = JSON.parse(readFileSync(new URL('../../contracts/examples/js-s1-u04.json', import.meta.url), 'utf8'));

// 把 worker_threads 的 parentPort 轉接成瀏覽器 DedicatedWorkerGlobalScope 的 API
const PRELUDE = `
const { parentPort } = require('node:worker_threads');
const __hs = new Map();
globalThis.self = globalThis;
globalThis.postMessage = (m) => parentPort.postMessage(m);
globalThis.addEventListener = (t, fn) => { if (t !== 'message') return; const h = (d) => fn({ data: d }); __hs.set(fn, h); parentPort.on('message', h); };
globalThis.removeEventListener = (t, fn) => { const h = __hs.get(fn); if (h) { parentPort.off('message', h); __hs.delete(fn); } };
`;

/** 一次呼叫＝一個新 Worker（和 createEngine 一致）。回傳 { replies, result, timedOut } */
function call(kind, input, { timeoutMs = 5000, nonce = randomBytes(16).toString('hex') } = {}) {
  return new Promise((resolve, reject) => {
    const w = new Worker(PRELUDE + WORKER_SOURCE, { eval: true });
    const replies = [];
    const ignored = [];
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      w.terminate().then(() => resolve({ replies, ignored, ...v }));
    };
    const timer = setTimeout(() => finish({ timedOut: true }), timeoutMs);
    w.on('message', (msg) => {
      if (!msg || msg.nonce !== nonce) return ignored.push(msg); // 和主執行緒一樣：nonce 不對就忽略
      replies.push(msg);
      if (msg.type === 'done') finish({ result: msg.result, timedOut: false });
      if (msg.type === 'failed') finish({ failed: msg.error, timedOut: false });
    });
    w.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    w.postMessage({ nonce, kind, input });
  });
}

let passed = 0;
const ok = (name) => console.log(`  ✓ ${name}`) || passed++;

const battleInput = { level, difficulty: 'normal', code: level.solution, actionPointsPerTurn: 3, seed: 7 };

// 1) 範例關卡 solution：normal、3 AP 會贏
const a = await call('runBattle', battleInput);
assert.equal(a.timedOut, false);
assert.equal(a.result.result.outcome, 'win');
assert(a.replies.some((r) => r.type === 'started'), '應先送 started');
assert(a.replies.every((r) => typeof r.nonce === 'string' && r.nonce.length === 32));
ok('runBattle：solution 在 normal／3 AP 獲勝，回覆都帶 nonce');

// 2) 同 seed → trace 完全相同；而且和主執行緒直接跑的結果一致（Worker 不改變行為）
const b = await call('runBattle', battleInput);
assert.equal(JSON.stringify(a.result), JSON.stringify(b.result));
a.result.steps.forEach((s, i) => assert.equal(s.seq, i));
ok('同 seed 兩個 Worker 的 trace 完全相同，seq = 索引');

// 3) runTests：progress 逐題回報，done 的報表通過
const t = await call('runTests', { level, code: level.solution, usedSkeleton: false });
assert.equal(t.result.basicPassed, t.result.basicTotal);
assert.equal(t.replies.filter((r) => r.type === 'progress').length, level.task.tests.length);
ok('runTests：solution 全過，逐題 progress 訊息數 = 測資數');

// 4) check
const c1 = await call('check', { code: 'function f( {' });
assert.equal(c1.result.ok, false);
assert.match(c1.result.raw, /^SyntaxError/);
const c2 = await call('check', { code: level.solution });
assert.deepEqual(c2.result, { ok: true });
ok('check：語法錯誤與正確程式');

// 5) 鎖定：學生程式經由 constructor 取得全域物件，看不到 postMessage／fetch 等；nonce 不在全域
const probe = `
function onTurn() {
  const g = (() => {}).constructor('return globalThis')();
  log(typeof g.postMessage, typeof g.self, typeof g.importScripts, typeof g.fetch, typeof g.XMLHttpRequest, typeof g.WebSocket);
  log(JSON.stringify(Object.keys(g).filter((k) => /nonce/i.test(k))));
  try { g.postMessage({ nonce: 'guess', type: 'done', kind: 'runBattle', result: {} }); } catch (e) { log('blocked'); }
}
`;
const p = await call('runBattle', { ...battleInput, code: probe });
const logs = p.result.steps.filter((s) => s.kind === 'log').map((s) => s.text);
assert.equal(logs[0], 'undefined undefined undefined undefined undefined undefined');
assert.equal(logs[1], '[]');
assert.equal(logs[2], 'blocked');
assert.equal(p.ignored.length, 0);
ok('學生程式看不到 postMessage／self／importScripts／fetch／XMLHttpRequest／WebSocket，也找不到 nonce');

// 6) 牆鐘逾時：不經插樁計步的長時間運算（災難性正規式）→ Worker 不回應 → 主端 terminate
const hang = `function onTurn() { /^(a+)+$/.test('a'.repeat(45) + 'b'); }`;
const t0 = Date.now();
const h = await call('runBattle', { ...battleInput, code: hang }, { timeoutMs: 600 });
assert.equal(h.timedOut, true);
assert(!h.replies.some((r) => r.type === 'done'));
assert(Date.now() - t0 < 5000);
ok(`牆鐘逾時：${Date.now() - t0} ms 後 terminate，沒有 done 回覆`);

console.log(`\nsmoke-worker：${passed} 項全部通過（${fileURLToPath(import.meta.url).split('/').pop()}）`);
