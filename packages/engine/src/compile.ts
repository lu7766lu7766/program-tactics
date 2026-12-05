/**
 * 學生程式的解析與 AST 插樁。
 *
 * 流程：acorn 解析（以 module 模式解析，強制 strict）→ 拒絕課程不支援的語法 →
 * 插入 hook → astring 產生程式碼 → 包成可重複實例化的 factory。
 *
 * 插入的 hook（名稱以 __pt_ 開頭）：
 *   __pt_x(line, snapshot?)        每個陳述式前、if／while／for／do-while 條件求值前：計步、記錄行號、（選擇性）發出 exec
 *   __pt_c(line, name, fn, ...args) 包住 moveTo／attack／log 呼叫，讓行動步驟帶準確的行號（即使參數裡呼叫了別的函式）
 *   __pt_t(thunk)                  讀取「可能還在暫時性死區（TDZ）」的外層 let／const 時的安全讀取
 */
import { parse } from 'acorn';
import { generate } from 'astring';
import type { RawError } from './errors';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Node = { type: string; loc?: { start: { line: number; column: number } }; [k: string]: any };

export interface Hooks {
  x: (line: number, snapshot?: () => Record<string, unknown>) => void;
  c: (line: number, name: string, fn: unknown, ...args: unknown[]) => unknown;
  t: (thunk: () => unknown) => unknown;
}

export interface CompiledProgram {
  /**
   * 執行頂層程式碼並回傳入口函式（找不到則 undefined）。頂層程式碼丟出的錯誤會直接丟出。
   * 編譯時有給 extraEntries 則改回傳 { entry, hooks }（見 EntryBundle）。
   */
  instantiate(hooks: Hooks, env: Record<string, unknown>): unknown;
}

/** 有給 extraEntries 時 instantiate 的回傳值：入口函式與各額外進入點（未定義者為 undefined） */
export interface EntryBundle {
  entry: ((...args: unknown[]) => unknown) | undefined;
  hooks: Record<string, ((...args: unknown[]) => unknown) | undefined>;
}

export type CompileResult = { ok: true; program: CompiledProgram } | { ok: false; error: RawError };

export interface CompileOptions {
  /** 是否在 exec 中附上區域變數快照（task 模式與敵方程式不需要） */
  captureVars: boolean;
  /** 入口函式名稱，例如 "onTurn"、"canAttack" */
  entryName: string;
  /** 以參數注入的全域名稱（API）；其餘全域會被遮蔽成 undefined */
  apiNames: string[];
  /**
   * 額外進入點名稱（例如生命週期回呼 onBattleStart／onDamaged／onEnemyDefeated）。
   * 未提供時 instantiate 回傳值與原版完全一致（只有入口函式）；
   * 有提供時改回傳 { entry, hooks: { <name>: 函式或 undefined } }。
   */
  extraEntries?: readonly string[];
}

/** 被遮蔽成 undefined 的瀏覽器／Node 全域（盡力而為；真正的隔離靠 Web Worker） */
const SHADOWED_GLOBALS = [
  'window', 'self', 'globalThis', 'global', 'document', 'fetch', 'XMLHttpRequest', 'WebSocket',
  'importScripts', 'postMessage', 'localStorage', 'sessionStorage', 'indexedDB', 'navigator', 'location',
  'setTimeout', 'setInterval', 'setImmediate', 'queueMicrotask', 'requestAnimationFrame',
  'Date', 'performance', 'process', 'require', 'module', 'Function', 'WebAssembly',
  'SharedArrayBuffer', 'Atomics', 'Worker', 'Proxy', 'Reflect',
];

const API_CALLS = new Set(['moveTo', 'attack', 'log']);
const IDENT_RE = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

// ───────────────────────── 語法檢查 ─────────────────────────

function acornToRaw(e: unknown): RawError {
  const err = e as { message?: unknown; loc?: { line: number; column: number } };
  const msg = String(err.message ?? 'Syntax error').replace(/\s*\(\d+:\d+\)$/, '');
  return {
    raw: `SyntaxError: ${msg}`,
    line: err.loc ? err.loc.line : null,
    column: err.loc ? err.loc.column + 1 : null,
  };
}

