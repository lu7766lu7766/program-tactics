import {
  RPC_PROTOCOL_VERSION,
  type RpcMethod,
  type RpcResponse,
  type SignInResult,
  type StorageApi,
} from '@pt/contracts';
import { SHEET_NAMES, TEACHERS_HEADERS, handleDoPost, handleRpc, type StorageAdapters } from '../src';
import {
  TEST_CLIENT_ID,
  createFakeAdapters,
  fakeIdToken,
  type FakeAdaptersContext,
  type FakeContentOutput,
} from './fake-adapters';

export type Call = <M extends RpcMethod>(
  session: string,
  method: M,
  ...args: Parameters<StorageApi[M]>
) => RpcResponse<Awaited<ReturnType<StorageApi[M]>>>;

export interface Harness {
  ctx: FakeAdaptersContext;
  adapters: StorageAdapters;
  addTeacher(email: string): void;
  idToken(email: string, overrides?: Record<string, unknown>): string;
  /** 以 ID token 走 signIn，回傳完整回應 */
  signInRaw(idToken: string): RpcResponse<SignInResult>;
  /** 簽入並回傳 session token（失敗時丟例外） */
  login(email: string, name?: string): string;
  call: Call;
  /** 呼叫並要求成功，回傳 result */
  ok<M extends RpcMethod>(
    session: string,
    method: M,
    ...args: Parameters<StorageApi[M]>
  ): Awaited<ReturnType<StorageApi[M]>>;
  /** 呼叫並要求失敗，回傳錯誤回應 */
  err<M extends RpcMethod>(
    session: string,
    method: M,
    ...args: Parameters<StorageApi[M]>
  ): Extract<RpcResponse, { ok: false }>;
}

export function createHarness(solutions: Record<string, string> = {}): Harness {
  const ctx = createFakeAdapters(solutions);
  const adapters = ctx.adapters;

  const rpc = (body: unknown): RpcResponse => handleRpc(adapters, JSON.stringify(body));

  const harness: Harness = {
    ctx,
    adapters,
    addTeacher(email) {
      adapters.spreadsheet.ensureSheet(SHEET_NAMES.teachers, TEACHERS_HEADERS).appendRow([email, '']);
    },
    idToken(email, overrides = {}) {
      return fakeIdToken({
        iss: 'https://accounts.google.com',
        aud: TEST_CLIENT_ID,
        sub: `sub-${email}`,
        email,
        email_verified: true,
        name: `用戶 ${email.split('@')[0]}`,
        iat: ctx.nowSec(),
        exp: ctx.nowSec() + 3600,
        ...overrides,
      });
    },
    signInRaw(idToken) {
      return rpc({
        v: RPC_PROTOCOL_VERSION,
        method: 'signIn',
        args: [idToken],
        clientVersion: 'test',
      }) as RpcResponse<SignInResult>;
    },
    login(email, name) {
      const res = harness.signInRaw(harness.idToken(email, name ? { name } : {}));
      if (!res.ok) throw new Error(`signIn 失敗：${res.error} ${res.message}`);
      return res.result.sessionToken;
    },
    call(session, method, ...args) {
      return rpc({
        v: RPC_PROTOCOL_VERSION,
        method,
        args,
        session,
        clientVersion: 'test',
      }) as never;
    },
    ok(session, method, ...args) {
      const res = harness.call(session, method, ...args);
      if (!res.ok) throw new Error(`${method} 失敗：${res.error} ${res.message}`);
      return res.result as never;
    },
    err(session, method, ...args) {
      const res = harness.call(session, method, ...args);
      if (res.ok) throw new Error(`${method} 預期失敗但成功了`);
      return res;
    },
  };
  return harness;
}

export function doPostJson(h: Harness, body: string): FakeContentOutput {
  return handleDoPost(h.adapters, { postData: { contents: body } }) as FakeContentOutput;
}
