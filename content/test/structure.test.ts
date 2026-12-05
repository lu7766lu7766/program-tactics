import { describe, expect, it } from 'vitest';
import { EXIT_TICKET_REASONS, LEVEL_SCHEMA_VERSIONS, STUDENT_ENTRY_POINT } from '@pt/contracts';
import { BLANK, levelFiles, levelIndex, slides } from './load';
import { STARTER_WITHOUT_TASK_FUNCTION } from './fixtures';

const CJK = /[一-鿿]/;
const pad2 = (n: number) => String(n).padStart(2, '0');

describe('關卡索引 index.json', () => {
  it('索引格式 schemaVersion 維持 1（與 Level.schemaVersion 脫鉤）', () => {
    expect(levelIndex.schemaVersion).toBe(1);
  });

  it('收錄 levels/ 底下所有關卡檔，且不多不少', () => {
    const indexed = levelIndex.levels.map((l) => l.file).sort();
    expect(indexed).toEqual(levelFiles.map((f) => f.file));
  });

  it('published 是布林值；JS 上學期 U1–U4 已公開（使用者要求開班即可遊玩，2026-12-03）', () => {
    for (const l of levelIndex.levels) expect(typeof l.published, l.id).toBe('boolean');
    const pilot = ['js-s1-u01', 'js-s1-u02', 'js-s1-u03', 'js-s1-u04'];
    for (const id of pilot) expect(levelIndex.levels.find((l) => l.id === id)?.published, id).toBe(true);
  });

  it('每個項目的欄位與關卡檔一致', () => {
    for (const { file, level } of levelFiles) {
      const entry = levelIndex.levels.find((l) => l.file === file);
      expect(entry, file).toBeDefined();
      expect(entry).toMatchObject({
        id: level.id, course: level.course, semester: level.semester, unit: level.unit, title: level.title,
      });
    }
  });

  it('單位編號不重疊（同一課程學期內 unit 唯一）', () => {
    const keys = levelIndex.levels.map((l) => `${l.course}-${l.semester}-${l.unit}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('第一批單位 1–4 都有關卡與講稿', () => {
  it('單位 1–4 皆存在', () => {
    const units = levelFiles.map((f) => f.level.unit);
    for (const u of [1, 2, 3, 4]) expect(units).toContain(u);
  });

  it('每關都有對應的 7 分鐘示範講稿', () => {
    for (const { level } of levelFiles) {
      expect(slides[level.id], `content/slides/${level.id}.md`).toBeTruthy();
    }
  });
});

describe.each(levelFiles.map((f) => [f.file, f.level] as const))('%s 結構驗證', (file, level) => {
  it('schemaVersion、id 與檔名一致、id 補零', () => {
    expect(LEVEL_SCHEMA_VERSIONS).toContain(level.schemaVersion);
    // 上學期維持 1（行為與 Trace 位元組級不變）；下學期一律 2（啟用生命週期回呼與 getBoard）
    if (level.semester === 2) expect(level.schemaVersion).toBe(2);
    if (level.semester === 1) expect(level.schemaVersion).toBe(1);
    expect(file).toBe(`${level.id}.json`);
    expect(level.id).toBe(`${level.course}-s${level.semester}-u${pad2(level.unit)}`);
  });

  it('單位編號在 1–16 之間', () => {
    expect(Number.isInteger(level.unit)).toBe(true);
    expect(level.unit).toBeGreaterThanOrEqual(1);
    expect(level.unit).toBeLessThanOrEqual(16);
  });

  it('給學生看的文字都是繁體中文且非空', () => {
    const texts = [
      level.title, level.concept,
      level.hints.concept, level.hints.pseudo, level.hints.fillIn,
      ...level.teacherNotes,
      ...level.task.tests.map((t) => t.label),
    ];
    for (const t of texts) {
      expect(t.trim().length).toBeGreaterThan(0);
    }
    for (const t of [level.title, level.concept, level.hints.concept, level.hints.pseudo, ...level.task.tests.map((x) => x.label)]) {
      expect(CJK.test(t), t).toBe(true);
    }
    expect(level.teacherNotes.length).toBeGreaterThanOrEqual(3);
  });

  it('學生與老師看得到的文字不含字面的反斜線 n（兩個字元 \\n，畫面會原樣顯示而不是換行）', () => {
    const texts: Array<[string, string]> = [
      ['starterCode', level.starterCode],
      ['hints.concept', level.hints.concept],
      ['hints.pseudo', level.hints.pseudo],
      ['hints.fillIn', level.hints.fillIn],
      ['skeleton.code', level.skeleton.code],
      ...level.task.tests.map((t): [string, string] => [`tests.${t.id}.label`, t.label]),
      ...level.task.variants.flatMap((v) => v.tests.map((t): [string, string] => [`${v.id}.${t.id}.label`, t.label])),
      ...level.teacherNotes.map((n, i): [string, string] => [`teacherNotes[${i}]`, n]),
    ];
    for (const [where, text] of texts) expect(text.includes('\\n'), `${level.id} ${where} 含字面的 \\n`).toBe(false);
  });

  it('不含 email 或帳號樣式的字串', () => {
    expect(JSON.stringify(level)).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
  });

  describe('任務與測資', () => {
    it('測資 id 唯一', () => {
      const ids = level.task.tests.map((t) => t.id);
      expect(new Set(ids).size).toBe(ids.length);
    });

    it('至少 3 題 basic、1 題 hard', () => {
      const basic = level.task.tests.filter((t) => t.tier === 'basic');
      const hard = level.task.tests.filter((t) => t.tier === 'hard');
      expect(basic.length).toBeGreaterThanOrEqual(3);
      expect(hard.length).toBeGreaterThanOrEqual(1);
    });

    it('args 是陣列、expected 可 JSON 序列化', () => {
      for (const t of level.task.tests) {
        expect(Array.isArray(t.args)).toBe(true);
        expect(JSON.parse(JSON.stringify(t.expected))).toEqual(t.expected);
      }
    });

    it('函式名稱出現在起始碼、骨架、範例錯誤與標準解', () => {
      const re = new RegExp(`function\\s+${level.task.functionName}\\s*\\(`);
      // 宣告型關卡（起始碼要學生自己寫 function 那一行）不檢查起始碼
      const codes = STARTER_WITHOUT_TASK_FUNCTION.has(level.id)
        ? [level.skeleton.code, level.sampleBug.code, level.solution]
        : [level.starterCode, level.skeleton.code, level.sampleBug.code, level.solution];
      for (const code of codes) {
        expect(code).toMatch(re);
      }
    });

    it('宣告型關卡（STARTER_WITHOUT_TASK_FUNCTION）的起始碼確實沒有任務函式宣告（白名單不是漏洞）', () => {
      const re = new RegExp(`function\\s+${level.task.functionName}\\s*\\(`);
      if (STARTER_WITHOUT_TASK_FUNCTION.has(level.id)) expect(level.starterCode).not.toMatch(re);
      else expect(level.starterCode).toMatch(re);
    });

    it('起始碼、骨架、範例錯誤與標準解都含 onTurn', () => {
      const re = new RegExp(`function\\s+${STUDENT_ENTRY_POINT}\\s*\\(`);
      for (const code of [level.starterCode, level.skeleton.code, level.sampleBug.code, level.solution]) {
        expect(code).toMatch(re);
      }
    });
  });

  describe('保底骨架', () => {
    it('空格標記只出現一次', () => {
      expect(level.skeleton.code.split(BLANK).length - 1).toBe(1);
    });

    it('空格在 blankLine 那一行', () => {
      const lines = level.skeleton.code.split('\n');
      expect(level.skeleton.blankLine).toBeGreaterThanOrEqual(1);
      expect(level.skeleton.blankLine).toBeLessThanOrEqual(lines.length);
      expect(lines[level.skeleton.blankLine - 1]).toContain(BLANK);
    });

    it('給 1 AP', () => {
      expect(level.skeleton.actionPoints).toBe(1);
    });
  });

  describe('範例錯誤 sampleBug', () => {
    it('bugLine 在程式範圍內', () => {
      const n = level.sampleBug.code.split('\n').length;
      expect(Number.isInteger(level.sampleBug.bugLine)).toBe(true);
      expect(level.sampleBug.bugLine).toBeGreaterThanOrEqual(1);
      expect(level.sampleBug.bugLine).toBeLessThanOrEqual(n);
    });

    it('bugLine 指向有內容的程式行（不是空行或純註解）', () => {
      const line = level.sampleBug.code.split('\n')[level.sampleBug.bugLine - 1] ?? '';
      expect(line.trim().length).toBeGreaterThan(0);
      expect(line.trim().startsWith('//')).toBe(false);
    });

    it('錯因合法、重現參數合理', () => {
      expect(EXIT_TICKET_REASONS).toContain(level.sampleBug.expectedReason);
      expect(Number.isInteger(level.sampleBug.seed)).toBe(true);
      expect(['normal', 'hard']).toContain(level.sampleBug.difficulty);
      expect(level.sampleBug.actionPointsPerTurn).toBeGreaterThanOrEqual(1);
      expect(level.sampleBug.actionPointsPerTurn).toBeLessThanOrEqual(4);
    });
  });

  for (const d of ['normal', 'hard'] as const) {
    describe(`戰場 ${d}`, () => {
      const battle = level.battles[d];

      it('恰好一個 controlledByStudent，且屬於 player 隊', () => {
        const controlled = battle.units.filter((u) => u.controlledByStudent);
        expect(controlled).toHaveLength(1);
        expect(controlled[0]?.team).toBe('player');
      });

      it('至少一個敵人；單位 id 補零且唯一', () => {
        expect(battle.units.some((u) => u.team === 'enemy')).toBe(true);
        for (const u of battle.units) expect(u.id, u.id).toMatch(/^[a-z]+-\d{2}$/);
        expect(new Set(battle.units.map((u) => u.id)).size).toBe(battle.units.length);
      });

      it('單位名稱是中文、數值為正（hp、atk、range、move）', () => {
        for (const u of battle.units) {
          expect(CJK.test(u.name), u.id).toBe(true);
          expect(u.hp).toBeGreaterThan(0);
          expect(u.atk).toBeGreaterThanOrEqual(0);
          expect(u.range).toBeGreaterThanOrEqual(1);
          expect(u.move).toBeGreaterThanOrEqual(1);
        }
      });

      it('單位都在棋盤內、不在障礙物上、彼此不重疊', () => {
        const { board, units } = battle;
        const seen = new Set<string>();
        for (const u of units) {
          expect(u.x).toBeGreaterThanOrEqual(0);
          expect(u.x).toBeLessThan(board.width);
          expect(u.y).toBeGreaterThanOrEqual(0);
          expect(u.y).toBeLessThan(board.height);
          expect(board.obstacles.some((o) => o.x === u.x && o.y === u.y), u.id).toBe(false);
          const key = `${u.x},${u.y}`;
          expect(seen.has(key), `${u.id} 重疊於 ${key}`).toBe(false);
          seen.add(key);
        }
      });

      it('障礙物在棋盤內且不重複', () => {
        const { board } = battle;
        const seen = new Set<string>();
        for (const o of board.obstacles) {
          expect(o.x).toBeGreaterThanOrEqual(0);
          expect(o.x).toBeLessThan(board.width);
          expect(o.y).toBeGreaterThanOrEqual(0);
          expect(o.y).toBeLessThan(board.height);
          const key = `${o.x},${o.y}`;
          expect(seen.has(key)).toBe(false);
          seen.add(key);
        }
      });

      it('回合與 AP 設定合理、勝利條件為擊敗全部敵人', () => {
        expect(battle.maxTurns).toBeGreaterThanOrEqual(5);
        expect(battle.enemyActionPointsPerTurn).toBeGreaterThanOrEqual(1);
        expect(battle.winCondition).toEqual({ type: 'eliminate' });
      });
    });
  }

  it('困難戰場至少和一般戰場一樣難（敵人總血量不少於一般）', () => {
    const total = (d: 'normal' | 'hard') =>
      level.battles[d].units.filter((u) => u.team === 'enemy').reduce((s, u) => s + u.hp, 0);
    expect(total('hard')).toBeGreaterThanOrEqual(total('normal'));
  });
});
