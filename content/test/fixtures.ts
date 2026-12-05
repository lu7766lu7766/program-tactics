import { applyParams, type VariantParams } from '@pt/contracts';

/** 各關測試共用的對照表（換關卡要補一列）。 */

/**
 * 每關至少要有幾個變體（v1…vN）。設計定案是 6；U1–U4 已各補到 6 個以上（v1…v6）。
 */
export const MIN_VARIANTS = 6;

/** 骨架空格的「正解填空字串」不在 Level 型別裡，放在這張對照表（換關卡要補一列）。 */
export const BLANK_ANSWERS: Record<string, string> = {
  'js-s1-u01': '{{order}}',
  'js-s1-u02': 'unit.medicine',
  'js-s1-u03': 'hp / atk',
  'js-s1-u04': 'me.range',
  // U5
  'js-s1-u05': 'atk * rule.critMul',
  // U6
  'js-s1-u06': 'dmg',
  // U7
  'js-s1-u07': 'hp > 0',
  // U12
  'js-s1-u12': 'distance(me, e) < distance(me, best)',
  // ── U09 ──
  'js-s1-u09': 'unit.maxHp - unit.hp',
  // ── U10 ──
  'js-s1-u10': 'retreatHp',
  // ── U11 ──
  'js-s1-u11': 'enemies[i].hp',
  // ── U13 ──
  'js-s1-u13': 'hp > 0',
  // ── U14 ──
  'js-s1-u14': 'best.hp',
  // ── U08 ──
  'js-s1-u08': 'myTurns < enemyTurns',
  // ── U15 ──
  'js-s1-u15': 'me.atk',
  // ── U16 ──
  'js-s1-u16': 'o.x < bestX',
  // ── 下學期 C2a ──
  'js-s2-u01': 'maxDist',
  'js-s2-u02': 'weights[k]',
  'js-s2-u03': 'data.retreatHp',
  'js-s2-u04': 'me.maxHp * lowHpPercent',
  // ── 下學期 C2b ──
  'js-s2-u05': 'me.maxHp * 40',
  'js-s2-u06': 'ny < board.height',
  'js-s2-u07': 'me.range',
  'js-s2-u08': 'me.maxHp * config.retreatPercent',
};

/**
 * 「天真解」：通過全部 basic、但故意漏掉挑戰題考的重點。
 * 用來證明 hard 測資真的有鑑別力（單位 1 的挑戰題只是送分的型別檢查，所以沒有天真解）。
 */
