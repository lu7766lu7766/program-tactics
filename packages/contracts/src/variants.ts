/**
 * 題目變體的純函式（工作台、引擎測試、content 測試共用；不依賴任何執行環境）。
 * 設計見 docs/design-variants-toolbox.md 第 3 節。
 */

import { BASE_VARIANT_ID, type Level, type PublicLevel, type TestCase, type VariantParams } from './level';

/** 佔位符 `{{key}}`（key 為識別字；大括號內允許前後空白） */
export const PLACEHOLDER_RE = /\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g;

/** 取出文字裡所有佔位符的 key（含重複） */
export function findPlaceholders(text: string): string[] {
  return [...text.matchAll(PLACEHOLDER_RE)].map((m) => m[1] as string);
}

/** 以 params 替換 `{{key}}`；params 裡沒有的 key 原樣保留（content 測試會擋，執行期不丟錯） */
export function applyParams(text: string, params: VariantParams): string {
  return text.replace(PLACEHOLDER_RE, (whole, key: string) =>
    Object.prototype.hasOwnProperty.call(params, key) ? String(params[key]) : whole,
  );
}

/** 本關所有可選的變體 id：v0（老師示範版）加上 variants 的 id，依序 */
export function variantIdsOf(level: Pick<PublicLevel, 'task'>): string[] {
  return [BASE_VARIANT_ID, ...(level.task.variants ?? []).map((v) => v.id)];
}

/**
 * 取得指定變體的「顯示版」關卡：starterCode、hints、skeleton.code、測資 label（以及完整關卡的 solution）
 * 都已替換佔位符，`params` 換成該變體的值，`task.tests` 換成該變體的測資（task.variants 原樣保留）。
 * sampleBug.code 不含佔位符，原樣保留。找不到變體 id 時丟出錯誤。
 *
 * 給 UI 與內容測試用；呼叫引擎時請傳「原始」關卡加 variantId（引擎自己依 variantId 選測資）。
 */
export function resolveLevelVariant<L extends Level | PublicLevel>(level: L, variantId: string = BASE_VARIANT_ID): L {
  let params: VariantParams;
  let tests: TestCase[];
  if (variantId === BASE_VARIANT_ID) {
    params = level.params ?? {};
    tests = level.task.tests;
  } else {
    const v = (level.task.variants ?? []).find((x) => x.id === variantId);
    if (!v) throw new Error(`Unknown variant "${variantId}" for level ${level.id}`);
    params = v.params;
    tests = v.tests;
  }
  const sub = (s: string): string => applyParams(s, params);
  const out = {
    ...level,
    starterCode: sub(level.starterCode),
    params,
    hints: { concept: sub(level.hints.concept), pseudo: sub(level.hints.pseudo), fillIn: sub(level.hints.fillIn) },
    skeleton: { ...level.skeleton, code: sub(level.skeleton.code) },
    task: { ...level.task, tests: tests.map((t) => ({ ...t, label: sub(t.label) })) },
  };
  if ('solution' in level && typeof (level as Level).solution === 'string') {
    (out as unknown as Level).solution = sub((level as Level).solution);
  }
  return out as L;
}

/**
 * 依題目變體取測資：'v0'（或省略）= task.tests，其他 = task.variants 中 id 相符者（引擎、FakeEngine 共用）。
 * 找不到變體 id 時丟出錯誤（傳錯 id 是程式錯誤，不能默默改跑 v0 讓成績與題組對不上）。
 */
export function selectTests(level: Pick<PublicLevel, 'id' | 'task'>, variantId: string | undefined): TestCase[] {
  if (variantId === undefined || variantId === BASE_VARIANT_ID) return level.task.tests;
  const v = (level.task.variants ?? []).find((x) => x.id === variantId);
  if (!v) throw new Error(`Unknown variant "${variantId}" for level ${level.id}`);
  return v.tests;
}
