/** 測試圖資料夾外掛：只服務 test-fixtures/ 之內的檔案，不能用 .. 跳出去；而且只掛在 dev／preview，不進 build。 */
import { describe, expect, it } from 'vitest';
import { fixturePath, serveTestFixtures } from '../build/serve-test-fixtures';

describe('fixturePath', () => {
  const root = '/repo/test-fixtures';
  it('/__fixtures__/ 底下的路徑對到資料夾內的檔案（忽略查詢字串）', () => {
    expect(fixturePath('/__fixtures__/srpg/tile-grass-a.webp', root)).toBe('/repo/test-fixtures/srpg/tile-grass-a.webp');
    expect(fixturePath('/__fixtures__/srpg/a.webp?v=1', root)).toBe('/repo/test-fixtures/srpg/a.webp');
  });
  it('用 .. 或編碼過的 .. 跳出資料夾一律回 null', () => {
    expect(fixturePath('/__fixtures__/../package.json', root)).toBeNull();
    expect(fixturePath('/__fixtures__/srpg/../../secret', root)).toBeNull();
    expect(fixturePath('/__fixtures__/%2e%2e/%2e%2e/etc/passwd', root)).toBeNull();
  });
});

describe('serveTestFixtures 外掛', () => {
  it('只在 serve（dev／preview）生效，build 不套用', () => {
    const p = serveTestFixtures();
    expect(p.apply).toBe('serve');
    expect(typeof p.configureServer).toBe('function');
    expect(typeof p.configurePreviewServer).toBe('function');
  });
});
