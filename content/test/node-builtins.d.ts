// 專案沒有安裝 @types/node；金樣本回歸測試只用到這幾個 Node 內建函式，這裡補最小宣告。
declare module 'node:crypto' {
  export function createHash(algorithm: 'sha256'): {
    update(data: string): { digest(encoding: 'hex'): string };
  };
}
declare module 'node:fs' {
  export function writeFileSync(path: URL, data: string): void;
}
