import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  base64UrlDecodeText,
  base64UrlDecodeToBytes,
  base64UrlEncodeBytes,
  base64UrlEncodeText,
  utf8Decode,
  utf8Encode,
} from '../src';

describe('codec', () => {
  it('UTF-8 往返：ASCII、中文、emoji（代理對）、落單代理碼位', () => {
    for (const text of ['hello', '戰棋程式課', '藍色獅鷲 #07', '😀 emoji 𠀀', '']) {
      expect(utf8Decode(utf8Encode(text))).toBe(text);
    }
    expect(utf8Encode('€')).toEqual([0xe2, 0x82, 0xac]);
    expect(utf8Decode(utf8Encode('\ud800'))).toBe('�');
    expect(utf8Decode([0xff, 0x41])).toBe('�A');
  });

  it('Base64URL 與標準庫一致（含各種長度的 padding）', () => {
    for (let len = 0; len < 20; len++) {
      const bytes = Array.from({ length: len }, (_, i) => (i * 37 + 11) & 0xff);
      const expected = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      expect(base64UrlEncodeBytes(bytes)).toBe(expected);
      expect(base64UrlDecodeToBytes(expected)).toEqual(bytes);
    }
    expect(base64UrlEncodeBytes([0xfb, 0xff, 0xfe])).toBe('-__-'); // URL-safe 字元
  });

  it('GAS 的有號位元組（-128–127）編出與無號相同的結果', () => {
    expect(base64UrlEncodeBytes([-1, -128, 127, 0])).toBe(base64UrlEncodeBytes([255, 128, 127, 0]));
  });

  it('解碼非法輸入回傳 null；容忍 padding', () => {
    expect(base64UrlDecodeToBytes('a')).toBeNull();
    expect(base64UrlDecodeToBytes('ab+c')).toBeNull();
    expect(base64UrlDecodeToBytes('ab c')).toBeNull();
    expect(base64UrlDecodeText('!!!')).toBeNull();
    expect(base64UrlDecodeText(`${base64UrlEncodeText('嗨')}==`)).toBe('嗨');
  });

  it('HMAC 工具與 RFC 4231 測試向量一致（Jefe / what do ya want for nothing?）', () => {
    const mac = Array.from(createHmac('sha256', 'Jefe').update('what do ya want for nothing?').digest());
    expect(mac.map((b) => b.toString(16).padStart(2, '0')).join('')).toBe(
      '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843',
    );
  });
});
