import { describe, expect, it } from 'vitest';
import studentCode from '../student-sheet/StudentCode.js?raw';

import u01Starter from '../units/u01/starter.js?raw';
import u01Skeleton from '../units/u01/skeleton.js?raw';
import u01Solution from '../units/u01/solution.js?raw';

import u02Starter from '../units/u02/starter.js?raw';
import u02Skeleton from '../units/u02/skeleton.js?raw';
import u02Solution from '../units/u02/solution.js?raw';

import u03Starter from '../units/u03/starter.js?raw';
import u03Skeleton from '../units/u03/skeleton.js?raw';
import u03Solution from '../units/u03/solution.js?raw';

import u04Starter from '../units/u04/starter.js?raw';
import u04Skeleton from '../units/u04/skeleton.js?raw';
import u04Solution from '../units/u04/solution.js?raw';

interface AntiLeakSpec {
  unitId: 'u01' | 'u02' | 'u03' | 'u04';
  starter: string;
  skeleton: string;
  solution: string;
  /** 保底骨架唯一空格的正確答案（供測試對照防洩題） */
  skeletonAnswer: string;
}

const ANTI_LEAK_SPECS: AntiLeakSpec[] = [
  {
    unitId: 'u01',
    starter: u01Starter,
    skeleton: u01Skeleton,
    solution: u01Solution,
    skeletonAnswer: '主將已就緒！',
  },
  {
    unitId: 'u02',
    starter: u02Starter,
    skeleton: u02Skeleton,
    solution: u02Solution,
    skeletonAnswer: '結束回合',
  },
  {
    unitId: 'u03',
    starter: u03Starter,
    skeleton: u03Skeleton,
    solution: u03Solution,
    skeletonAnswer: 'x + 3',
  },
  {
    unitId: 'u04',
    starter: u04Starter,
    skeleton: u04Skeleton,
    solution: u04Solution,
    skeletonAnswer: 'nextY + 2',
  },
];

const BOILERPLATE_PREFIXES = [
  'function',
  'constbook=ss||',
  "constboard=book.getSheetByName('棋盤')",
  "constunits=book.getSheetByName('單位資料')",
];

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

function extractCommentsNormalized(source: string): string {
  const blocks = source.match(/\/\*[\s\S]*?\*\/|\/\/.*$/gm) ?? [];
  return blocks.join('\n').replace(/\s+/g, '');
}

function extractSolutionKeyLines(solution: string): string[] {
  const codeOnly = stripComments(solution);
  const snippets = new Set<string>();

  for (const rawLine of codeOnly.split(/\r?\n/)) {
    const compact = rawLine.replace(/\s+/g, '');
    if (compact.length < 15) continue;
    if (BOILERPLATE_PREFIXES.some((prefix) => compact.startsWith(prefix))) continue;

    snippets.add(compact);

    // 同步取出去掉 `const x =` / `return` 與結尾分號的核心運算式，避免註解改寫成半行呼叫仍漏網
    const core = compact
      .replace(/^(?:const|let|var)[A-Za-z0-9_$]+=/, '')
      .replace(/^return/, '')
      .replace(/;$/, '');
    if (core.length >= 15) {
      snippets.add(core);
    }
  }

  return [...snippets];
}

function extractLineComment(line: string): string {
  const comments: string[] = [];
  const blockMatches = line.match(/\/\*[\s\S]*?\*\//g) ?? [];
  comments.push(...blockMatches);

  const withoutBlock = line.replace(/\/\*[\s\S]*?\*\//g, '');
  const lineMatch = withoutBlock.match(/\/\/(.*)$/);
  if (lineMatch) {
    comments.push(lineMatch[1] ?? '');
  } else if (/^\s*\*/.test(withoutBlock)) {
    comments.push(withoutBlock);
  }
  return comments.join(' ');
}

describe('防洩題驗證（starter / skeleton）', () => {
  const studentCodeComments = extractCommentsNormalized(studentCode);

  describe.each(ANTI_LEAK_SPECS)('單位 $unitId', (spec) => {
    it('starter.js 與 StudentCode.js 的註解不含 solution 關鍵程式碼', () => {
      const keyLines = extractSolutionKeyLines(spec.solution);
      expect(keyLines.length).toBeGreaterThanOrEqual(1);

      const starterComments = extractCommentsNormalized(spec.starter);
      for (const snippet of keyLines) {
        expect(starterComments).not.toContain(snippet);
        expect(studentCodeComments).not.toContain(snippet);
      }
    });

    it('skeleton.js 空格所在行、前後各一行註解與檔頭註解不含正確答案', () => {
      const lines = spec.skeleton.split(/\r?\n/);
      const blankLineIndices = lines
        .map((line, index) => (line.includes('______') ? index : -1))
        .filter((index) => index !== -1);

      expect(blankLineIndices).toHaveLength(1);
      const blankIdx = blankLineIndices[0]!;
      const answerCompact = spec.skeletonAnswer.replace(/\s+/g, '');

      // 1. 空格行本身（含註解）不可出現答案
      const blankLine = lines[blankIdx] ?? '';
      expect(blankLine).not.toContain(spec.skeletonAnswer);
      expect(blankLine.replace(/\s+/g, '')).not.toContain(answerCompact);

      // 2. 空格行與前後各一行的註解不可出現答案
      for (const idx of [blankIdx - 1, blankIdx, blankIdx + 1]) {
        if (idx < 0 || idx >= lines.length) continue;
        const comment = extractLineComment(lines[idx] ?? '');
        expect(comment).not.toContain(spec.skeletonAnswer);
        expect(comment.replace(/\s+/g, '')).not.toContain(answerCompact);
      }

      // 3. 檔頭註解（第一個 function 宣告之前）不可直接寫出答案字串
      const firstFnIdx = lines.findIndex((line) => /^\s*function\s+/.test(line));
      const header = lines.slice(0, firstFnIdx === -1 ? lines.length : firstFnIdx).join('\n');
      expect(header).not.toContain(spec.skeletonAnswer);
      expect(header.replace(/\s+/g, '')).not.toContain(answerCompact);
    });
  });
});