function findUnsupported(root: Node): { what: string; node: Node } | null {
  let found: { what: string; node: Node } | null = null;
  const visit = (n: unknown): void => {
    if (found || n === null || typeof n !== 'object') return;
    const node = n as Node;
    if (typeof node.type !== 'string') return;
    switch (node.type) {
      case 'ClassDeclaration':
      case 'ClassExpression':
        found = { what: 'class', node };
        return;
      case 'AwaitExpression':
        found = { what: 'await', node };
        return;
      case 'ImportDeclaration':
      case 'ImportExpression':
      case 'ExportNamedDeclaration':
      case 'ExportDefaultDeclaration':
      case 'ExportAllDeclaration':
        found = { what: 'import/export', node };
        return;
      case 'MetaProperty':
        found = { what: 'import.meta', node };
        return;
      case 'Identifier':
        if (node.name === 'eval') {
          found = { what: 'eval', node };
          return;
        }
        break;
      case 'ForOfStatement':
        if (node.await) {
          found = { what: 'for await', node };
          return;
        }
        break;
      case 'FunctionDeclaration':
      case 'FunctionExpression':
      case 'ArrowFunctionExpression':
        if (node.async) {
          found = { what: 'async function', node };
          return;
        }
        break;
    }
    for (const k of Object.keys(node)) {
      if (k === 'loc') continue;
      const v = node[k];
      if (Array.isArray(v)) v.forEach(visit);
      else visit(v);
    }
  };
  visit(root);
  return found;
}

function parseCode(code: string): { ok: true; ast: Node } | { ok: false; error: RawError } {
  let ast: Node;
  try {
    ast = parse(code, { ecmaVersion: 2020, sourceType: 'module', locations: true }) as unknown as Node;
  } catch (e) {
    return { ok: false, error: acornToRaw(e) };
  }
  const bad = findUnsupported(ast);
  if (bad) {
    const start = bad.node.loc?.start;
    return {
      ok: false,
      error: {
        raw: `SyntaxError: Unsupported syntax: ${bad.what}`,
        line: start ? start.line : null,
        column: start ? start.column + 1 : null,
      },
    };
  }
  return { ok: true, ast };
}

/** 只做語法檢查（不執行） */
export function checkSyntax(code: string): { ok: true } | ({ ok: false } & RawError) {
  const r = parseCode(code);
  return r.ok ? { ok: true } : { ok: false, ...r.error };
}

// ───────────────────────── AST 工具 ─────────────────────────

const id = (name: string): Node => ({ type: 'Identifier', name });
const lit = (value: string | number | boolean): Node => ({ type: 'Literal', value });
const call = (callee: Node, args: Node[]): Node => ({ type: 'CallExpression', callee, arguments: args, optional: false });
const arrow = (body: Node): Node => ({ type: 'ArrowFunctionExpression', params: [], body, expression: true, async: false, generator: false });
const exprStmt = (expression: Node): Node => ({ type: 'ExpressionStatement', expression });
const seq = (a: Node, b: Node): Node => ({ type: 'SequenceExpression', expressions: [a, b] });

function patternNames(p: Node | null | undefined, out: string[]): void {
  if (!p) return;
  switch (p.type) {
    case 'Identifier':
      out.push(p.name);
      break;
    case 'ObjectPattern':
      for (const prop of p.properties as Node[]) patternNames(prop.type === 'RestElement' ? prop.argument : prop.value, out);
      break;
    case 'ArrayPattern':
      for (const el of p.elements as Array<Node | null>) patternNames(el, out);
      break;
    case 'RestElement':
      patternNames(p.argument, out);
      break;
    case 'AssignmentPattern':
      patternNames(p.left, out);
      break;
  }
}

/** 收集會被提升到函式作用域的 var 名稱（不進入巢狀函式） */
function collectVarNames(stmts: Node[], out: string[]): void {
  const walk = (s: Node | null | undefined): void => {
    if (!s) return;
    switch (s.type) {
      case 'VariableDeclaration':
        if (s.kind === 'var') for (const d of s.declarations as Node[]) patternNames(d.id, out);
        break;
      case 'IfStatement':
        walk(s.consequent);
        walk(s.alternate);
        break;
      case 'ForStatement':
        walk(s.init);
        walk(s.body);
        break;
      case 'ForInStatement':
      case 'ForOfStatement':
        walk(s.left);
        walk(s.body);
        break;
      case 'WhileStatement':
      case 'DoWhileStatement':
      case 'LabeledStatement':
        walk(s.body);
        break;
      case 'BlockStatement':
        (s.body as Node[]).forEach(walk);
        break;
      case 'TryStatement':
        walk(s.block);
        if (s.handler) walk(s.handler.body);
        walk(s.finalizer);
        break;
      case 'SwitchStatement':
        for (const c of s.cases as Node[]) (c.consequent as Node[]).forEach(walk);
        break;
    }
  };
  stmts.forEach(walk);
}