export const NAIVE_ANSWERS: Record<string, { replace: [string, string]; failsHard: string[] } | null> = {
  'js-s1-u01': null,
  // 各版基本題的金創藥回復量都是該版的 potion（寫死那個數字也能過基本題），挑戰題的回復量不同
  'js-s1-u02': { replace: ['hp = hp + unit.medicine;', 'hp = hp + {{potion}};'], failsHard: ['h1', 'h2'] },
  'js-s1-u03': { replace: ['Math.ceil(hp / atk)', 'hp / atk'], failsHard: ['h1', 'h2', 'h3'] },
  'js-s1-u04': {
    replace: ['  if (!enemy.alive) {\n    return false;\n  }\n', ''],
    failsHard: ['h1'],
  },
  // U5：寫死本版規則的 critAt／critMul／missAt 可以過全部 basic，但換規則的挑戰題會失敗
  'js-s1-u05': {
    replace: [
      '  if (roll >= rule.critAt) {\n    return atk * rule.critMul;\n  } else if (roll <= rule.missAt) {',
      '  if (roll >= {{critAt}}) {\n    return atk * {{critMul}};\n  } else if (roll <= {{missAt}}) {',
    ],
    failsHard: ['h1', 'h2', 'h3'],
  },
  // U6：漏掉 dmg < 0 歸零，basic 保證不減到負，但挑戰題會失敗
  'js-s1-u06': {
    replace: ['    if (dmg < 0) {\n      dmg = 0;\n    }\n', ''],
    failsHard: ['h1', 'h2'],
  },
  // U7：漏掉 hp > atk && 的判斷，atk <= regen 但一擊就倒時會誤判為 -1
  'js-s1-u07': {
    replace: ['if (hp > atk && atk <= regen)', 'if (atk <= regen)'],
    failsHard: ['h3'],
  },
  // U12：漏掉 e.alive 檢查，全陣亡或首敵陣亡時會誤選已陣亡敵人
  'js-s1-u12': {
    replace: [
      '    if (e.alive) {\n      if (best === null || distance(me, e) < distance(me, best)) {\n        best = e;\n      }\n    }',
      '    if (best === null || distance(me, e) < distance(me, best)) {\n      best = e;\n    }',
    ],
    failsHard: ['h2', 'h3'],
  },
  // ── U09：漏掉「陣亡 → 0」的檢查（基本題的單位都活著）──
  'js-s1-u09': {
    replace: ['  if (!unit.alive) {\n    return 0;\n  }\n', ''],
    failsHard: ['h1'],
  },
  // ── U10：把「撤退」檢查放到「攻擊」前面（基本題沒有「血低但打得到」的情況）──
  'js-s1-u10': {
    replace: [
      '  if (inAttackRange(me, enemy)) {\n    return "attack";\n  }\n  if (isLow(me, retreatHp)) {\n    return "retreat";\n  }\n',
      '  if (isLow(me, retreatHp)) {\n    return "retreat";\n  }\n  if (inAttackRange(me, enemy)) {\n    return "attack";\n  }\n',
    ],
    failsHard: ['h2'],
  },
  // ── U11：把「兩個敵人」寫死（基本題固定 2 個敵人）──
  'js-s1-u11': {
    replace: ['  for (let i = 0; i < enemies.length; i++) {\n    total += enemies[i].hp;\n  }\n', '  total = enemies[0].hp + enemies[1].hp;\n'],
    failsHard: ['h1', 'h2', 'h3'],
  },
  // ── U13：沒用 Math.max（基本題傷害都不會超過血量）──
  'js-s1-u13': {
    replace: ['Math.max(0, unit.hp - damage)', 'unit.hp - damage'],
    failsHard: ['h2'],
  },
  // ── U14：漏掉「射程內都沒有 → 選最近的活敵人」那一輪（基本題的射程內都有敵人）──
  'js-s1-u14': {
    replace: ['  if (best === null) {\n    for (let i = 0; i < enemies.length; i++) {\n      const foe = enemies[i];\n      if (foe.alive) {\n        if (best === null || distance(me, foe) < distance(me, best)) {\n          best = foe;\n        }\n      }\n    }\n  }\n', ''],
    failsHard: ['h1'],
  },
  // ── U08：漏檢查 firstStrike，把回合相等一律當成能贏（基本題皆先手且回合不相等）──
  'js-s1-u08': {
    replace: [
      '  if (myTurns < enemyTurns) {\n    return myTurns;\n  } else if (myTurns === enemyTurns && firstStrike) {\n    return myTurns;\n  }',
      '  if (myTurns <= enemyTurns) {\n    return myTurns;\n  }',
    ],
    failsHard: ['h1'],
  },
  // ── U15 ──
  // 寫死本版的 rangeBonus／finishBonus（基本題用本版規則所以全過），挑戰題換規則（h1、h2）會失敗；陣亡、邊界、同分、空陣列等與加分數字無關的題目仍會過
  'js-s1-u15': {
    replace: [
      'score = score + rule.rangeBonus;\n      }\n      if (foe.hp <= me.atk) {\n        score = score + rule.finishBonus;',
      'score = score + {{rangeBonus}};\n      }\n      if (foe.hp <= me.atk) {\n        score = score + {{finishBonus}};',
    ],
    failsHard: ['h1', 'h2'],
  },
  // ── U16：漏檢查 o.y === me.y（基本題同一列恰好有最近障礙，但別列更近的挑戰題會失敗）──
  'js-s1-u16': {
    replace: ['if (o.y === me.y && o.x > me.x)', 'if (o.x > me.x)'],
    failsHard: ['h1', 'h5'],
  },
  // ── 下學期 C2a ──
  // S2-U01：漏掉 e.alive（基本題的敵人都活著），陣亡的敵人在範圍內時會被誤選
  'js-s2-u01': { replace: ['e.alive && distance', 'distance'], failsHard: ['h1', 'h2'] },
  // S2-U02：沒有把陣亡的敵人 filter 掉（基本題的敵人都活著），挑戰題有陣亡的敵人時威脅值會算多
  'js-s2-u02': { replace: ['    .filter((e) => e.alive)\n', ''], failsHard: ['h1', 'h2', 'h5'] },
  // S2-U03：沒擋 JSON 合法但為 null 的情況（基本題都不是 null），讀 null 的屬性會當機
  'js-s2-u03': { replace: ['if (data !== null) {', 'if (true) {'], failsHard: ['h1'] },
  // S2-U04：find 的條件漏了 e.alive（基本題的攻擊者都活著），攻擊者已陣亡時仍會被選中
  'js-s2-u04': { replace: ['e.id === lastAttackerId && e.alive', 'e.id === lastAttackerId'], failsHard: ['h1', 'h3'] },
  // ── 下學期 C2b ──
  // S2-U05：漏掉「穩守中血量還沒回到 70% 就繼續穩守」那一條（基本題沒有穩守中的情況），挑戰題 h2、h6 會誤判
  'js-s2-u05': {
    replace: ['  if (currentStance === "regroup" && me.hp * 100 < me.maxHp * 70) {\n    return "regroup";\n  }\n', ''],
    failsHard: ['h2', 'h6'],
  },
  // S2-U06：沒檢查棋盤邊界（基本題的鄰格都在棋盤內），站在邊緣或角落時會走到棋盤外
  'js-s2-u06': {
    replace: ['let open = nx >= 0 && ny >= 0 && nx < board.width && ny < board.height;', 'let open = true;'],
    failsHard: ['h1', 'h2', 'h5'],
  },
  // S2-U07：沒有先 filter 掉陣亡的敵人（基本題的敵人都活著），挑戰題有陣亡的敵人時會被排進結果
  'js-s2-u07': { replace: ['    .filter((e) => e.alive)\n', ''], failsHard: ['h1', 'h2', 'h5'] },
  // S2-U08：漏掉「血量不健康、射程內沒有目標 → wait（穩守）」那一段（基本題的血量都健康），挑戰題 h4、h8 會誤判成前進
  'js-s2-u08': {
    replace: ['  if (!healthy) {\n    return { action: "wait", targetId: null, x: null, y: null };\n  }\n', ''],
    failsHard: ['h4', 'h8'],
  },
};

