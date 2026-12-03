/**
 * （注意：示範程式的寫法刻意和任何一關的標準解不同行，避免被建置後的洩漏檢查誤判。）
 *
 * 開發期示範資料（只給 MockStorage 用）：一個班級的 6 份 AI，各自 canAttack 的寫法不同，
 * 讓本機的老師批次結算能跑出有勝有負的結果。
 */

import { applyParams, type ClassAIEntry } from '@pt/contracts';
import { level } from '../level-source';
import { sha256Hex } from '../util/sha256';

const VARIANTS: Array<{ alias: string; body: string }> = [
  { alias: '紅色獅鷲 #01', body: 'return me.range >= distance(me, enemy);' },
  { alias: '藍色獅鷲 #07', body: 'return distance(me, enemy) <= me.range + 1;' },
  { alias: '綠色飛龍 #03', body: 'return distance(me, enemy) < me.range;' },
  { alias: '金色飛龍 #12', body: 'return distance(me, enemy) <= 1;' },
  { alias: '銀色鳳凰 #05', body: 'return true;' },
  { alias: '黑色鳳凰 #09', body: 'return false;' },
];

/** 以關卡起始程式為底，只換掉 canAttack 的函式本體 */
function codeWith(body: string): string {
  // 起始程式在 canAttack 內只放提示註解（契約 v1.3：不回傳值），把 canAttack 整個函式換掉
  const fn = `function canAttack(me, enemy) {\n  ${body}\n}\n`;
  // 起始碼可能含 {{key}} 佔位符：示範資料一律用老師示範版（v0）的值
  const starter = applyParams(level.starterCode, level.params ?? {});
  const replaced = starter.replace(/function canAttack\(me, enemy\) \{[\s\S]*?\n\}\n/, fn);
  return replaced === starter ? fn + starter : replaced;
}

export function demoClassAIs(): ClassAIEntry[] {
  return VARIANTS.map((v, i) => {
    const code = codeWith(v.body);
    return {
      alias: v.alias,
      code,
      codeHash: sha256Hex(code),
      submittedAt: new Date(Date.UTC(2026, 8, 7, 8, i, 0)).toISOString(),
    };
  });
}
