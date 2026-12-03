/** vercel.json：建置指令、輸出目錄與安全標頭（CSP）。 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
interface VercelJson {
  buildCommand: string;
  outputDirectory: string;
  headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
}
const cfg = JSON.parse(readFileSync(resolve(repoRoot, 'vercel.json'), 'utf8')) as VercelJson;
const header = (key: string): string => cfg.headers.flatMap((h) => h.headers).find((h) => h.key === key)?.value ?? '';

function csp(): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const part of header('Content-Security-Policy').split(';')) {
    const [name, ...vals] = part.trim().split(/\s+/);
    if (name) m.set(name, vals);
  }
  return m;
}

describe('vercel.json', () => {
  it('建置指令與輸出目錄', () => {
    expect(cfg.buildCommand).toBe('npm run build -w @pt/workbench');
    expect(cfg.outputDirectory).toBe('apps/workbench/dist');
  });

  it('CSP：script-src 只有自己與 GIS（不開 unsafe-inline）；connect/worker/frame 照規格', () => {
    const p = csp();
    expect(p.get('script-src')).toEqual(["'self'", "'unsafe-eval'", 'https://accounts.google.com/gsi/client']);
    expect(p.get('script-src')).not.toContain("'unsafe-inline'");
    expect(p.get('connect-src')).toEqual(['https://script.google.com', 'https://script.googleusercontent.com', 'https://accounts.google.com']);
    expect(p.get('worker-src')).toEqual(['blob:']);
    expect(p.get('frame-src')).toEqual(['https://accounts.google.com']);
    expect(p.get('style-src')).toContain("'self'");
    expect(p.get('style-src')).toContain("'unsafe-inline'");
    expect(p.get('default-src')).toEqual(["'self'"]);
    expect(p.get('object-src')).toEqual(["'none'"]);
    expect(p.get('frame-ancestors')).toEqual(["'none'"]);
  });

  it('CSP 裡出現的外部主機只有 Google（沒有其他第三方）', () => {
    const hosts = header('Content-Security-Policy').match(/https:\/\/[^\s;]+/g) ?? [];
    expect(hosts.length).toBeGreaterThan(0);
    for (const h of hosts) expect(new URL(h).hostname, h).toMatch(/^(accounts\.google\.com|script\.google\.com|script\.googleusercontent\.com)$/);
  });

  it('其他安全標頭', () => {
    expect(header('X-Content-Type-Options')).toBe('nosniff');
    expect(header('X-Frame-Options')).toBe('DENY');
    expect(header('Cross-Origin-Opener-Policy')).toBe('same-origin-allow-popups'); // GIS 的彈出視窗需要
    expect(header('Referrer-Policy')).not.toBe('');
    expect(header('Permissions-Policy')).not.toContain('identity-credentials-get'); // 不要擋 FedCM
  });
});
