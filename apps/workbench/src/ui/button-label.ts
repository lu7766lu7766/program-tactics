import { h, setChildren } from './dom';

/** 按鈕文字：主字直白（執行測資），旁邊可加主題副標小字（・領取虎符）。副標在窄螢幕由 CSS 決定要不要顯示 */
export function setButtonLabel(btn: HTMLElement, main: string, sub?: string): void {
  setChildren(btn, h('span', { class: 'btn-main', text: main }), sub ? h('small', { class: 'btn-sub', text: `・${sub}` }) : null);
}
