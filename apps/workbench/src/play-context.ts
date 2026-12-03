/**
 * 這一次進入工作台的情境，決定「成績會不會送出」：
 *  - 班級（未封存）：測資、對戰、出場單都經提交佇列送出；
 *  - 已結束（封存）的班級：可以練習，但不能提交（後端也會回 FORBIDDEN）；
 *  - 自由練習：沒有 classId，任何需要 classId 的 API（submit、排行、幽靈…）都不呼叫。
 */

import type { ClassInfo, Submission } from '@pt/contracts';

export type PlayContext = { mode: 'class'; cls: ClassInfo } | { mode: 'free' };

/** 這個情境能不能把成績送出去：只有「班級且未封存」 */
export function canSubmitIn(ctx: PlayContext): boolean {
  return ctx.mode === 'class' && !ctx.cls.archived;
}

/** 班級模式的 classId；自由練習沒有 */
export function classIdOf(ctx: PlayContext): string | null {
  return ctx.mode === 'class' ? ctx.cls.classId : null;
}

/**
 * 把提交閘在情境後面：回傳的函式只有在可以提交時才會把成績丟進佇列（回 true），
 * 自由練習與已結束的班級不碰佇列、更不會呼叫 storage.submit（回 false）。
 */
export function gateEnqueue(ctx: PlayContext, queue: { enqueue(s: Submission): void }): (s: Submission) => boolean {
  return (s) => {
    if (!canSubmitIn(ctx)) return false;
    queue.enqueue(s);
    return true;
  };
}
