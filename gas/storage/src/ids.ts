import { JOIN_CODE_ALPHABET, JOIN_CODE_LENGTH } from '@pt/contracts';
import { MESSAGES, RpcError } from './errors';

const CLASS_ID_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const MAX_ATTEMPTS = 200;

function randomString(
  alphabet: string,
  length: number,
  prefix: string,
  randomInt: (maxExclusive: number) => number,
): string {
  let out = prefix;
  for (let i = 0; i < length; i++) {
    out += alphabet.charAt(randomInt(alphabet.length));
  }
  return out;
}

/** 產生全域不重複的加入代碼（只用 JOIN_CODE_ALPHABET，已存在則重抽）。existing 內的代碼須為大寫。 */
export function generateJoinCode(
  existing: ReadonlySet<string>,
  randomInt: (maxExclusive: number) => number,
): string {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const code = randomString(JOIN_CODE_ALPHABET, JOIN_CODE_LENGTH, '', randomInt);
    if (!existing.has(code)) return code;
  }
  throw new RpcError('INTERNAL', MESSAGES.internal);
}

/** 班級 ID：不可猜的隨機字串（c- 加 12 碼），不直接使用代碼。 */
export function generateClassId(
  existing: ReadonlySet<string>,
  randomInt: (maxExclusive: number) => number,
): string {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const id = randomString(CLASS_ID_ALPHABET, 12, 'c-', randomInt);
    if (!existing.has(id)) return id;
  }
  throw new RpcError('INTERNAL', MESSAGES.internal);
}
