/**
 * 主執行緒 ↔ Worker 的訊息協定。
 *
 * 每次呼叫都新開一個 Worker；主執行緒產生不可猜的 nonce 隨請求傳入，
 * Worker 把它存在學生程式碰不到的閉包裡，之後的每則回覆都附上同一個 nonce，
 * 主執行緒只接受 nonce 正確的訊息（學生程式自己呼叫 postMessage 假造的結果會被忽略）。
 */
import type { CheckResult, RunBattleInput, RunTestsInput, TestCaseResult, TestReport, Trace } from '@pt/contracts';

export type WorkerRequest =
  | { nonce: string; kind: 'runTests'; input: RunTestsInput }
  | { nonce: string; kind: 'runBattle'; input: RunBattleInput }
  | { nonce: string; kind: 'check'; input: { code: string } };

export type WorkerReply =
  /** 已收到請求、即將開始執行學生程式（主執行緒據此重新起算牆鐘，不把 Worker 啟動時間算進去） */
  | { nonce: string; type: 'started' }
  /** runTests：第 index 題跑完（超時時主執行緒靠它知道卡在哪一題） */
  | { nonce: string; type: 'progress'; index: number; result: TestCaseResult }
  | { nonce: string; type: 'done'; kind: 'runTests'; result: TestReport }
  | { nonce: string; type: 'done'; kind: 'runBattle'; result: Trace }
  | { nonce: string; type: 'done'; kind: 'check'; result: CheckResult }
  /** 引擎本身出了預期外的例外（不是學生程式的錯；學生程式的錯都在 Trace／TestReport 裡） */
  | { nonce: string; type: 'failed'; error: string };
