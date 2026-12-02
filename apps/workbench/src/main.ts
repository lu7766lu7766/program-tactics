import './styles.css';
import { WorkbenchApp } from './app';
import { createWorkbenchEngine } from './engine/workbench-engine';
import { parseDevParams } from './hints/hint-state';
import { listLevelEntries, listLevels, pickLevel, showAllLevels } from './level-source';
import { readQuery, viewFromQuery } from './route';
import { MockStorage } from './storage/mock-storage';
import { selectStorage } from './storage/select-storage';
import { TeacherPage } from './teacher/teacher-page';
import { h, setChildren } from './ui/dom';
import { SafeLocalKv } from './util/kv';

type Identity = { alias: string; classId: string; role: 'student' | 'teacher' };

async function main(): Promise<void> {
  const root = document.getElementById('app');
  if (!root) return;
  setChildren(root, h('div', { class: 'boot', text: '載入中…' }));

  const kv = new SafeLocalKv();
  // GAS 的 iframe 看不到網址上的 ?view=teacher，要用 google.script.url.getLocation（見 route.ts）
  const query = await readQuery(location.search);
  const dev = parseDevParams(`?${query.toString()}`);
  const busy = Number(query.get('busy'));
  const wantTeacherView = viewFromQuery(query) === 'teacher';

  // 儲存層：在 GAS HtmlService 裡用 GasStorage，否則（本機 dev）用 MockStorage。
  // 本機用 ?view=teacher 或 ?role=teacher 時，假儲存層以老師身分回應，方便開發批次結算頁。
  const { storage, kind } = selectStorage(
    () =>
      new MockStorage({
        busyFirstN: Number.isFinite(busy) && busy > 0 ? busy : 0,
        retryAfterMs: 600,
        role: wantTeacherView || query.get('role') === 'teacher' ? 'teacher' : 'student',
      }),
  );

  // 引擎：預設是真引擎 createEngine()（Blob Worker）；Worker 壞掉時自動改用 inline 並在頁首提示。
  // ?engine=fake 是除錯用的假引擎。學生頁與老師批次結算共用同一個（相容模式的判斷是整頁一次）。
  const engine = createWorkbenchEngine({ fake: query.get('engine') === 'fake' });

  // 關卡：只列 U1–U4；正式模式只列 published=true，?all=1（或本機 dev）列全部
  const all = showAllLevels(query, import.meta.env.DEV);
  const entries = listLevelEntries({ all });
  const lastLevelKey = 'pt.lastLevel.v1';
  /** 目前的關卡：網址 ?level= 優先，其次是上次選的，最後是清單第一關 */
  let currentLevelId: string | null = dev.level ?? kv.get(lastLevelKey);

  let who: Identity;
  try {
    who = await storage.whoami();
  } catch {
    who = { alias: '（未登入）', classId: 'unknown', role: 'student' };
  }

  let student: WorkbenchApp | null = null;

  const showStudent = async (levelId?: string): Promise<void> => {
    student?.dispose();
    student = null;
    const level = pickLevel(entries, levelId ?? currentLevelId);
    if (!level) {
      setChildren(root, h('div', { class: 'boot' }, h('p', { text: '目前沒有開放的關卡。' }), h('p', { class: 'muted', text: '請等老師通知，或舉手問老師。' })));
      return;
    }
    currentLevelId = level.id;
    kv.set(lastLevelKey, level.id);
    const app = new WorkbenchApp({
      root,
      level,
      engine,
      engineStatus: engine,
      levels: entries,
      onSelectLevel: (id) => void showStudent(id),
      storage,
      kv,
      dev,
      persistent: kv.persistent,
      identity: who,
      ...(who.role === 'teacher' ? { onOpenTeacher: () => showTeacher() } : {}),
    });
    student = app;
    await app.start();
    if (import.meta.env.DEV) (window as unknown as { __pt: unknown }).__pt = { app, engine, storage, kind };
  };

  const showTeacher = (): void => {
    student?.dispose();
    student = null;
    if (who.role !== 'teacher') {
      setChildren(
        root,
        h(
          'div',
          { class: 'boot' },
          h('p', { text: '這個頁面只有老師可以使用。' }),
          h('button', { class: 'btn', type: 'button', text: '回學生工作台', on: { click: () => void showStudent() } }),
        ),
      );
      return;
    }
    new TeacherPage({
      root,
      storage,
      engine,
      levels: listLevels({ all }),
      kv,
      defaultClassId: who.classId === 'unknown' ? '' : who.classId,
      alias: who.alias,
      onBack: () => void showStudent(),
    }).start();
  };

  if (wantTeacherView) showTeacher();
  else await showStudent();
}

void main();
