/**
 * CodeMirror 6 編輯器封裝：
 *  - 行高亮（執行中、骨架空格、錯誤、被選為出場單關鍵行）
 *  - 診斷（語法錯誤波浪線）
 *  - 貼上／拖放偵測
 *  - 行號點擊（出場單選行）
 * 只放 UI 行為，邏輯（貼上門檻、錯誤轉譯）在其他純模組。
 */

import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { javascript } from '@codemirror/lang-javascript';
import { HighlightStyle, bracketMatching, defaultHighlightStyle, indentOnInput, indentUnit, syntaxHighlighting } from '@codemirror/language';
import { setDiagnostics, type Diagnostic } from '@codemirror/lint';
import { EditorState, RangeSet, StateEffect, StateField, type Extension, Compartment } from '@codemirror/state';
import { Decoration, EditorView, GutterMarker, drawSelection, gutterLineClass, keymap, lineNumbers, highlightActiveLine, type DecorationSet } from '@codemirror/view';
import { isLargePaste } from './paste';

export type MarkKind = 'exec' | 'blank' | 'error' | 'selected';

const setMarks = StateEffect.define<{ kind: MarkKind; lines: number[] }>();

const marksField = StateField.define<Record<MarkKind, number[]>>({
  create: () => ({ exec: [], blank: [], error: [], selected: [] }),
  update(value, tr) {
    let next = value;
    for (const e of tr.effects) {
      if (e.is(setMarks)) next = { ...next, [e.value.kind]: e.value.lines };
    }
    return next;
  },
});

const marksDecorations = EditorView.decorations.compute([marksField, 'doc'], (state): DecorationSet => {
  const marks = state.field(marksField);
  const byLine = new Map<number, string[]>();
  (Object.keys(marks) as MarkKind[]).forEach((kind) => {
    for (const n of marks[kind]) {
      if (n < 1 || n > state.doc.lines) continue;
      const arr = byLine.get(n) ?? [];
      arr.push(`cm-mark-${kind}`);
      byLine.set(n, arr);
    }
  });
  const ranges = [...byLine.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([n, classes]) => Decoration.line({ class: classes.join(' ') }).range(state.doc.line(n).from));
  return Decoration.set(ranges);
});

/**
 * 語法上色：沿用 CodeMirror 預設樣式的「哪些語法要上色」，只把顏色換成 :root 的色票
 * （不另外引入 @lezer/highlight，避免多一個直接依賴）。
 */
const PALETTE_COLOR: Record<string, string> = {
  '#708': 'var(--azurite)',
  '#219': 'var(--azurite)',
  '#164': 'var(--ochre-ink)',
  '#a11': 'var(--cinnabar-ink)',
  '#e40': 'var(--cinnabar-ink)',
  '#00f': 'var(--ink)',
  '#30a': 'var(--ink)',
  '#085': 'var(--azurite)',
  '#167': 'var(--azurite)',
  '#256': 'var(--azurite)',
  '#00c': 'var(--ink)',
  '#940': 'var(--bronze)',
  '#f00': 'var(--cinnabar-ink)',
  '#404740': 'var(--ink-soft)',
};
const paletteHighlight = HighlightStyle.define(
  defaultHighlightStyle.specs.map((spec) => {
    const color = typeof spec.color === 'string' ? PALETTE_COLOR[spec.color] : undefined;
    return color ? { ...spec, color } : spec;
  }),
);

/** 行號欄的記號：讓「這一行有標記」的 class 也加在行號上（朱筆圈點、選為出場單關鍵行…） */
class LineClassMarker extends GutterMarker {
  constructor(private readonly cls: string) {
    super();
    this.elementClass = cls;
  }
  override eq(other: GutterMarker): boolean {
    return other instanceof LineClassMarker && other.cls === this.cls;
  }
}
const gutterMarks: Record<MarkKind, LineClassMarker> = {
  exec: new LineClassMarker('cm-gutter-exec'),
  blank: new LineClassMarker('cm-gutter-blank'),
  error: new LineClassMarker('cm-gutter-error'),
  selected: new LineClassMarker('cm-gutter-selected'),
};
const gutterClassExtension = gutterLineClass.compute([marksField, 'doc'], (state) => {
  const marks = state.field(marksField);
  const ranges = (Object.keys(marks) as MarkKind[]).flatMap((kind) =>
    marks[kind].filter((n) => n >= 1 && n <= state.doc.lines).map((n) => gutterMarks[kind].range(state.doc.line(n).from)),
  );
  return RangeSet.of(ranges, true);
});

