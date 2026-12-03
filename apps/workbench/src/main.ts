import './styles.css';
import { AuthController } from './auth/auth-controller';
import { disableGoogleAutoSelect } from './auth/gis';
import { configProblem, readConfig } from './config';
import { createWorkbenchEngine } from './engine/workbench-engine';
import { parseDevParams } from './hints/hint-state';
import { showAllLevels } from './level-source';
import { renderPrivacyPage } from './pages/privacy-page';
import { readQuery } from './route';
import { Shell } from './shell';
import { MockStorage } from './storage/mock-storage';
import { selectStorage } from './storage/select-storage';
import { SessionStore } from './storage/session-store';
import { h, setChildren } from './ui/dom';
import { SafeLocalKv } from './util/kv';

async function main(): Promise<void> {
  const root = document.getElementById('app');
  if (!root) return;
  const config = readConfig(import.meta.env);
  const query = readQuery(location.search);

  // 隱私權政策：不需要登入，也不載入 Google 的任何東西
  if (query.get('view') === 'privacy') {
    renderPrivacyPage(root, config.contactEmail);
    return;
  }

  const problem = configProblem(config);
  if (problem) {
    setChildren(root, h('div', { class: 'boot' }, h('p', { class: 'warn', text: `網站設定有問題：${problem}` }), h('p', { class: 'muted', text: '請管理者到 Vercel 專案設定環境變數後重新部署。' })));
    return;
  }

  setChildren(root, h('div', { class: 'boot', text: '載入中…' }));
  const dev = parseDevParams(`?${query.toString()}`);
  const busy = Number(query.get('busy'));

  // 登入 Session 放 sessionStorage（關掉分頁就失效）；帳號的本機資料放 localStorage（依帳號雜湊分開）
  const sessionKv = new SafeLocalKv(safeSessionStorage());
  const session = new SessionStore(sessionKv);
  const baseKv = new SafeLocalKv();

  // 本機 Mock 才需要標準解（只有 dev 載入；正式打包整個 mock-solutions 模組不會進入 bundle）
  const solutions = import.meta.env.DEV ? (await import('./storage/mock-solutions')).mockSolutions : undefined;

  let auth: AuthController | undefined;
  const picked = selectStorage(
    config,
    session,
    () => auth?.markExpired(),
    () =>
      new MockStorage({
        session,
        persist: sessionKv,
        busyFirstN: Number.isFinite(busy) && busy > 0 ? busy : 0,
        retryAfterMs: 600,
        ...(solutions ? { solutions } : {}),
      }),
  );
  auth = new AuthController({
    backend: picked.backend,
    raw: picked.raw,
    storage: picked.storage,
    session,
    baseKv,
    onSignedOut: () => disableGoogleAutoSelect(),
  });

  // 引擎：預設是真引擎 createEngine()（Blob Worker）；Worker 壞掉時自動改用 inline 並在頁首提示。
  // ?engine=fake 是除錯用的假引擎。
  const engine = createWorkbenchEngine({ fake: query.get('engine') === 'fake' });

  const shell = new Shell({
    root,
    config,
    kind: picked.kind,
    storage: picked.storage,
    auth,
    engine,
    query,
    dev,
    showAll: showAllLevels(query, import.meta.env.DEV),
    persistent: baseKv.persistent,
    ...(import.meta.env.DEV
      ? {
          onDebug: (info: Record<string, unknown>) => {
            const w = window as unknown as { __pt?: Record<string, unknown> };
            w.__pt = { ...(w.__pt ?? {}), engine, storage: picked.raw, auth, kind: picked.kind, ...info };
          },
        }
      : {}),
  });
  await shell.start();
}

function safeSessionStorage(): Storage | undefined {
  try {
    const s = window.sessionStorage;
    s.setItem('__pt_probe__', '1');
    s.removeItem('__pt_probe__');
    return s;
  } catch {
    return undefined;
  }
}

void main();