// ───────────────────────── 插樁 ─────────────────────────

interface Binding {
  kind: 'var' | 'lex';
  initialized: boolean;
}
interface Scope {
  fn: object;
  names: Map<string, Binding>;
  /** switch 的 case 之間 let/const 可能還在 TDZ，一律用安全讀取 */
  alwaysGuard: boolean;
}

class Instrumenter {
  private scopes: Scope[] = [];
  private fn: object = {};

  constructor(private readonly captureVars: boolean) {}

  program(ast: Node): void {
    const sc = this.push(false);
    this.declareFunctionLevel(sc, ast.body);
    ast.body = this.statements(ast.body);
    this.pop();
  }

  // ── 作用域 ──
  private push(alwaysGuard: boolean): Scope {
    const sc: Scope = { fn: this.fn, names: new Map(), alwaysGuard };
    this.scopes.push(sc);
    return sc;
  }
  private pop(): void {
    this.scopes.pop();
  }
  private top(): Scope {
    return this.scopes[this.scopes.length - 1] as Scope;
  }
  private declareFunctionLevel(sc: Scope, stmts: Node[]): void {
    const vars: string[] = [];
    collectVarNames(stmts, vars);
    for (const n of vars) sc.names.set(n, { kind: 'var', initialized: true });
    this.declareLexical(sc, stmts);
  }
  private declareLexical(sc: Scope, stmts: Node[]): void {
    for (const s of stmts) {
      if (s.type === 'VariableDeclaration' && s.kind !== 'var') {
        const names: string[] = [];
        for (const d of s.declarations as Node[]) patternNames(d.id, names);
        for (const n of names) sc.names.set(n, { kind: 'lex', initialized: false });
      }
    }
  }

  /** 目前可見的區域變數（名稱 → 是否需要安全讀取） */
  private visible(): Array<{ name: string; guarded: boolean }> {
    const vis = new Map<string, boolean>();
    for (const sc of this.scopes) {
      for (const [name, b] of sc.names) {
        if (b.kind === 'var') {
          vis.set(name, false);
        } else if (sc.fn === this.fn && !sc.alwaysGuard) {
          if (b.initialized) vis.set(name, false);
          else vis.delete(name); // 同函式內尚未初始化的 let/const 會遮住外層同名變數
        } else {
          vis.set(name, true);
        }
      }
    }
    vis.delete('__proto__');
    return [...vis].map(([name, guarded]) => ({ name, guarded }));
  }

  private execCall(line: number): Node {
    const args: Node[] = [lit(line)];
    if (this.captureVars) {
      const entries = this.visible();
      if (entries.length > 0) {
        const props = entries.map(({ name, guarded }) => ({
          type: 'Property',
          kind: 'init',
          method: false,
          shorthand: false,
          computed: false,
          key: lit(name),
          value: guarded ? call(id('__pt_t'), [arrow(id(name))]) : id(name),
        }));
        args.push(arrow({ type: 'ObjectExpression', properties: props }));
      }
    }
    return call(id('__pt_x'), args);
  }

  // ── 陳述式 ──
  private statements(list: Node[]): Node[] {
    const out: Node[] = [];
    for (const s of list) {
      const line = this.prefixLine(s);
      if (line !== null) out.push(exprStmt(this.execCall(line)));
      this.stmt(s);
      out.push(s);
      if (s.type === 'VariableDeclaration' && s.kind !== 'var') {
        const names: string[] = [];
        for (const d of s.declarations as Node[]) patternNames(d.id, names);
        const sc = this.top();
        for (const n of names) {
          const b = sc.names.get(n);
          if (b) b.initialized = true;
        }
      }
    }
    return out;
  }

  /** 該陳述式前是否要發出 exec；if／while／for 在條件處自己發出 */
  private prefixLine(s: Node): number | null {
    if (s.type === 'ExpressionStatement' && typeof s.directive === 'string') return null;
    switch (s.type) {
      case 'ExpressionStatement':
      case 'VariableDeclaration':
      case 'ReturnStatement':
      case 'ThrowStatement':
      case 'BreakStatement':
      case 'ContinueStatement':
      case 'ForInStatement':
      case 'ForOfStatement':
      case 'DoWhileStatement':
      case 'TryStatement':
      case 'SwitchStatement':
        return s.loc ? s.loc.start.line : null;
      default:
        return null;
    }
  }

