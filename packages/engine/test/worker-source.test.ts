/**
 * 驗證「inline 打包後的 Worker 原始碼」（worker-source.generated.ts）：
 * 1. 產物是最新的（和現場重新打包的結果一致）。
 * 2. 放進 node:vm 的獨立全域（模擬 DedicatedWorkerGlobalScope）執行，經由 createWorkerEngine 的真實訊息協定，
 *    能跑完範例關卡，且結果和直接呼叫 runBattleSync 完全相同。
 * 3. 學生程式在 Worker 全域裡看不到 postMessage／self／importScripts／fetch／XMLHttpRequest／WebSocket。
 * （真正的 Blob Worker 與牆鐘逾時的實機行為見 scripts/smoke-worker.mjs 與 README 的風險說明。）
 */
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import type { RunBattleInput } from '@pt/contracts';
import { createWorkerEngine, runBattleSync, runTestsSync, type WorkerLike } from '../src';
import { WORKER_SOURCE } from '../src/worker/worker-source.generated';
import { buildWorkerSource } from '../scripts/build-worker.mjs';
import { exampleLevel as level } from './helpers';

type Listener = (ev: { data: unknown }) => void;

/** 在獨立的 vm 全域裡執行 WORKER_SOURCE 的假 Worker；訊息以 microtask 非同步遞送，行為像真的 Worker。 */
class VmWorker implements WorkerLike {
  onmessage: Listener | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  readonly globalObject: Record<string, unknown>;
  private readonly listeners = new Set<Listener>();

  constructor() {
    const scope: Record<string, unknown> = {
      structuredClone,
      postMessage: (data: unknown) => {
        const copy = structuredClone(data);
        queueMicrotask(() => {
          if (!this.terminated) this.onmessage?.({ data: copy });
        });
      },
      addEventListener: (type: string, fn: Listener) => {
        if (type === 'message') this.listeners.add(fn);
      },
      removeEventListener: (type: string, fn: Listener) => {
        if (type === 'message') this.listeners.delete(fn);
      },
      fetch: () => undefined,
      XMLHttpRequest: function () {},
      WebSocket: function () {},
      importScripts: () => undefined,
    };
    scope.self = scope;
    this.globalObject = scope;
    vm.runInNewContext(WORKER_SOURCE, scope);
  }
  postMessage(message: unknown): void {
    const copy = structuredClone(message);
    queueMicrotask(() => {
      for (const l of [...this.listeners]) l({ data: copy });
    });
  }
  terminate(): void {
    this.terminated = true;
  }
}

const battleInput: RunBattleInput = { level, difficulty: 'normal', code: level.solution, actionPointsPerTurn: 3, seed: 7 };
const roundTrip = (v: unknown): unknown => JSON.parse(JSON.stringify(v));

describe('inline 的 Worker 原始碼', () => {
  it('worker-source.generated.ts 是最新的（改了引擎請執行 npm run build:worker -w @pt/engine）', async () => {
    expect(WORKER_SOURCE).toBe(await buildWorkerSource());
  });

  it('是自給自足的單一 IIFE：沒有 import／require／外部檔案參照', () => {
    expect(WORKER_SOURCE.length).toBeGreaterThan(10_000);
    // 單一 IIFE（沒有頂層 import／export），也不會載入其他腳本
    expect(WORKER_SOURCE).toMatch(/^"use strict";\(\(\)=>\{/);
    expect(WORKER_SOURCE.trimEnd()).toMatch(/\}\)\(\);$/);
    expect(WORKER_SOURCE).not.toMatch(/\brequire\s*\(|importScripts\s*\(/);
    expect(WORKER_SOURCE).not.toContain('worker-source.generated');
  });

  it('經由真實訊息協定跑完範例關卡：runBattle 與直接呼叫結果完全相同', async () => {
    const engine = createWorkerEngine({ createWorker: () => new VmWorker() });
    const viaWorker = await engine.runBattle(battleInput);
    expect(viaWorker.result.outcome).toBe('win');
    expect(JSON.stringify(viaWorker)).toBe(JSON.stringify(roundTrip(runBattleSync(battleInput))));
  });

  it('schemaVersion 2 關卡經 Worker 跑生命週期回呼：event 步驟與 getBoard 與直接呼叫結果完全相同', async () => {
    const engine = createWorkerEngine({ createWorker: () => new VmWorker() });
    const code = 'function onBattleStart() { log(JSON.stringify(getBoard())); }\nfunction onTurn() { attack(getEnemies()[0]); }';
    const input: RunBattleInput = { ...battleInput, level: { ...level, schemaVersion: 2 }, code };
    const viaWorker = await engine.runBattle(input);
    expect(viaWorker.schemaVersion).toBe(2);
    expect(viaWorker.steps.some((s) => s.kind === 'event' && s.event === 'onBattleStart')).toBe(true);
    expect(JSON.stringify(viaWorker)).toBe(JSON.stringify(roundTrip(runBattleSync(input))));
  });

  it('runTests／check 也一樣', async () => {
    const engine = createWorkerEngine({ createWorker: () => new VmWorker() });
    const input = { level, code: level.solution, usedSkeleton: false };
    expect(await engine.runTests(input)).toEqual(roundTrip(runTestsSync(input)));
    expect(await engine.check('function f( {')).toMatchObject({ ok: false, raw: expect.stringMatching(/^SyntaxError/) });
    expect(await engine.check(level.solution)).toEqual({ ok: true });
  });

  it('SpecialValue 經 Worker 的 structured clone 後仍是標記物件', async () => {
    const engine = createWorkerEngine({ createWorker: () => new VmWorker() });
    const code = 'function onTurn() {\n  const a = undefined;\n  const b = NaN;\n  log(1);\n}';
    const t = await engine.runBattle({ ...battleInput, code });
    const ex = t.steps.find((s) => s.kind === 'exec' && s.line === 4);
    expect(ex && ex.kind === 'exec' && ex.vars).toEqual({ a: { $special: 'undefined' }, b: { $special: 'NaN' } });
  });

  it('Worker 全域的 postMessage／self／importScripts／fetch／XMLHttpRequest／WebSocket 被鎖成 undefined', async () => {
    const w = new VmWorker();
    const engine = createWorkerEngine({ createWorker: () => w });
    const probe = [
      'function onTurn() {',
      '  const g = (() => {}).constructor("return globalThis")();',
      '  log(["postMessage", "self", "importScripts", "fetch", "XMLHttpRequest", "WebSocket"].map((k) => typeof g[k]).join(","));',
      '  log(Object.keys(g).concat(Object.getOwnPropertyNames(g)).filter((k) => /nonce/i.test(k)).length);',
      '}',
    ].join('\n');
    const t = await engine.runBattle({ ...battleInput, code: probe });
    const logs = t.steps.flatMap((s) => (s.kind === 'log' ? [s.text] : []));
    expect(logs[0]).toBe('undefined,undefined,undefined,undefined,undefined,undefined');
    expect(logs[1]).toBe('0'); // nonce 不在任何全域屬性上
    // 鎖定後不能被學生程式改回來
    expect(w.globalObject.postMessage).toBeUndefined();
    expect(() => {
      'use strict';
      (w.globalObject as Record<string, unknown>).postMessage = () => undefined;
    }).toThrow();
  });
});
