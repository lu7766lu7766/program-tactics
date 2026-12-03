/**
 * 本機開發用的標準解（只給 MockStorage 的 getSolution 用）。
 *
 * 這個檔案只能被 `if (import.meta.env.DEV)` 裡的動態 import 載入，正式打包時整個模組不會進入 bundle
 * （由 dist-leak 測試與建置後的洩漏檢查保證）。用 `?raw` 讀原始 JSON，避開打包時的標準解剝除外掛。
 */

import { applyParams, type Level } from '@pt/contracts';

const raw = import.meta.glob<string>('../../../../content/levels/js-*.json', { eager: true, query: '?raw', import: 'default' });

export const mockSolutions: Record<string, string> = Object.fromEntries(
  Object.values(raw).map((text) => {
    const lv = JSON.parse(text) as Level;
    // 常數型關卡的標準解含 {{key}}：展開成老師示範版（v0），與 gas build.mjs 嵌入的內容一致
    return [lv.id, applyParams(lv.solution, lv.params ?? {})] as const;
  }),
);
