/**
 * Pairing codes, secrets and the names derived from them (Q-104 step 3).
 *
 * Pure apart from randomness. No crypto.subtle and no randomUUID (both are
 * missing on the plain-http LAN origin): hashing is the vendored noble
 * SHA-256 (pure JS), randomness is crypto.getRandomValues, which browsers
 * DO provide on insecure origins, with a Math.random fallback.
 *
 *   pairing code   12 characters a parent can type (about 59 bits), shown
 *                  as ABCD-EFGH-JKMN. Lives only while one device shows it
 *                  (PAIR_WINDOW_MS); used once to hand over the secret.
 *   group secret   32 random bytes, hex. Shared by every device of one
 *                  household's pairing; replaced when a device is forgotten.
 *   room name      hash of the secret (or code) under one label.
 *   password       hash of the same under ANOTHER label. Trystero encrypts
 *                  the connection notes (offer/answer) with it, so relays
 *                  learn neither the secret nor the room password.
 * Tests: test/unit/syncKeys.test.mjs.
 */
import { sha256 } from '../../../vendor/noble/hashes/sha2.js';

export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no I, L, O, 0, 1
export const CODE_LENGTH = 12;

const enc = new TextEncoder();
const hex = (u8) => Array.from(u8, (b) => b.toString(16).padStart(2, '0')).join('');

export function sha256hex(text) {
  return hex(sha256(enc.encode(String(text))));
}

export function randomBytes(n) {
  const out = new Uint8Array(n);
  try {
    if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
      globalThis.crypto.getRandomValues(out);
      return out;
    }
  } catch { /* fall through */ }
  for (let i = 0; i < n; i++) out[i] = Math.floor(Math.random() * 256);
  return out;
}

/** A fresh pairing code (unformatted, CODE_LENGTH characters). */
export function newPairCode(rand = randomBytes) {
  const A = CODE_ALPHABET.length;
  const limit = 256 - (256 % A); // rejection sampling keeps every letter equally likely
  let code = '';
  while (code.length < CODE_LENGTH) {
    for (const b of rand(CODE_LENGTH * 2)) {
      if (b < limit && code.length < CODE_LENGTH) code += CODE_ALPHABET[b % A];
    }
  }
  return code;
}

/** ABCDEFGHJKMN -> ABCD-EFGH-JKMN */
export function formatCode(code) {
  return String(code).match(/.{1,4}/g)?.join('-') || '';
}

/**
 * What a parent typed or a camera read -> the bare code, or null.
 * Accepts the code with or without dashes and spaces, any case, or the
 * whole pairing link (...?pair=CODE).
 */
export function normalizeCode(input) {
  let s = String(input || '').trim();
  const m = s.match(/[?&]pair=([A-Za-z0-9-]+)/);
  if (m) s = m[1];
  s = s.toUpperCase().replace(/[\s-]/g, '');
  if (s.length !== CODE_LENGTH) return null;
  for (const ch of s) if (!CODE_ALPHABET.includes(ch)) return null;
  return s;
}

/**
 * The code characters in whatever a parent typed or pasted so far, for the
 * live input (D55): any case; spaces, dashes and other separators dropped;
 * a pasted pairing link reduced to its code. Characters the code never uses
 * (I, L, O, 0, 1 and anything else) are dropped too and counted, so the
 * input can say why they did not appear. At most CODE_LENGTH characters.
 * Returns { chars, dropped }.
 */
export function codeChars(input) {
  let s = String(input || '');
  const m = s.match(/[?&]pair=([A-Za-z0-9-]+)/);
  if (m) s = m[1];
  let chars = '';
  let dropped = 0;
  for (const ch of s.toUpperCase()) {
    if (/[\s\-_.,:;/|]/.test(ch)) continue; // separators: never counted as wrong
    if (CODE_ALPHABET.includes(ch)) { if (chars.length < CODE_LENGTH) chars += ch; } else dropped++;
  }
  return { chars, dropped };
}

/** The live input's text: groups of four joined by dashes (ABCD-EF, ABCD-EFGH-J). */
export function formatCodeInput(chars) {
  return String(chars || '').match(/.{1,4}/g)?.join('-') || '';
}

/** 32 random bytes as hex. */
export function newSecret(rand = randomBytes) {
  return hex(rand(32));
}

/** A short random id (group ids, message ids). */
export function newId(prefix = 'g') {
  return prefix + hex(randomBytes(8));
}

/* Different labels, so the room name never reveals the password. */
export const groupRoom = (secret) => 'r' + sha256hex(`sync/group-room/v1|${secret}`).slice(0, 40);
export const groupPassword = (secret) => sha256hex(`sync/group-pass/v1|${secret}`);
export const pairRoom = (code) => 'p' + sha256hex(`sync/pair-room/v1|${code}`).slice(0, 40);
export const pairPassword = (code) => sha256hex(`sync/pair-pass/v1|${code}`);

/**
 * The k relays of one tier for one room. Every device of a pairing derives
 * the SAME subset from the room name (else two devices could sit on
 * disjoint relays and never meet); different households spread over the
 * list. A remembered relay (sticky) only moves to the front, and only if it
 * is in the subset: it never replaces a member of it.
 */
export function pickRelays(urls, k, roomName, stickyRelay = null) {
  const ranked = [...new Set(urls)]
    .map((u) => [sha256hex(`${roomName}|${u}`), u])
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map((x) => x[1]);
  const chosen = ranked.slice(0, Math.max(1, Math.min(k, ranked.length)));
  const i = stickyRelay ? chosen.indexOf(stickyRelay) : -1;
  if (i > 0) { chosen.splice(i, 1); chosen.unshift(stickyRelay); }
  return chosen;
}