  /** 非區塊的子陳述式（if (x) y;）包成區塊以便前置 exec */
  private sub(s: Node): Node {
    if (s.type === 'BlockStatement') {
      this.stmt(s);
      return s;
    }
    const blk: Node = { type: 'BlockStatement', body: [s] };
    this.stmt(blk);
    return blk;
  }

  private stmt(s: Node): void {
    switch (s.type) {
      case 'ExpressionStatement':
        s.expression = this.expr(s.expression);
        break;
      case 'VariableDeclaration':
        for (const d of s.declarations as Node[]) if (d.init) d.init = this.expr(d.init);
        break;
      case 'ReturnStatement':
      case 'ThrowStatement':
        if (s.argument) s.argument = this.expr(s.argument);
        break;
      case 'IfStatement': {
        const line = s.loc ? s.loc.start.line : 0;
        s.test = seq(this.execCall(line), this.expr(s.test));
        s.consequent = this.sub(s.consequent);
        if (s.alternate) {
          if (s.alternate.type === 'IfStatement') this.stmt(s.alternate);
          else s.alternate = this.sub(s.alternate);
        }
        break;
      }
      case 'WhileStatement': {
        const line = s.loc ? s.loc.start.line : 0;
        s.test = seq(this.execCall(line), this.expr(s.test));
        s.body = this.sub(s.body);
        break;
      }
      case 'DoWhileStatement': {
        s.body = this.sub(s.body);
        const line = s.test.loc ? s.test.loc.start.line : 0;
        s.test = seq(this.execCall(line), this.expr(s.test));
        break;
      }
      case 'ForStatement': {
        const line = s.loc ? s.loc.start.line : 0;
        const sc = this.push(false);
        if (s.init && s.init.type === 'VariableDeclaration') {
          if (s.init.kind !== 'var') {
            const names: string[] = [];
            for (const d of s.init.declarations as Node[]) patternNames(d.id, names);
            for (const n of names) sc.names.set(n, { kind: 'lex', initialized: true });
          }
          for (const d of s.init.declarations as Node[]) if (d.init) d.init = this.expr(d.init);
        } else if (s.init) {
          s.init = this.expr(s.init);
        }
        s.test = seq(this.execCall(line), s.test ? this.expr(s.test) : lit(true));
        if (s.update) s.update = this.expr(s.update);
        s.body = this.sub(s.body);
        this.pop();
        break;
      }
      case 'ForInStatement':
      case 'ForOfStatement': {
        const sc = this.push(false);
        if (s.left.type === 'VariableDeclaration' && s.left.kind !== 'var') {
          const names: string[] = [];
          for (const d of s.left.declarations as Node[]) patternNames(d.id, names);
          for (const n of names) sc.names.set(n, { kind: 'lex', initialized: true });
        }
        s.right = this.expr(s.right);
        s.body = this.sub(s.body);
        this.pop();
        break;
      }
      case 'BlockStatement': {
        const sc = this.push(false);
        this.declareLexical(sc, s.body);
        s.body = this.statements(s.body);
        this.pop();
        break;
      }
      case 'TryStatement': {
        this.stmt(s.block);
        if (s.handler) {
          const sc = this.push(false);
          const names: string[] = [];
          patternNames(s.handler.param, names);
          for (const n of names) sc.names.set(n, { kind: 'var', initialized: true });
          this.stmt(s.handler.body);
          this.pop();
        }
        if (s.finalizer) this.stmt(s.finalizer);
        break;
      }
      case 'SwitchStatement': {
        s.discriminant = this.expr(s.discriminant);
        const sc = this.push(true);
        for (const c of s.cases as Node[]) this.declareLexical(sc, c.consequent);
        for (const c of s.cases as Node[]) {
          if (c.test) c.test = this.expr(c.test);
          c.consequent = this.statements(c.consequent);
        }
        this.pop();
        break;
      }
      case 'LabeledStatement':
        this.stmt(s.body);
        break;
      case 'FunctionDeclaration':
        this.func(s);
        break;
      default:
        break; // Break／Continue／Empty／Debugger
    }
  }

