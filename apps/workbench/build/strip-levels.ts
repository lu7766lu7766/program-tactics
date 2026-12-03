/**
 * Vite 外掛：標準解剝除（WP2 打包的責任，見 docs/CONVENTIONS.md）。
 *
 *  - transform：`content/levels/` 底下所有關卡檔（`index.json` 除外，含日後的 `gas-*`）進入 bundle 之前，刪掉 `solution` 與 `teacherNotes`
 *    （帶 `?raw` 等查詢字串的匯入不處理，那是只給本機 dev 的 mock 用）；
 *  - generateBundle：把產物對照原始標準解掃一遍，只要有任何一行洩漏就讓建置失敗。
 */

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { findLeaks, type LeakSource } from '../src/solution-leak';

const LEVELS_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../../content/levels');

/** content/levels/ 底下的關卡檔名：所有 .json，`index.json`（關卡索引）除外。 */
export function isLevelFileName(name: string): boolean {
  return name.endsWith('.json') && name !== 'index.json';
}

/** Vite 模組 id 是否為 content/levels/ 底下的關卡檔（不含 `?` 查詢字串的匯入由呼叫端先排除）。 */
export function isLevelModuleId(id: string): boolean {
  const m = /\/content\/levels\/([^/]+)$/.exec(id.replace(/\\/g, '/'));
  return m !== null && isLevelFileName(m[1] ?? '');
}

/** 原始完整關卡（含 solution、teacherNotes）：只在建置程序裡讀，絕不進入 bundle */
export function readRawLevels(dir = LEVELS_DIR): LeakSource[] {
  const out: LeakSource[] = [];
  for (const f of readdirSync(dir).sort()) {
    if (!isLevelFileName(f)) continue;
    const lv = JSON.parse(readFileSync(join(dir, f), 'utf8')) as LeakSource;
    if (typeof lv.id === 'string' && typeof lv.solution === 'string') out.push({ ...lv, teacherNotes: Array.isArray(lv.teacherNotes) ? lv.teacherNotes : [] });
  }
  return out;
}

/** 刪掉老師專用欄位（純函式，測試用） */
export function stripLevelJson(jsonText: string): string {
  const lv = JSON.parse(jsonText) as Record<string, unknown>;
  delete lv.solution;
  delete lv.teacherNotes;
  return JSON.stringify(lv);
}

export function stripLevelSecrets(): Plugin {
  return {
    name: 'pt-strip-level-secrets',
    enforce: 'pre',
    transform(code, id) {
      if (id.includes('?')) return null;
      if (!isLevelModuleId(id)) return null;
      return { code: stripLevelJson(code), map: null };
    },
    generateBundle(_options, bundle) {
      const levels = readRawLevels();
      for (const [name, item] of Object.entries(bundle)) {
        const text = item.type === 'chunk' ? item.code : typeof item.source === 'string' ? item.source : new TextDecoder().decode(item.source);
        const leaks = findLeaks(text, levels);
        if (leaks.length > 0) {
          const first = leaks[0];
          this.error(`標準解／老師講義洩漏到打包產物 ${name}：${first?.levelId}（${first?.kind}）「${first?.text}」，共 ${leaks.length} 處。`);
        }
      }
    },
  };
}
