/**
 * 純 TypeScript 的 UTF-8／Base64URL／常數時間比較。
 * 不依賴 TextEncoder、Buffer、btoa（GAS V8 沒有），讓測試與 GAS 走同一套程式。
 */

const B64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const B64URL_LOOKUP: Record<string, number> = (() => {
  const map: Record<string, number> = {};
  for (let i = 0; i < B64URL.length; i++) map[B64URL.charAt(i)] = i;
  return map;
})();

export function utf8Encode(text: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let cp = text.charCodeAt(i);
    if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        cp = 0x10000 + ((cp - 0xd800) << 10) + (next - 0xdc00);
        i += 1;
      }
    }
    if (cp >= 0xd800 && cp <= 0xdfff) cp = 0xfffd; // 落單的代理碼位
    if (cp < 0x80) {
      out.push(cp);
    } else if (cp < 0x800) {
      out.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    } else if (cp < 0x10000) {
      out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else {
      out.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f),
      );
    }
  }
  return out;
}

/** 寬鬆解碼：遇到不合法位元組以 U+FFFD 取代，不丟例外。 */
export function utf8Decode(bytes: ArrayLike<number>): string {
  let out = '';
  let i = 0;
  const n = bytes.length;
  while (i < n) {
    const b0 = (bytes[i] ?? 0) & 0xff;
    let cp = 0xfffd;
    let len = 1;
    if (b0 < 0x80) {
      cp = b0;
    } else if (b0 >= 0xc2 && b0 <= 0xdf && i + 1 < n && isCont(bytes[i + 1])) {
      cp = ((b0 & 0x1f) << 6) | ((bytes[i + 1] ?? 0) & 0x3f);
      len = 2;
    } else if (b0 >= 0xe0 && b0 <= 0xef && i + 2 < n && isCont(bytes[i + 1]) && isCont(bytes[i + 2])) {
      const v = ((b0 & 0x0f) << 12) | (((bytes[i + 1] ?? 0) & 0x3f) << 6) | ((bytes[i + 2] ?? 0) & 0x3f);
      if (v >= 0x800 && !(v >= 0xd800 && v <= 0xdfff)) {
        cp = v;
        len = 3;
      }
    } else if (
      b0 >= 0xf0 &&
      b0 <= 0xf4 &&
      i + 3 < n &&
      isCont(bytes[i + 1]) &&
      isCont(bytes[i + 2]) &&
      isCont(bytes[i + 3])
    ) {
      const v =
        ((b0 & 0x07) << 18) |
        (((bytes[i + 1] ?? 0) & 0x3f) << 12) |
        (((bytes[i + 2] ?? 0) & 0x3f) << 6) |
        ((bytes[i + 3] ?? 0) & 0x3f);
      if (v >= 0x10000 && v <= 0x10ffff) {
        cp = v;
        len = 4;
      }
    }
    if (cp >= 0x10000) {
      const c = cp - 0x10000;
      out += String.fromCharCode(0xd800 + (c >> 10), 0xdc00 + (c & 0x3ff));
    } else {
      out += String.fromCharCode(cp);
    }
    i += len;
  }
  return out;
}

function isCont(b: number | undefined): boolean {
  return b !== undefined && (b & 0xc0) === 0x80;
}

/** Base64URL（無 padding）。bytes 可為 0–255 或 GAS 的有號位元組（-128–127）。 */
export function base64UrlEncodeBytes(bytes: ArrayLike<number>): string {
  let out = '';
  const n = bytes.length;
  for (let i = 0; i < n; i += 3) {
    const b0 = (bytes[i] ?? 0) & 0xff;
    const b1 = i + 1 < n ? (bytes[i + 1] ?? 0) & 0xff : 0;
    const b2 = i + 2 < n ? (bytes[i + 2] ?? 0) & 0xff : 0;
    out += B64URL.charAt(b0 >> 2);
    out += B64URL.charAt(((b0 & 0x03) << 4) | (b1 >> 4));
    if (i + 1 < n) out += B64URL.charAt(((b1 & 0x0f) << 2) | (b2 >> 6));
    if (i + 2 < n) out += B64URL.charAt(b2 & 0x3f);
  }
  return out;
}

/** 解 Base64URL；含非法字元或長度不可能時回傳 null。容忍尾端 '=' padding。 */
export function base64UrlDecodeToBytes(text: string): number[] | null {
  const clean = text.replace(/=+$/, '');
  if (clean.length % 4 === 1) return null;
  const out: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (let i = 0; i < clean.length; i++) {
    const v = B64URL_LOOKUP[clean.charAt(i)];
    if (v === undefined) return null;
    buffer = (buffer << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((buffer >> bits) & 0xff);
    }
  }
  return out;
}

export function base64UrlEncodeText(text: string): string {
  return base64UrlEncodeBytes(utf8Encode(text));
}

export function base64UrlDecodeText(text: string): string | null {
  const bytes = base64UrlDecodeToBytes(text);
  return bytes === null ? null : utf8Decode(bytes);
}

/** 常數時間字串比較（長度不同也走完整個迴圈，不提早回傳）。 */
export function constantTimeEqual(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}
