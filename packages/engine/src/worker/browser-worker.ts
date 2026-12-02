/**
 * 瀏覽器端：用 Blob URL 建立 Worker（Worker 原始碼已 inline 在 worker-source.generated.ts，沒有外部 worker 檔）。
 * 這樣在 vite-plugin-singlefile 單檔打包，以及 GAS HtmlService 的 iframe 裡都不需要額外檔案。
 */
import type { WorkerLike } from './worker-engine';
import { WORKER_SOURCE } from './worker-source.generated';

let blobUrl: string | null = null;

/** 目前環境能不能建立 Blob Worker（Node、沒有 Blob／Worker 的環境為 false）。 */
export function isBlobWorkerSupported(): boolean {
  return (
    typeof Worker === 'function' &&
    typeof Blob === 'function' &&
    typeof URL === 'function' &&
    typeof URL.createObjectURL === 'function'
  );
}

/** Blob URL 整個頁面共用一個（內容固定），不 revoke；每次呼叫只是用它 new 一個新 Worker。 */
function getBlobUrl(): string {
  if (blobUrl === null) blobUrl = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: 'text/javascript' }));
  return blobUrl;
}

export function createBlobWorker(): WorkerLike {
  const w = new Worker(getBlobUrl());
  const like: WorkerLike = {
    postMessage: (m) => w.postMessage(m),
    terminate: () => w.terminate(),
    onmessage: null,
    onerror: null,
  };
  w.onmessage = (ev) => like.onmessage?.({ data: ev.data });
  w.onerror = (ev) => {
    ev.preventDefault();
    like.onerror?.(ev);
  };
  return like;
}
