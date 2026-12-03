/**
 * 建置後的測試：真的跑一次正式打包（production），掃描產物，確認裡面沒有任何一關的標準解。
 * 這是「標準解不在前端」的最後一道保證（打包外掛 build/strip-levels.ts 在建置時也會檢查，兩邊獨立）。
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { findLeaks, leakCandidateLines } from './solution-leak';
import { indexedLevels, leakLevels, rawLevels } from './test-support/raw-levels';

const workbench = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(workbench, '../..');

let outDir = '';
const files = new Map<string, string>();

function walk(dir: string, base = dir): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p, base) : [relative(base, p)];
  });
}

beforeAll(() => {
  outDir = mkdtempSync(join(tmpdir(), 'pt-dist-'));
  execFileSync(process.execPath, [join(repoRoot, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', outDir, '--emptyOutDir', '--logLevel', 'error'], {
    cwd: workbench,
    // 乾淨的 production 環境：不設任何 VITE_ 變數（Mock 模式）
    env: { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: 'production' },
    encoding: 'utf8',
  });
  for (const f of walk(outDir)) files.set(f, readFileSync(join(outDir, f), 'utf8'));
}, 240_000);

afterAll(() => {
  if (outDir) rmSync(outDir, { recursive: true, force: true });
});

describe('打包產物（dist）不含標準解', () => {
  it('有 index.html 與至少一個 JS 檔（掃描的是真的產物）', () => {
    expect(files.has('index.html')).toBe(true);
    expect([...files.keys()].some((f) => f.endsWith('.js'))).toBe(true);
    expect(rawLevels.length, '每個關卡檔都要有對應的 index 項目').toBe(indexedLevels.length);
    expect(rawLevels.length).toBeGreaterThan(0);
  });

  it('dist/index.html 與所有產物檔都不含任何一關 solution 的程式行（長度 ≥ 15 的非空行）', () => {
    const lineCount = leakLevels.reduce((n, l) => n + leakCandidateLines(l.solution).length, 0);
    expect(lineCount).toBeGreaterThan(10); // 確認有東西可比對
    for (const [name, text] of files) {
      expect(findLeaks(text, leakLevels), `${name} 洩漏標準解`).toEqual([]);
    }
  });

  it('逐行硬比對：標準解獨有的行（不在公開欄位出現過的）一行都不能出現在任何產物檔', () => {
    const all = [...files.values()].join('\n');
    const publicText = (lv: (typeof leakLevels)[number]): string => JSON.stringify({ ...lv, solution: undefined, teacherNotes: undefined });
    let exclusive = 0;
    for (const lv of leakLevels) {
      const pub = publicText(lv);
      for (const line of leakCandidateLines(lv.solution)) {
        const escaped = JSON.stringify(line).slice(1, -1);
        if (pub.includes(escaped)) continue; // 公開欄位也有這一行（起始碼、骨架…）
        exclusive += 1;
        expect(all.includes(line), `${lv.id}：${line}`).toBe(false);
        expect(all.includes(escaped), `${lv.id}：${line}`).toBe(false);
      }
    }
    expect(exclusive).toBeGreaterThan(0);
  });

  it('正向對照：產物裡有公開的關卡資料（起始程式、關卡名稱），掃描器對含標準解的原始 JSON 會報洩漏', () => {
    const all = [...files.values()].join('\n');
    for (const lv of rawLevels) {
      expect(all.includes(lv.title), `${lv.id} 的標題應該在 bundle 裡`).toBe(true);
      expect(all.includes(JSON.stringify(lv.starterCode).slice(1, -1)) || all.includes(lv.starterCode), `${lv.id} 的 starterCode 應該在 bundle 裡`).toBe(true);
    }
    expect(findLeaks(JSON.stringify(rawLevels), leakLevels).length).toBeGreaterThan(0);
  });

  it('老師講義（teacherNotes）也不在產物裡', () => {
    const all = [...files.values()].join('\n');
    for (const lv of rawLevels) for (const n of lv.teacherNotes) expect(all.includes(n), n).toBe(false);
  });

  it('index.html 沒有 inline script、沒有任何外部資源（GIS 腳本是登入畫面執行時才動態載入）', () => {
    const html = files.get('index.html') as string;
    const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
    expect(scripts.length).toBeGreaterThan(0);
    for (const m of scripts) {
      expect(m[1], '每個 <script> 都要有 src').toMatch(/\bsrc="\/[^"]+"/);
      expect((m[2] ?? '').trim(), '沒有 inline script').toBe('');
    }
    expect(html).not.toMatch(/(?:src|href)="https?:/);
    expect(html).not.toContain('accounts.google.com');
    expect(html).not.toMatch(/\son[a-z]+=/); // 沒有 inline 事件處理器
  });

  it('mock 用的標準解模組（只給 dev 用）沒有進入正式打包', () => {
    const all = [...files.values()].join('\n');
    expect(all.includes('mockSolutions')).toBe(false);
    expect(all.includes('?raw')).toBe(false);
  });
});

describe('開發專用的東西不進正式打包', () => {
  it('`?srpgArt=` 美術資料夾覆寫只在開發環境生效：正式 bundle 完全沒有這個參數名稱，網址帶什麼都用 /art/srpg/', () => {
    const js = [...files.entries()].filter(([f]) => f.endsWith('.js'));
    expect(js.length).toBeGreaterThan(0);
    for (const [name, text] of js) expect(text.includes('srpgArt'), `${name} 還讀得到 srpgArt 參數`).toBe(false);
    // 正向對照：預設資料夾還在
    expect(js.some(([, text]) => text.includes('srpg/'))).toBe(true);
  });

  it('測試盤面（terrain-sandbox）與測試用圖（__fixtures__）不在 dist', () => {
    expect([...files.keys()].filter((f) => /terrain-sandbox|__fixtures__/.test(f))).toEqual([]);
    for (const [name, text] of files) expect(/terrain-sandbox|__fixtures__/.test(text), name).toBe(false);
  });
});

describe('打包產物只含網站需要的檔案', () => {
  it('dist 裡沒有任何 .md 檔（內部說明文件放在 art-preview/，不隨網站上線）', () => {
    const md = [...files.keys()].filter((f) => f.toLowerCase().endsWith('.md'));
    expect(md).toEqual([]);
    expect(files.has('art/README.md')).toBe(false);
  });

  it('public/art 與 public 底下也不放 .md 或預覽圖（會被原封不動複製進 dist）', () => {
    const publicDir = join(workbench, 'public');
    const stray = walk(publicDir).filter((f) => /\.md$/i.test(f) || /(^|\/)_preview\./.test(f));
    expect(stray).toEqual([]);
  });

  it('manifest.webmanifest：名稱、主題色與圖示都指向 dist 裡真的有的檔案，index.html 有連結', () => {
    const m = JSON.parse(files.get('manifest.webmanifest') as string) as {
      name: string;
      theme_color: string;
      background_color: string;
      icons: Array<{ src: string; sizes: string }>;
    };
    expect(m.name).toBe('戰棋程式課');
    expect(m.theme_color).toBe('#1E1B18');
    expect(m.background_color).toBe('#EDEBE5');
    expect(m.icons.map((i) => i.sizes).sort()).toEqual(['192x192', '512x512']);
    for (const i of m.icons) expect(files.has(i.src.replace(/^\//, '')), i.src).toBe(true);
    expect(files.get('index.html')).toContain('<link rel="manifest" href="/manifest.webmanifest"');
  });
});
