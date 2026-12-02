export const ALIAS_COLORS = [
  '藍色',
  '紅色',
  '綠色',
  '金色',
  '銀色',
  '紫色',
  '橙色',
  '青色',
  '白色',
  '琥珀',
  '翡翠',
  '靛藍',
  '珊瑚',
  '墨綠',
  '月光',
  '星辰',
] as const;

export const ALIAS_CREATURES = [
  '獅鷲',
  '貓頭鷹',
  '狐狸',
  '海豚',
  '水獺',
  '獵鷹',
  '熊貓',
  '刺蝟',
  '松鼠',
  '飛馬',
  '白鶴',
  '山貓',
  '企鵝',
  '海龜',
  '變色龍',
  '獨角獸',
  '雪豹',
  '鯨魚',
] as const;

function formatAlias(color: string, creature: string, num: number): string {
  return `${color}${creature} #${String(num).padStart(2, '0')}`;
}

/**
 * Generate a human-friendly anonymous alias (e.g. "藍色獅鷲 #07") unique within a class.
 */
export function generateUniqueAlias(
  usedAliasesInClass: ReadonlySet<string>,
  randomInt: (maxExclusive: number) => number,
): string {
  for (let attempt = 0; attempt < 64; attempt++) {
    const color = ALIAS_COLORS[randomInt(ALIAS_COLORS.length)] ?? ALIAS_COLORS[0];
    const creature = ALIAS_CREATURES[randomInt(ALIAS_CREATURES.length)] ?? ALIAS_CREATURES[0];
    const num = randomInt(99) + 1;
    const candidate = formatAlias(color, creature, num);
    if (!usedAliasesInClass.has(candidate)) {
      return candidate;
    }
  }

  for (let num = 1; num <= 9999; num++) {
    for (const color of ALIAS_COLORS) {
      for (const creature of ALIAS_CREATURES) {
        const candidate = formatAlias(color, creature, num);
        if (!usedAliasesInClass.has(candidate)) {
          return candidate;
        }
      }
    }
  }

  throw new Error('無法產生不重複的匿名代號');
}
