import type { CheckResult } from '@pt/contracts';
import { checkSyntax } from './compile';

/** 語法檢查（不執行學生程式）。 */
export function checkSync(code: string): CheckResult {
  const r = checkSyntax(code);
  return r.ok ? { ok: true } : { ok: false, line: r.line, column: r.column, raw: r.raw };
}
