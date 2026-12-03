/**
 * Vite 外掛：只在 dev 與 `vite preview` 提供 `test-fixtures/` 資料夾（網址 `/__fixtures__/…`），給前端實測用
 * （例如自製的 SRPG 佔位圖，網址加 `?srpgArt=/__fixtures__/srpg/`）。
 * 外掛只掛在 dev／preview 伺服器上，不參與 `vite build`，所以不會進 dist，也不放進 public/。
 */

import { createReadStream, existsSync, statSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Connect, Plugin } from 'vite';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../test-fixtures');
const PREFIX = '/__fixtures__/';
const TYPES: Record<string, string> = { '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml' };

/** 網址 → 資料夾裡的檔案路徑；不在資料夾內（含 `..` 跳脫）回 null */
export function fixturePath(url: string, root = ROOT): string | null {
  const path = decodeURIComponent((url.split('?')[0] ?? '').slice(PREFIX.length));
  const full = normalize(join(root, path));
  return full.startsWith(root + '/') || full === root ? full : null;
}

const middleware: Connect.NextHandleFunction = (req, res, next) => {
  const url = (req as { url?: string }).url ?? '';
  if (!url.startsWith(PREFIX)) return next();
  let file: string | null = null;
  try {
    file = fixturePath(url);
  } catch {
    file = null;
  }
  if (!file || !existsSync(file) || !statSync(file).isFile() || !(extname(file) in TYPES)) {
    res.statusCode = 404;
    res.end('not found');
    return;
  }
  res.setHeader('Content-Type', TYPES[extname(file)] as string);
  res.setHeader('Cache-Control', 'no-cache');
  createReadStream(file).pipe(res);
};

export function serveTestFixtures(): Plugin {
  return {
    name: 'pt-serve-test-fixtures',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}
