import type { EncryptedPayload } from '../types/sync';

const PBKDF2_ITERATIONS = 100_000;
const SALT_BYTE_LENGTH = 16;
const IV_BYTE_LENGTH = 12;
const KEY_BIT_LENGTH = 256;

const BASE64_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function getSubtleCrypto(): SubtleCrypto {
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj || !cryptoObj.subtle) {
    throw new Error('目前環境不支援 Web Crypto API (crypto.subtle)，無法執行端對端加解密。');
  }
  return cryptoObj.subtle;
}

function getRandomBytes(length: number): Uint8Array {
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj || typeof cryptoObj.getRandomValues !== 'function') {
    throw new Error('目前環境不支援 crypto.getRandomValues，無法產生安全亂數。');
  }
  const bytes = new Uint8Array(length);
  cryptoObj.getRandomValues(bytes);
  return bytes;
}

/**
 * Pure Uint8Array -> Base64 encoder (Node 20+, browsers, and Hermes safe without deprecated globals).
 */
export function bytesToBase64(bytes: Uint8Array): string {
  if (bytes.length === 0) return '';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b1 = bytes[i];
    const hasB2 = i + 1 < bytes.length;
    const hasB3 = i + 2 < bytes.length;
    const b2 = hasB2 ? bytes[i + 1] : 0;
    const b3 = hasB3 ? bytes[i + 2] : 0;

    const c1 = b1 >> 2;
    const c2 = ((b1 & 0x03) << 4) | (b2 >> 4);
    const c3 = ((b2 & 0x0f) << 2) | (b3 >> 6);
    const c4 = b3 & 0x3f;

    out += BASE64_ALPHABET[c1];
    out += BASE64_ALPHABET[c2];
    out += hasB2 ? BASE64_ALPHABET[c3] : '=';
    out += hasB3 ? BASE64_ALPHABET[c4] : '=';
  }
  return out;
}

/**
 * Pure Base64 -> Uint8Array decoder (Node 20+, browsers, and Hermes safe without deprecated globals).
 */
export function base64ToBytes(base64: string): Uint8Array {
  const cleaned = (base64 || '').replace(/\s+/g, '');
  if (!cleaned) return new Uint8Array(0);
  if (cleaned.length % 4 !== 0) {
    throw new Error('加密資料 Base64 格式無效（長度錯誤）。');
  }

  let padding = 0;
  if (cleaned.endsWith('==')) padding = 2;
  else if (cleaned.endsWith('=')) padding = 1;

  const outLength = (cleaned.length / 4) * 3 - padding;
  const out = new Uint8Array(outLength);

  let outIdx = 0;
  for (let i = 0; i < cleaned.length; i += 4) {
    const ch1 = cleaned[i];
    const ch2 = cleaned[i + 1];
    const ch3 = cleaned[i + 2];
    const ch4 = cleaned[i + 3];

    const v1 = BASE64_ALPHABET.indexOf(ch1);
    const v2 = BASE64_ALPHABET.indexOf(ch2);
    const v3 = ch3 === '=' ? 0 : BASE64_ALPHABET.indexOf(ch3);
    const v4 = ch4 === '=' ? 0 : BASE64_ALPHABET.indexOf(ch4);

    if (v1 < 0 || v2 < 0 || v3 < 0 || v4 < 0) {
      throw new Error('加密資料 Base64 字元無效。');
    }

    const triple = (v1 << 18) | (v2 << 12) | (v3 << 6) | v4;
    if (outIdx < outLength) out[outIdx++] = (triple >> 16) & 0xff;
    if (outIdx < outLength) out[outIdx++] = (triple >> 8) & 0xff;
    if (outIdx < outLength) out[outIdx++] = triple & 0xff;
  }

  return out;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function deriveAesKey(
  passphrase: string,
  salt: Uint8Array,
  usages: KeyUsage[],
): Promise<CryptoKey> {
  const subtle = getSubtleCrypto();
  const encoder = new TextEncoder();
  const keyMaterial = await subtle.importKey(
    'raw',
    toArrayBuffer(encoder.encode(passphrase)),
    'PBKDF2',
    false,
    ['deriveKey'],
  );

  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: KEY_BIT_LENGTH },
    false,
    usages,
  );
}

/**
 * Encrypt arbitrary JSON-serializable data with PBKDF2-SHA256 (100,000 iterations) + AES-256-GCM.
 * Generates a fresh random 16-byte salt and 12-byte IV on every call.
 */
export async function encryptJson(
  data: unknown,
  passphrase: string,
): Promise<EncryptedPayload> {
  if (!passphrase || !passphrase.trim()) {
    throw new Error('請輸入端對端加密密碼（Passphrase）。');
  }
  const subtle = getSubtleCrypto();
  const salt = getRandomBytes(SALT_BYTE_LENGTH);
  const iv = getRandomBytes(IV_BYTE_LENGTH);
  const key = await deriveAesKey(passphrase, salt, ['encrypt']);

  const plaintext = JSON.stringify(data);
  const plaintextBytes = new TextEncoder().encode(plaintext);

  const cipherBuffer = await subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
    },
    key,
    toArrayBuffer(plaintextBytes),
  );

  const payload: EncryptedPayload = {
    ciphertext: bytesToBase64(new Uint8Array(cipherBuffer)),
    iv: bytesToBase64(iv),
    salt: bytesToBase64(salt),
  };

  console.log(
    `[e2eCrypto/encryptJson] Encrypted - plainBytes=${plaintextBytes.byteLength}, cipherLen=${payload.ciphertext.length}`,
  );
  return payload;
}

/**
 * Decrypt an AES-256-GCM encrypted payload produced by `encryptJson`.
 * Throws a descriptive error on wrong passphrase, tampered ciphertext, or missing Web Crypto.
 */
export async function decryptJson<T>(
  payload: EncryptedPayload,
  passphrase: string,
): Promise<T> {
  if (!passphrase || !passphrase.trim()) {
    throw new Error('請輸入端對端加密密碼（Passphrase）以解密資料。');
  }
  if (!payload || !payload.ciphertext || !payload.iv || !payload.salt) {
    throw new Error('加密封包欄位不完整，無法解密。');
  }

  const subtle = getSubtleCrypto();
  const salt = base64ToBytes(payload.salt);
  const iv = base64ToBytes(payload.iv);
  const cipherBytes = base64ToBytes(payload.ciphertext);

  if (salt.length !== SALT_BYTE_LENGTH || iv.length !== IV_BYTE_LENGTH || cipherBytes.length === 0) {
    throw new Error('加密封包參數異常（Salt/IV/密文長度無效）。');
  }

  const key = await deriveAesKey(passphrase, salt, ['decrypt']);

  let plainBuffer: ArrayBuffer;
  try {
    plainBuffer = await subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(iv),
      },
      key,
      toArrayBuffer(cipherBytes),
    );
  } catch {
    console.warn('[e2eCrypto/decryptJson] Failed - Wrong passphrase or tampered ciphertext');
    throw new Error('解密失敗：端對端密碼錯誤，或雲端密文已遭竄改。');
  }

  try {
    const decoded = new TextDecoder().decode(new Uint8Array(plainBuffer));
    const parsed = JSON.parse(decoded) as T;
    console.log(`[e2eCrypto/decryptJson] Decrypted - cipherLen=${payload.ciphertext.length}`);
    return parsed;
  } catch {
    throw new Error('解密後 JSON 解析失敗，資料可能已損毀。');
  }
}
