/**
 * 假引擎用：在學生原始碼裡找出「各步驟對應的行號」。
 * 真引擎靠 AST 插樁取得每一行；假引擎只能用 regex 估，足夠讓重播高亮走起來。
 */

import { maskCode } from './fake-syntax';

export interface Anchors {
  fnDecl: number;
  fnParams: string[];
  /** 函式本體第一個陳述式 */
  fnFirst: number;
  returns: Array<{ line: number; text: string }>;
  onTurnDecl: number;
  me: number;
  enemy: number;
  cond: number;
  attack: number;
  move: number;
}

function findRange(lines: string[], re: RegExp): { start: number; end: number } | null {
  const start = lines.findIndex((l) => re.test(l));
  if (start < 0) return null;
  let depth = 0;
  let seen = false;
  for (let i = start; i < lines.length; i += 1) {
    for (const ch of lines[i] as string) {
      if (ch === '{') {
        depth += 1;
        seen = true;
      } else if (ch === '}') depth -= 1;
    }
    if (seen && depth <= 0) return { start, end: i };
  }
  return { start, end: lines.length - 1 };
}

export function findAnchors(code: string, fnName: string): Anchors {
  const masked = maskCode(code).split('\n');
  const decl = findRange(masked, new RegExp(`function\\s+${fnName}\\b`));
  const turn = findRange(masked, /function\s+onTurn\b/);

  const params: string[] = [];
  if (decl) {
    const m = new RegExp(`function\\s+${fnName}\\s*\\(([^)]*)\\)`).exec(masked[decl.start] as string);
    for (const p of (m?.[1] ?? '').split(',')) if (p.trim()) params.push(p.trim());
  }

  const returns: Anchors['returns'] = [];
  let fnFirst = (decl?.start ?? 0) + 1;
  if (decl) {
    let first = true;
    for (let i = decl.start + 1; i < decl.end; i += 1) {
      const t = (masked[i] as string).trim();
      if (t === '' || /^[}\s]*$/.test(t) || /^\}\s*else/.test(t)) continue;
      if (first) {
        fnFirst = i + 1;
        first = false;
      }
      if (/\breturn\b/.test(t)) returns.push({ line: i + 1, text: t });
    }
  }

  const within = (re: RegExp, fallback: number): number => {
    if (!turn) return fallback;
    for (let i = turn.start; i <= turn.end; i += 1) if (re.test(masked[i] as string)) return i + 1;
    return fallback;
  };
  const turnDecl = (turn?.start ?? 0) + 1;
  return {
    fnDecl: (decl?.start ?? 0) + 1,
    fnParams: params.length ? params : ['me', 'enemy'],
    fnFirst,
    returns,
    onTurnDecl: turnDecl,
    me: within(/getSelf\s*\(/, turnDecl),
    enemy: within(/getEnemies\s*\(/, turnDecl),
    cond: within(new RegExp(`\\b${fnName}\\s*\\(`), turnDecl),
    attack: within(/\battack\s*\(/, turnDecl),
    move: within(/\bmoveTo\s*\(/, turnDecl),
  };
}

/** 依 canAttack 的結果挑「這次從哪一行 return」 */
export function pickReturnLine(a: Anchors, result: unknown): number {
  if (a.returns.length === 0) return a.fnFirst;
  const literal = String(result);
  const hit = a.returns.find((r) => new RegExp(`\\breturn\\s+${literal}\\b`).test(r.text));
  return (hit ?? a.returns[a.returns.length - 1])!.line;
}
