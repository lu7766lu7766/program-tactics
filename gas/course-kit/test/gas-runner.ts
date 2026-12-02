import * as vm from 'node:vm';
import { createFakeGasEnvironment, type FakeGasEnvironment, type FakeGasOptions } from './fake-gas';

export interface LoadedGasContext {
  env: FakeGasEnvironment;
  ctx: vm.Context;
  call<T = unknown>(fnName: string, ...args: unknown[]): T;
}

export function loadGasScripts(
  scripts: Array<{ name: string; code: string }>,
  options: FakeGasOptions = {},
): LoadedGasContext {
  const env = createFakeGasEnvironment(options);
  const ctx = vm.createContext({
    ...env.globals,
    Date,
    Math,
    JSON,
    String,
    Number,
    Boolean,
    Array,
    Object,
    Error,
    RegExp,
  });

  for (const script of scripts) {
    vm.runInContext(script.code, ctx, { filename: script.name });
  }

  return {
    env,
    ctx,
    call<T = unknown>(fnName: string, ...args: unknown[]): T {
      const fn = ctx[fnName];
      if (typeof fn !== 'function') {
        throw new Error(`GAS 環境中找不到函式 ${fnName}()`);
      }
      return (fn as (...callArgs: unknown[]) => T)(...args);
    },
  };
}