  // ── 函式 ──
  private func(f: Node): void {
    const savedFn = this.fn;
    this.fn = {};
    f.params = (f.params as Node[]).map((p) => this.expr(p));
    const sc = this.push(false);
    const names: string[] = [];
    for (const p of f.params as Node[]) patternNames(p, names);
    for (const n of names) sc.names.set(n, { kind: 'var', initialized: true });
    if (f.body.type === 'BlockStatement') {
      this.declareFunctionLevel(sc, f.body.body);
      f.body.body = this.statements(f.body.body);
    } else {
      // 運算式箭頭函式：改成區塊並發出 exec
      const line = f.body.loc ? f.body.loc.start.line : 0;
      const body = this.expr(f.body);
      f.body = {
        type: 'BlockStatement',
        body: [exprStmt(this.execCall(line)), { type: 'ReturnStatement', argument: body }],
      };
      f.expression = false;
    }
    this.pop();
    this.fn = savedFn;
  }

  // ── 運算式（找出巢狀函式與行動呼叫）──
  private expr(n: Node): Node {
    if (n === null || typeof n !== 'object' || typeof n.type !== 'string') return n;
    switch (n.type) {
      case 'FunctionExpression':
      case 'ArrowFunctionExpression':
        this.func(n);
        return n;
      case 'CallExpression': {
        n.callee = this.expr(n.callee);
        n.arguments = (n.arguments as Node[]).map((a) => this.expr(a));
        if (!n.optional && n.callee.type === 'Identifier' && API_CALLS.has(n.callee.name)) {
          const line = n.loc ? n.loc.start.line : 0;
          return call(id('__pt_c'), [lit(line), lit(n.callee.name), n.callee, ...n.arguments]);
        }
        return n;
      }
      default:
        for (const k of Object.keys(n)) {
          if (k === 'loc' || k === 'type') continue;
          const v = n[k];
          if (Array.isArray(v)) {
            n[k] = v.map((c) => (c && typeof c === 'object' && typeof c.type === 'string' ? this.expr(c) : c));
          } else if (v && typeof v === 'object' && typeof v.type === 'string') {
            n[k] = this.expr(v);
          }
        }
        return n;
    }
  }
}

// ───────────────────────── 對外 ─────────────────────────

export function compileProgram(code: string, opts: CompileOptions): CompileResult {
  if (!IDENT_RE.test(opts.entryName)) {
    return { ok: false, error: { raw: `SyntaxError: Invalid function name "${opts.entryName}"`, line: null, column: null } };
  }
  const parsed = parseCode(code);
  if (!parsed.ok) return parsed;

  new Instrumenter(opts.captureVars).program(parsed.ast);
  const extra = opts.extraEntries;
  if (extra) {
    for (const name of extra) {
      if (!IDENT_RE.test(name)) {
        return { ok: false, error: { raw: `SyntaxError: Invalid function name "${name}"`, line: null, column: null } };
      }
    }
  }
  const body = generate(parsed.ast as unknown as Parameters<typeof generate>[0]);
  const ret = extra
    ? `return { entry: typeof ${opts.entryName} === "function" ? ${opts.entryName} : undefined, hooks: { ` +
      extra.map((n) => `${n}: typeof ${n} === "function" ? ${n} : undefined`).join(', ') +
      ` } };`
    : `return typeof ${opts.entryName} === "function" ? ${opts.entryName} : undefined;`;
  const source = `"use strict";\nreturn (function () {\n${body}\n${ret}\n})();`;

  const apiNames = [...opts.apiNames];
  const shadows = SHADOWED_GLOBALS.filter((n) => !apiNames.includes(n));
  let factory: (...a: unknown[]) => unknown;
  try {
    factory = new Function('__pt_x', '__pt_c', '__pt_t', ...apiNames, ...shadows, source) as (...a: unknown[]) => unknown;
  } catch (e) {
    const msg = e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : 'Syntax error';
    return { ok: false, error: { raw: `SyntaxError: ${msg}`, line: null, column: null } };
  }
  return {
    ok: true,
    program: {
      instantiate: (hooks, env) =>
        factory(hooks.x, hooks.c, hooks.t, ...apiNames.map((n) => env[n]), ...shadows.map(() => undefined)),
    },
  };
}

/** 供測試與除錯：回傳插樁後的程式碼 */
export function debugInstrument(code: string, captureVars = true): string {
  const parsed = parseCode(code);
  if (!parsed.ok) throw new Error(parsed.error.raw);
  new Instrumenter(captureVars).program(parsed.ast);
  return generate(parsed.ast as unknown as Parameters<typeof generate>[0]);
}
