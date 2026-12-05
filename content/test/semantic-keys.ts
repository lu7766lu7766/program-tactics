/**
 * 從學生程式（標準解、起始碼）用 acorn AST 抽出「語意鍵」，供兵書覆蓋測試比對。
 * 鍵的詞彙（兵書條目的 covers 也用同一套）：
 *   syntax:function|return|let|const|var|if|else|else-if|for|for-of|for-in|while|do-while|break|continue
 *          |array-index|array-literal|object-literal|property-assign|template|arrow|ternary|try
 *          |onBattleStart|onDamaged|onEnemyDefeated（宣告名稱屬於 STUDENT_LIFECYCLE_HOOKS 的函式宣告）
 *   （註解 // 不抽鍵：它是沒有 covers 的概念條目）
 *   op:<運算子>（BinaryExpression、LogicalExpression、AssignmentExpression、UpdateExpression、一元 ! 與 -）
 *   fn:<名稱>        呼叫全域函式（自動排除：同檔宣告的函式、變數、參數、onTurn、生命週期回呼、本關 functionName）；
 *                    Math.xxx、JSON.xxx、Object.xxx 記成 fn:Math.xxx、fn:JSON.parse、fn:Object.keys
 *   method:<名稱>    呼叫物件的方法（例如 list.push(x) → method:push）
 *   prop:<名稱>      讀寫屬性（obj.hp → prop:hp）以及物件字面值的鍵
 *   value:number|string|boolean|null|undefined
 * 只看語意，不比對兵書的顯示文字。
 */
import { parse, type Node } from 'acorn';
import { STUDENT_LIFECYCLE_HOOKS } from '@pt/contracts';

type AnyNode = Node & Record<string, unknown>;

function declaredNames(root: AnyNode): Set<string> {
  const names = new Set<string>();
  const addPattern = (p: AnyNode | null | undefined): void => {
    if (!p) return;
    switch (p.type) {
      case 'Identifier':
        names.add(p.name as string);
        break;
      case 'ObjectPattern':
        for (const prop of p.properties as AnyNode[]) addPattern((prop.type === 'RestElement' ? prop.argument : prop.value) as AnyNode);
        break;
      case 'ArrayPattern':
        for (const el of p.elements as Array<AnyNode | null>) addPattern(el);
        break;
      case 'AssignmentPattern':
        addPattern(p.left as AnyNode);
        break;
      case 'RestElement':
        addPattern(p.argument as AnyNode);
        break;
    }
  };
  walk(root, (n) => {
    if (n.type === 'FunctionDeclaration' || n.type === 'FunctionExpression' || n.type === 'ArrowFunctionExpression') {
      if (n.type === 'FunctionDeclaration' && n.id) addPattern(n.id as AnyNode);
      for (const p of n.params as AnyNode[]) addPattern(p);
    }
    if (n.type === 'VariableDeclarator') addPattern(n.id as AnyNode);
    if (n.type === 'CatchClause') addPattern(n.param as AnyNode | null);
  });
  return names;
}

function walk(node: unknown, visit: (n: AnyNode, parent: AnyNode | null) => void, parent: AnyNode | null = null): void {
  if (Array.isArray(node)) {
    for (const x of node) walk(x, visit, parent);
    return;
  }
  if (node === null || typeof node !== 'object') return;
  const n = node as AnyNode;
  if (typeof n.type === 'string') {
    visit(n, parent);
    parent = n;
  }
  for (const [k, v] of Object.entries(n)) {
    if (k === 'type' || k === 'start' || k === 'end' || k === 'loc') continue;
    walk(v, visit, parent);
  }
}

/** 靜態函式命名空間：Math.ceil、JSON.parse、Object.keys 記成 fn:，不記成 method: */
const NAMESPACE_OBJECTS = new Set(['Math', 'JSON', 'Object']);

export interface SemanticKeyOptions {
  /** 本關任務函式名稱（呼叫它不算兵書的 fn:） */
  functionName?: string;
}

