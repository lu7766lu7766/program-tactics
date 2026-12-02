declare module 'node:vm' {
  export interface Context extends Record<string, unknown> {}
  export function createContext(contextObject?: Record<string, unknown>): Context;
  export function runInContext(code: string, contextifiedObject: Context, options?: { filename?: string }): unknown;
}
