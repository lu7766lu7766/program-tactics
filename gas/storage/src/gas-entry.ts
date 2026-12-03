import type { DoPostEvent } from './adapters';
import { createGasAdapters } from './gas-adapter';
import { handleDoGet, handleDoPost } from './rpc';

// build.mjs 以 esbuild define 注入；只在這裡引用一次，避免標準解在 Code.gs 內重複出現。
const SOLUTIONS: Record<string, string> = __PT_SOLUTIONS__;

export function doGet(): unknown {
  return handleDoGet(createGasAdapters(SOLUTIONS));
}

export function doPost(e?: DoPostEvent): unknown {
  return handleDoPost(createGasAdapters(SOLUTIONS), e);
}
