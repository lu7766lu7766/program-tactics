/**
 * 假引擎用的語法工具：遮蔽字串／註解、括號配對、全形字元、用 new Function 做最後把關。
 * 錯誤原文模仿 V8（Chrome）的英文訊息，讓中文轉譯器用同樣的輸入開發。
 */

import type { CheckResult } from '@pt/contracts';
import { findFullWidthChars } from '../errors/translate';

/**
 * 把字串內容與註解換成空白（保留換行與引號本身），長度與行列不變。
 * 之後可放心用 regex／括號掃描而不會被字串或註解裡的字元干擾。
 */
export function maskCode(code: string): string {
  const out: string[] = [];
  type Mode = 'code' | 'line' | 'block' | 'single' | 'double' | 'template';
  let mode: Mode = 'code';
  for (let i = 0; i < code.length; i += 1) {
    const ch = code[i] as string;
    const next = code[i + 1];
    if (ch === '\n') {
      out.push('\n');
      if (mode === 'line' || mode === 'single' || mode === 'double') mode = 'code';
      continue;
    }
    switch (mode) {
      case 'code':
        if (ch === '/' && next === '/') {
          mode = 'line';
          out.push(' ', ' ');
          i += 1;
        } else if (ch === '/' && next === '*') {
          mode = 'block';
          out.push(' ', ' ');
          i += 1;
        } else {
          if (ch === "'") mode = 'single';
          else if (ch === '"') mode = 'double';
          else if (ch === '`') mode = 'template';
          out.push(ch);
        }
        break;
      case 'line':
        out.push(' ');
        break;
      case 'block':
        if (ch === '*' && next === '/') {
          mode = 'code';
          out.push(' ', ' ');
          i += 1;
        } else out.push(' ');
        break;
      default: {
        const quote = mode === 'single' ? "'" : mode === 'double' ? '"' : '`';
        if (ch === '\\') {
          out.push(' ', next === '\n' ? '\n' : ' ');
          i += 1;
        } else if (ch === quote) {
          mode = 'code';
          out.push(ch);
        } else out.push(' ');
      }
    }
  }
  return out.join('');
}

export function hasInfiniteLoop(masked: string): boolean {
  return /\bwhile\s*\(\s*(?:true|1)\s*\)/.test(masked) || /\bfor\s*\(\s*;\s*;\s*\)/.test(masked);
}

export function hasLoop(masked: string): boolean {
  return /\b(?:while|for|do)\b/.test(masked);
}

const PAIRS: Record<string, string> = { ')': '(', ']': '[', '}': '{' };

export function checkSyntax(code: string): CheckResult {
  // 1. 全形字元
  const fw = findFullWidthChars(code)[0];
  if (fw) return { ok: false, line: fw.line, column: fw.column, raw: 'Invalid or unexpected token' };

  // 2. 括號配對
  const masked = maskCode(code);
  const stack: Array<{ ch: string; line: number; col: number }> = [];
  let line = 1;
  let col = 0;
  for (const ch of masked) {
    col += 1;
    if (ch === '\n') {
      line += 1;
      col = 0;
    } else if (ch === '(' || ch === '[' || ch === '{') {
      stack.push({ ch, line, col });
    } else if (ch === ')' || ch === ']' || ch === '}') {
      const top = stack.pop();
      if (top && top.ch === '(' && ch !== ')') {
        // 呼叫的括號還沒關就遇到別的收尾符號：V8 報 "missing ) after argument list"
        return { ok: false, line: top.line, column: top.col, raw: 'missing ) after argument list' };
      }
      if (!top || top.ch !== PAIRS[ch]) {
        return { ok: false, line, column: col, raw: `Unexpected token '${ch}'` };
      }
    }
  }
  const open = stack[stack.length - 1];
  if (open) {
    const lastLine = code.split('\n').length;
    // 函式呼叫缺 )：V8 在遇到下一個不合法的 token 時報 "missing ) after argument list"
    if (open.ch === '(') return { ok: false, line: open.line, column: open.col, raw: 'missing ) after argument list' };
    return { ok: false, line: lastLine, column: null, raw: 'Unexpected end of input' };
  }

  // 3. 交給 JS 解析器最後把關（只解析、不執行）
  try {
    new Function(code);
    return { ok: true };
  } catch (e) {
    const raw = e instanceof Error ? e.message : String(e);
    return { ok: false, line: null, column: null, raw };
  }
}
