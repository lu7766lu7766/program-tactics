import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Difficulty } from '@pt/contracts';
import { runBattleSync } from '@pt/engine';
import golden from './s1-trace-golden.json';
import { levelFiles } from './load';

/**
 * 上學期 16 關 Trace 金樣本回歸測試（Phase C 規格書第 5 節硬門檻）。
 *
 * 對 js-s1-u01…u16 × （solution、sampleBug、starterCode）× （normal、hard）× seed 1…5
 * 共 16 × 3 × 2 × 5 = 480 組，用 sha256 對 JSON.stringify(trace) 算雜湊，與 s1-trace-golden.json 比對。
 * 任何引擎／契約改動都不得讓這 480 筆雜湊產生一個位元組的差異（v1 關卡行為與亂數序列必須完全不變）。
 *
 * 只有「刻意」改變上學期行為時，才以 UPDATE_S1_GOLDEN=1 重新錄製快照（需要雙方驗收同意）。
 */

const SEEDS = [1, 2, 3, 4, 5] as const;
const DIFFICULTIES: Difficulty[] = ['normal', 'hard'];
const AP = 3;
const SNAPSHOT_URL = new URL('./s1-trace-golden.json', import.meta.url);

const s1Levels = levelFiles.filter((f) => f.level.id.startsWith('js-s1-'));

function computeAll(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const { level } of s1Levels) {
    const codes = { solution: level.solution, sampleBug: level.sampleBug.code, starterCode: level.starterCode };
    for (const [codeName, code] of Object.entries(codes)) {
      for (const difficulty of DIFFICULTIES) {
        for (const seed of SEEDS) {
          const trace = runBattleSync({ level, difficulty, code, actionPointsPerTurn: AP, seed });
          out[`${level.id}|${codeName}|${difficulty}|${seed}`] = createHash('sha256').update(JSON.stringify(trace)).digest('hex');
        }
      }
    }
  }
  return out;
}

const snapshot = golden as Record<string, string>;

describe('上學期 16 關 Trace 金樣本回歸（sha256）', () => {
  const actual = computeAll();

  if (readEnv('UPDATE_S1_GOLDEN') === '1') {
    it('重新錄製金樣本快照', () => {
      writeFileSync(SNAPSHOT_URL, JSON.stringify(actual, null, 2) + '\n');
      expect(Object.keys(actual)).toHaveLength(480);
    });
    return;
  }

  it('涵蓋上學期 16 關，共 480 筆（16 關 × 3 份程式 × 2 難度 × 5 seed）', () => {
    expect(s1Levels).toHaveLength(16);
    expect(Object.keys(actual)).toHaveLength(480);
    expect(Object.keys(snapshot).sort()).toEqual(Object.keys(actual).sort());
  });

  it.each(Object.keys(actual).sort())('%s：Trace 雜湊與金樣本一致', (key) => {
    expect(actual[key]).toBe(snapshot[key]);
  });
});

/** 讀環境變數（專案沒有 @types/node，經 globalThis 取得 process） */
function readEnv(name: string): string | undefined {
  const p = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  return p?.env?.[name];
}