export interface CodeEditorOptions {
  parent: HTMLElement;
  doc: string;
  readOnly?: boolean;
  onChange?: (code: string) => void;
  /** 大段貼上（≥80 字元）時呼叫 */
  onLargePaste?: (length: number) => void;
  /** 點行號（1-based） */
  onGutterClick?: (line: number) => void;
}

export class CodeEditor {
  readonly view: EditorView;
  private readonly readOnlyCompartment = new Compartment();

  constructor(private readonly opts: CodeEditorOptions) {
    const extensions: Extension[] = [
      lineNumbers({
        domEventHandlers: {
          mousedown: (view, line) => {
            if (!opts.onGutterClick) return false;
            opts.onGutterClick(view.state.doc.lineAt(line.from).number);
            return true;
          },
        },
      }),
      history(),
      drawSelection(),
      indentOnInput(),
      bracketMatching(),
      highlightActiveLine(),
      indentUnit.of('  '),
      EditorState.tabSize.of(2),
      syntaxHighlighting(paletteHighlight),
      javascript(),
      keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
      marksField,
      marksDecorations,
      gutterClassExtension,
      this.readOnlyCompartment.of([EditorState.readOnly.of(!!opts.readOnly), EditorView.editable.of(!opts.readOnly)]),
      EditorView.contentAttributes.of({ spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off' }),
      EditorView.domEventHandlers({
        paste: (event) => {
          const text = event.clipboardData?.getData('text/plain');
          if (isLargePaste(text)) opts.onLargePaste?.(text?.length ?? 0);
          return false;
        },
        drop: (event) => {
          const text = event.dataTransfer?.getData('text/plain');
          if (isLargePaste(text)) opts.onLargePaste?.(text?.length ?? 0);
          return false;
        },
      }),
      EditorView.updateListener.of((u) => {
        if (u.docChanged) opts.onChange?.(u.state.doc.toString());
      }),
    ];
    this.view = new EditorView({ parent: opts.parent, state: EditorState.create({ doc: opts.doc, extensions }) });
  }

  getCode(): string {
    return this.view.state.doc.toString();
  }

  /** 取代整份文件；保留在 undo 歷史裡，學生可以 Ctrl+Z 回來 */
  setCode(code: string): void {
    if (code === this.getCode()) return;
    this.view.dispatch({ changes: { from: 0, to: this.view.state.doc.length, insert: code } });
  }

  setMarks(kind: MarkKind, lines: number[]): void {
    this.view.dispatch({ effects: setMarks.of({ kind, lines }) });
  }

  scrollToLine(line: number): void {
    if (line < 1 || line > this.view.state.doc.lines) return;
    const pos = this.view.state.doc.line(line).from;
    this.view.dispatch({ effects: EditorView.scrollIntoView(pos, { y: 'nearest', yMargin: 40 }) });
  }

  /** 設定語法診斷；line 為 null 時不畫波浪線（訊息由外面的提示列顯示） */
  setError(err: { line: number | null; column: number | null; message: string } | null): void {
    const state = this.view.state;
    const diags: Diagnostic[] = [];
    if (err && err.line !== null && err.line >= 1 && err.line <= state.doc.lines) {
      const line = state.doc.line(err.line);
      let from = line.from + (line.text.length - line.text.trimStart().length);
      let to = line.to;
      if (err.column !== null && err.column >= 1) {
        from = Math.min(line.from + err.column - 1, line.to);
        const m = /^[\w$]+/.exec(line.text.slice(from - line.from));
        to = Math.min(from + (m ? m[0].length : 1), line.to);
      }
      diags.push({ from, to: Math.max(from, to), severity: 'error', message: err.message });
    }
    this.view.dispatch(setDiagnostics(state, diags));
    this.setMarks('error', err && err.line !== null ? [err.line] : []);
  }

  setReadOnly(readOnly: boolean): void {
    this.view.dispatch({
      effects: this.readOnlyCompartment.reconfigure([EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly)]),
    });
  }

  lineText(line: number): string {
    if (line < 1 || line > this.view.state.doc.lines) return '';
    return this.view.state.doc.line(line).text;
  }

  focus(): void {
    this.view.focus();
  }

  destroy(): void {
    this.view.destroy();
  }
}
