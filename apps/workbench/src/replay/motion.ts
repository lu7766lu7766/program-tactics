/** 使用者是否開了「減少動態」：開了就關掉所有補間動畫，直接切換狀態 */
export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}
