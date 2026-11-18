/**
 * Q-104 step 3. A tiny crypto.subtle stand-in for pages served over
 * plain http from a LAN address, where browsers leave crypto.subtle
 * undefined (not a secure context). It covers exactly what Trystero 0.26
 * calls: digest SHA-1 / SHA-256, importKey raw AES-GCM (and HMAC SHA-256 for
 * noble-secp256k1), encrypt / decrypt AES-GCM, sign HMAC. Backed by the
 * audited noble libraries (pure JS). crypto.getRandomValues works on plain
 * http already, so randomness stays the browser's own.
 * Installs nothing when the real crypto.subtle exists. Loaded by PeerSync.js
 * only when the page is not a secure context (NOTES default 5). Hasher.js
 * (PBKDF2, unused today) is not covered: it fails there with or without this.
 */
import { sha1 } from '../../../vendor/noble/hashes/legacy.js';
import { sha256 } from '../../../vendor/noble/hashes/sha2.js';
import { hmac } from '../../../vendor/noble/hashes/hmac.js';
import { gcm } from '../../../vendor/noble/ciphers/aes.js';

const nameOf = (a) => String(typeof a === 'string' ? a : a?.name || '').toUpperCase();
const bytes = (d) => (d instanceof Uint8Array ? d
  : ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength)
    : new Uint8Array(d));
const buf = (u) => u.slice().buffer;

export const shimSubtle = {
  async digest(alg, data) {
    const n = nameOf(alg);
    if (n === 'SHA-1') return buf(sha1(bytes(data)));
    if (n === 'SHA-256') return buf(sha256(bytes(data)));
    throw new Error(`subtle shim: digest ${n} not supported`);
  },
  async importKey(format, raw, alg, extractable, usages) {
    const n = nameOf(alg);
    if (format !== 'raw' || (n !== 'AES-GCM' && n !== 'HMAC')) throw new Error(`subtle shim: importKey ${format} ${n} not supported`);
    const k = bytes(raw).slice();
    return { type: 'secret', extractable: !!extractable, usages, algorithm: { name: n, length: k.length * 8 }, _k: k };
  },
  async encrypt(alg, key, data) {
    if (nameOf(alg) !== 'AES-GCM') throw new Error('subtle shim: encrypt AES-GCM only');
    return buf(gcm(key._k, bytes(alg.iv), alg.additionalData ? bytes(alg.additionalData) : undefined).encrypt(bytes(data)));
  },
  async decrypt(alg, key, data) {
    if (nameOf(alg) !== 'AES-GCM') throw new Error('subtle shim: decrypt AES-GCM only');
    try {
      return buf(gcm(key._k, bytes(alg.iv), alg.additionalData ? bytes(alg.additionalData) : undefined).decrypt(bytes(data)));
    } catch (e) {
      const err = new Error('The operation failed for an operation-specific reason');
      err.name = 'OperationError';
      throw err;
    }
  },
  async sign(alg, key, data) {
    if (nameOf(alg) !== 'HMAC') throw new Error('subtle shim: sign HMAC only');
    return buf(hmac(sha256, key._k, bytes(data)));
  },
};

/** Returns 'native', 'shim' or 'failed'. */
export function installSubtleShim() {
  if (globalThis.crypto && globalThis.crypto.subtle) return 'native';
  try {
    Object.defineProperty(globalThis.crypto, 'subtle', { value: shimSubtle, configurable: true, enumerable: true });
    return globalThis.crypto.subtle === shimSubtle ? 'shim' : 'failed';
  } catch {
    return 'failed';
  }
}