/** 天真解：把標準解依該版本的 params 展開後，套用 NAIVE_ANSWERS 的替換（behavior／engine／variants 三支測試共用） */
export function applyNaive(solution: string, naive: { replace: [string, string] }, params: VariantParams): string {
  const [from, to] = naive.replace.map((s) => applyParams(s, params)) as [string, string];
  if (!solution.includes(from)) throw new Error(`標準解找不到天真解要替換的片段：${from}`);
  return solution.replace(from, to);
}

/** 骨架空格的正解：可含 {{key}}，依該版本的 params 替換 */
export function blankAnswer(levelId: string, params: VariantParams): string {
  return applyParams(BLANK_ANSWERS[levelId] as string, params);
}

/**
 * 「宣告型關卡」：起始碼不含任務函式的宣告，學生要自己從空白寫出 function 那一行（例如 U9）。
 * 列在這裡的關卡，structure.test 不檢查「函式名稱出現在起始碼」。
 */
export const STARTER_WITHOUT_TASK_FUNCTION: ReadonlySet<string> = new Set<string>([
  // ── U09：從空白自己寫 function 宣告 ──
  'js-s1-u09',
]);

/**
 * 兵書覆蓋測試只檢查「UnitState／陣列的通用屬性」（見 docs/levels-u05-u14-spec.md）：
 * 任務專屬的測資欄位（medicine、critAt、retreatHp…）由起始碼註解說明，不要求兵書涵蓋。
 */
export const GENERIC_PROPS: ReadonlySet<string> = new Set(['hp', 'atk', 'range', 'move', 'alive', 'maxHp', 'x', 'y', 'name', 'id', 'length']);

/**
 * 答案位置類關卡：各版（v0..vN）basic 預期答案組合與正解在輸入陣列中的索引組合皆必須兩兩互異。
 */
export const ANSWER_POSITION_LEVELS: readonly string[] = [
  'js-s1-u12',
  'js-s1-u14',
  'js-s1-u15',
  'js-s1-u16',
  // S2-U04：基本題答案是敵人物件（反擊攻擊者或最近的敵人），各版索引與 id 組合互異
  'js-s2-u04',
];
