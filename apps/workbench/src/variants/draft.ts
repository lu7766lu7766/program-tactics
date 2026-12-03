/**
 * 本機草稿（程式碼存檔）與題目變體的相容處理。
 *
 * key 帶入 variantId：`pt.state.v2.<levelId>.<variantId>`。
 *  - 學生每一關只會有一個變體，key 穩定；
 *  - 老師切換版本時各版本各存各的，不會互相蓋掉，也不會看到別版的數字。
 *
 * 草稿裡另存 `starter`（存檔當時的起始碼）：
 *  - 載入時如果程式碼還等於當時的起始碼（學生沒動過），而現在的起始碼不一樣了（內容更新、換版本的數字），
 *    就直接換成新的起始碼，避免舊數字殘留；學生改過的程式一律保留。
 *
 * 舊版草稿（`pt.state.v1.<levelId>`，沒有變體、也沒有 starter 欄位）的相容規則：
 *  - 只在新 key 還沒有資料時讀一次，讀完搬到新 key 並刪掉舊 key（只會被第一個載入的版本認領）；
 *  - 舊草稿的程式碼如果等於這一關任何版本（含原始的 {{key}} 版）的起始碼 → 視為沒動過，換成新起始碼；
 *  - 其他（學生改過）→ 保留程式碼，但數字仍以新題組為準，學生要自己對一下。
 */
import { applyParams, resolveLevelVariant, variantIdsOf, type PublicLevel } from '@pt/contracts';
import { readJson, writeJson, type KeyValueStore } from '../util/kv';

export const stateKeyOf = (levelId: string, variantId: string): string => `pt.state.v2.${levelId}.${variantId}`;
export const legacyStateKeyOf = (levelId: string): string => `pt.state.v1.${levelId}`;

/** 草稿裡和程式碼有關的欄位（其餘欄位由呼叫端的型別決定） */
export interface DraftCode {
  code: string;
  lastGood: string;
  starter?: string;
}

/** 這一關所有版本可能出現過的起始碼（含未替換佔位符的原始檔） */
export function knownStarters(level: PublicLevel): string[] {
  const out = new Set<string>([level.starterCode]);
  for (const vid of variantIdsOf(level)) out.add(resolveLevelVariant(level, vid).starterCode);
  out.add(applyParams(level.starterCode, level.params ?? {}));
  return [...out];
}

/**
 * 讀出草稿（已套用相容規則）。`fresh` 是沒有任何存檔時的預設值；
 * 回傳的 `loaded` 只含存檔裡有的欄位，呼叫端自己跟 fresh 合併。
 */
export function loadDraft<T extends DraftCode>(
  kv: KeyValueStore,
  args: { level: PublicLevel; variantId: string; starterCode: string },
): Partial<T> {
  const { level, variantId, starterCode } = args;
  const key = stateKeyOf(level.id, variantId);
  let loaded = readJson<Partial<T>>(kv, key, {});
  let migratedLegacy = false;

  if (Object.keys(loaded).length === 0) {
    const legacy = readJson<Partial<T>>(kv, legacyStateKeyOf(level.id), {});
    if (Object.keys(legacy).length > 0) {
      loaded = legacy;
      migratedLegacy = true;
      // 舊草稿沒有 starter 欄位：程式碼等於任何已知起始碼就當作沒動過
      if (typeof legacy.code === 'string' && knownStarters(level).includes(legacy.code)) loaded = { ...legacy, starter: legacy.code } as Partial<T>;
    }
  }

  // 沒動過的草稿（程式碼還等於存檔當時的起始碼），而且起始碼現在不一樣了 → 換成新的起始碼
  if (typeof loaded.starter === 'string' && loaded.starter !== starterCode && loaded.code === loaded.starter) {
    loaded = { ...loaded, code: starterCode, lastGood: starterCode };
  }
  if (migratedLegacy) {
    writeJson(kv, key, { ...loaded, starter: starterCode });
    kv.remove(legacyStateKeyOf(level.id));
  }
  return loaded;
}
