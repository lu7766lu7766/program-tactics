// 專案沒有安裝 @types/node；建置外掛與建置後的測試只用到下面這幾個函式，這裡補最小宣告。
declare module 'node:fs' {
  export function readdirSync(path: string): string[];
  export function readFileSync(path: string, encoding: 'utf8'): string;
  export function mkdtempSync(prefix: string): string;
  export function writeFileSync(path: string, data: string, encoding: 'utf8'): void;
  export function rmSync(path: string, opts?: { recursive?: boolean; force?: boolean }): void;
  export function existsSync(path: string): boolean;
  export function statSync(path: string): { isDirectory(): boolean; isFile(): boolean; size: number };
  export function createReadStream(path: string): { pipe(dest: unknown): unknown };
}
declare module 'node:path' {
  export function join(...parts: string[]): string;
  export function resolve(...parts: string[]): string;
  export function dirname(p: string): string;
  export function relative(from: string, to: string): string;
  export function extname(p: string): string;
  export function normalize(p: string): string;
}
declare module 'node:url' {
  export function fileURLToPath(url: string | URL): string;
}
declare module 'node:os' {
  export function tmpdir(): string;
}
declare module 'node:child_process' {
  export function execFileSync(
    file: string,
    args: string[],
    opts?: { cwd?: string; env?: Record<string, string | undefined>; encoding?: 'utf8'; stdio?: 'pipe' | 'inherit' },
  ): string;
}
declare const process: { execPath: string; env: Record<string, string | undefined> };