/** 抽出一段程式的語意鍵（解析失敗會丟出錯誤，讓測試明確失敗）。 */
export function extractSemanticKeys(code: string, opts: SemanticKeyOptions = {}): Set<string> {
  const keys = new Set<string>();
  const ast = parse(code, { ecmaVersion: 2022, sourceType: 'script' }) as unknown as AnyNode;

  const local = declaredNames(ast);
  if (opts.functionName) local.add(opts.functionName);
  local.add('onTurn');
  for (const hook of STUDENT_LIFECYCLE_HOOKS) local.add(hook);
  const calleeNodes = new Set<AnyNode>();

  walk(ast, (n) => {
    switch (n.type) {
      case 'FunctionDeclaration':
      case 'FunctionExpression':
        keys.add('syntax:function');
        if (n.type === 'FunctionDeclaration' && n.id) {
          const name = (n.id as AnyNode).name as string;
          if ((STUDENT_LIFECYCLE_HOOKS as readonly string[]).includes(name)) keys.add(`syntax:${name}`);
        }
        break;
      case 'TryStatement':
        keys.add('syntax:try');
        break;
      case 'ArrowFunctionExpression':
        keys.add('syntax:arrow');
        break;
      case 'ReturnStatement':
        keys.add('syntax:return');
        break;
      case 'VariableDeclaration':
        keys.add(`syntax:${n.kind as string}`);
        break;
      case 'VariableDeclarator':
        if (n.init) keys.add('op:=');
        break;
      case 'IfStatement': {
        keys.add('syntax:if');
        const alt = n.alternate as AnyNode | null;
        if (alt) keys.add(alt.type === 'IfStatement' ? 'syntax:else-if' : 'syntax:else');
        break;
      }
      case 'ForStatement':
        keys.add('syntax:for');
        break;
      case 'ForOfStatement':
        keys.add('syntax:for-of');
        break;
      case 'ForInStatement':
        keys.add('syntax:for-in');
        break;
      case 'WhileStatement':
        keys.add('syntax:while');
        break;
      case 'DoWhileStatement':
        keys.add('syntax:do-while');
        break;
      case 'BreakStatement':
        keys.add('syntax:break');
        break;
      case 'ContinueStatement':
        keys.add('syntax:continue');
        break;
      case 'ConditionalExpression':
        keys.add('syntax:ternary');
        break;
      case 'TemplateLiteral':
        keys.add('syntax:template');
        break;
      case 'ArrayExpression':
        keys.add('syntax:array-literal');
        break;
      case 'ObjectExpression':
        keys.add('syntax:object-literal');
        for (const p of n.properties as AnyNode[]) {
          if (p.type === 'Property' && !p.computed) {
            const k = p.key as AnyNode;
            const name = k.type === 'Identifier' ? (k.name as string) : String(k.value);
            keys.add(`prop:${name}`);
          }
        }
        break;
      case 'BinaryExpression':
      case 'LogicalExpression':
        keys.add(`op:${n.operator as string}`);
        break;
      case 'AssignmentExpression':
        keys.add(`op:${n.operator as string}`);
        if ((n.left as AnyNode).type === 'MemberExpression') keys.add('syntax:property-assign');
        break;
      case 'UpdateExpression':
        keys.add(`op:${n.operator as string}`);
        break;
      case 'UnaryExpression':
        keys.add(`op:${n.operator as string}`);
        break;
      case 'Literal': {
        const v = n.value;
        if (typeof v === 'number') keys.add('value:number');
        else if (typeof v === 'string') keys.add('value:string');
        else if (typeof v === 'boolean') keys.add('value:boolean');
        else if (v === null && !('regex' in n)) keys.add('value:null');
        break;
      }
      case 'Identifier':
        if (n.name === 'undefined') keys.add('value:undefined');
        break;
      case 'CallExpression': {
        const callee = n.callee as AnyNode;
        calleeNodes.add(callee);
        if (callee.type === 'Identifier') {
          if (!local.has(callee.name as string)) keys.add(`fn:${callee.name as string}`);
        } else if (callee.type === 'MemberExpression' && !callee.computed) {
          const obj = callee.object as AnyNode;
          const prop = (callee.property as AnyNode).name as string;
          if (obj.type === 'Identifier' && NAMESPACE_OBJECTS.has(obj.name as string)) keys.add(`fn:${obj.name as string}.${prop}`);
          else keys.add(`method:${prop}`);
        }
        break;
      }
    }
  });

  // 屬性與索引：呼叫的 callee 不算屬性（上面已記成 method:／fn:Math.）
  walk(ast, (n) => {
    if (n.type !== 'MemberExpression') return;
    if (n.computed) {
      keys.add('syntax:array-index');
      return;
    }
    if (calleeNodes.has(n)) return;
    keys.add(`prop:${(n.property as AnyNode).name as string}`);
  });

  return keys;
}
