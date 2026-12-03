/** 各關測試共用的對照表（換關卡要補一列）。 */

/** 骨架空格的「正解填空字串」不在 Level 型別裡，放在這張對照表（換關卡要補一列）。 */
export const BLANK_ANSWERS: Record<string, string> = {
  'js-s1-u01': '4',
  'js-s1-u02': 'unit.medicine',
  'js-s1-u03': 'hp / atk',
  'js-s1-u04': 'me.range',
};

/**
 * 「天真解」：通過全部 basic、但故意漏掉挑戰題考的重點。
 * 用來證明 hard 測資真的有鑑別力（單位 1 的挑戰題只是送分的型別檢查，所以沒有天真解）。
 */
export const NAIVE_ANSWERS: Record<string, { replace: [string, string]; failsHard: string[] } | null> = {
  'js-s1-u01': null,
  'js-s1-u02': { replace: ['hp = hp + unit.medicine;', 'hp = hp + 3;'], failsHard: ['h1', 'h2'] },
  'js-s1-u03': { replace: ['Math.ceil(hp / atk)', 'hp / atk'], failsHard: ['h1', 'h2', 'h3'] },
  'js-s1-u04': {
    replace: ['  if (!enemy.alive) {\n    return false;\n  }\n', ''],
    failsHard: ['h1'],
  },
};
