import './styles.css';
import { WorkbenchApp } from './app';
import { FakeEngine } from './engine/fake-engine';
import { parseDevParams } from './hints/hint-state';
import { listLevels, loadLevel } from './level-source';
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

  // 引擎：真引擎（WP1）完成前一律用假引擎。
  const engine = new FakeEngine({ latencyMs: 150 });
  const teacherEngine = new FakeEngine({ latencyMs: 30 });

  let who: Identity;
  try {
    who = await storage.whoami();
  } catch {
    who = { alias: '（未登入）', classId: 'unknown', role: 'student' };
  }

  let student: WorkbenchApp | null = null;

  const showStudent = async (): Promise<void> => {
    const app = new WorkbenchApp({
      root,
      level: loadLevel(dev.level),
      engine,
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
      engine: teacherEngine,
      levels: listLevels(),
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
