/**
 * 單位的「印璽」文字：依單位 id 的前綴決定棋子中間的楷書大字。
 *   knight- 騎、archer- 弓、guard- 盾、soldier- 步、slime- 與其他敵方 賊。
 * 顯示名稱（說明文字、無障礙標籤）則直接讀關卡 JSON 單位的 `name` 欄位，不在這裡寫死。
 */

export interface GlyphUnit {
  id: string;
  name: string;
  team: 'player' | 'enemy';
}

const PREFIX_GLYPH: ReadonlyArray<readonly [prefix: string, glyph: string]> = [
  ['knight', '騎'],
  ['archer', '弓'],
  ['guard', '盾'],
  ['soldier', '步'],
  ['slime', '賊'],
];

/** id 的「種類前綴」：`knight-01` → `knight`；沒有連字號時取開頭的英文字母（`knight` → `knight`、`guard2` → `guard`） */
export function unitKind(id: string): string {
  const m = /^[a-z]+/i.exec(id);
  return (m ? m[0] : '').toLowerCase();
}

export function unitGlyph(u: GlyphUnit): string {
  const kind = unitKind(u.id);
  for (const [prefix, glyph] of PREFIX_GLYPH) if (kind === prefix) return glyph;
  if (u.team === 'enemy') return '賊';
  const first = Array.from(u.name.trim())[0];
  return first ?? '兵';
}

/** 顯示名稱：讀單位的 name 欄位；沒有名字時退回 id */
export function unitDisplayName(u: Pick<GlyphUnit, 'id' | 'name'>): string {
  const n = u.name.trim();
  return n === '' ? u.id : n;
}
