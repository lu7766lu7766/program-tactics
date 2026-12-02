// 專案沒有安裝 @types/node；worker-source.test.ts 只用到 vm.runInNewContext，這裡補最小宣告。
declare module 'node:vm' {
  const vm: { runInNewContext(code: string, contextObject?: object): unknown };
  export default vm;
}
