import { ProgressStore } from './ProgressStore.js';
import { sha256 } from '../../vendor/noble/hashes/sha2.js';
import { hmac } from '../../vendor/noble/hashes/hmac.js';

/**
 * "Keep the parent area only on the parent's phone" (parent-device design
 * sec 6.4, Phase 3). On a child's (learner) device the parent area can be
 * set to open only with the parent's say-so instead of the press-and-hold
 * gate. It keeps the parent area out of the way: it is not protection (a
 * cleared browser, or 30 days without the parent's device, brings the gate
 * back). Adults and consoles: not applicable.
 *
 *   meta parent_area_here     missing = 'gate' (default) | { mode: 'elsewhere',
 *                             consoleId, consoleName, codeHash, salt, setAt }.
 *                             The recovery code is stored only as a hash.
 *   meta parent_lock_offered  { consoleId: epoch ms }: the one-time offer
 *                             "Keep the parent area only on X?" was shown.
 *   meta console_lock_codes   (on the console) { deviceId: { code, deviceName,
 *                             at } }: the code each child device sent, shown
 *                             under that device's entry.
 * All three are device-local: never synced, never restored from a backup.
 *
 * "Open here" on a locked device: approval from a console connected right
 * now (ctl open-ask / open-reply, PeerSync) or the recovery code. Either
 * opens the area for this app session only. When no console member of the
 * sync group was seen for 30 days (or sync was left), the lock falls back
 * to the hold gate by itself and says why.
 *
 * The pure helpers below have unit tests: test/unit/parentLock.test.mjs.
 */
export const LOCK_KEY = 'parent_area_here';
export const OFFERED_KEY = 'parent_lock_offered';
export const CODES_KEY = 'console_lock_codes';
export const FALLBACK_MS = 30 * 86400e3;
// No 0/O, 1/I/L (as the pairing code): read aloud and typed by a parent.
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LEN = 8;

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** Consoles connected right now; waits a little for one (sync just started). */
export async function waitForConsole(peer, ms = 12000) {
  if (!peer) return [];
  if (peer.pairing && !peer.group) await peer.startGroup().catch(() => {});
  const end = Date.now() + ms;
  for (;;) {
    const list = peer.consolesOnline();
    if (list.length || Date.now() >= end) return list;
    await new Promise((r) => setTimeout(r, 300));
  }
}

/**
 * A random integer in [0, n). crypto.getRandomValues works on plain http
 * too; Math.random only where it is missing (no crypto.subtle is needed).
 */
export function randomInt(n) {
  const c = globalThis.crypto;
  if (c && typeof c.getRandomValues === 'function') {
    const a = new Uint32Array(1);
    c.getRandomValues(a);
    return a[0] % n;
  }
  return Math.floor(Math.random() * n);
}

export function newRecoveryCode(rand = randomInt) {
  let s = '';
  for (let i = 0; i < CODE_LEN; i++) s += CODE_ALPHABET[rand(CODE_ALPHABET.length)];
  return s;
}

export function newSalt(rand = randomInt) {
  let s = '';
  for (let i = 0; i < 16; i++) s += CODE_ALPHABET[rand(CODE_ALPHABET.length)];
  return s;
}

/** What a parent typed, as the stored code: capitals, no spaces or dashes. */
export function normalizeRecovery(input) {
  return String(input || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 32);
}

export function formatRecovery(code) {
  const c = normalizeRecovery(code);
  return c.length === CODE_LEN ? `${c.slice(0, 4)}-${c.slice(4)}` : c;
}

/** SHA-256 hex of salt and code. Pure JS (noble), so it works on plain http where crypto.subtle is missing. */
export function hashRecovery(code, salt) {
  const bytes = sha256(new TextEncoder().encode(`${salt}:${normalizeRecovery(code)}`));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function checkRecovery(input, lock) {
  if (!isObj(lock) || typeof lock.codeHash !== 'string' || typeof lock.salt !== 'string') return false;
  const c = normalizeRecovery(input);
  return c.length === CODE_LEN && hashRecovery(c, lock.salt) === lock.codeHash;
}

/** The stored lock for `code` (the code itself is not kept). */
export function makeLock({ consoleId, consoleName, code, salt, now }) {
  return { mode: 'elsewhere', consoleId, consoleName: String(consoleName || 'the parent\'s device').slice(0, 60), codeHash: hashRecovery(code, salt), salt, setAt: now };
}

/** The consoles of this sync group, newest seen first: [{ deviceId, name, lastSeen }]. */
export function consoleMembers(pairing) {
  if (!isObj(pairing) || !isObj(pairing.members)) return [];
  const roles = isObj(pairing.roles) ? pairing.roles : {};
  return Object.entries(pairing.members)
    .filter(([id]) => roles[id] === 'console')
    .map(([deviceId, m]) => ({ deviceId, name: m?.name || 'Parent\'s device', lastSeen: num(m?.lastSeen) }))
    .sort((a, b) => b.lastSeen - a.lastSeen);
}

/**
 * How the parent area opens on this device:
 *   { mode: 'none' }        console or adult learner: the lock does not apply
 *   { mode: 'gate' }        the hold gate (default)
 *   { mode: 'elsewhere', consoleName, consoleId }
 *   { mode: 'fallback', consoleName, reason }  locked, but no console seen
 *                           for 30 days (or sync was left): the gate is back
 */
export function lockView({ lock, pairing, now, adult = false, console: asConsole = false }) {
  if (asConsole || adult) return { mode: 'none' };
  if (!isObj(lock) || lock.mode !== 'elsewhere') return { mode: 'gate' };
  const name = lock.consoleName || 'the parent\'s device';
  const consoles = consoleMembers(pairing);
  // The device the lock was made with counts even if its role label is gone.
  const own = isObj(pairing?.members?.[lock.consoleId]) ? num(pairing.members[lock.consoleId].lastSeen) : 0;
  const last = Math.max(own, ...consoles.map((c) => c.lastSeen), 0);
  if (!pairing) return { mode: 'fallback', consoleName: name, reason: 'unpaired' };
  if (!last || now - last > FALLBACK_MS) return { mode: 'fallback', consoleName: name, reason: 'away', lastSeen: last || null };
  return { mode: 'elsewhere', consoleName: name, consoleId: lock.consoleId };
}

/** The console to offer "Keep the parent area only on X?" for, once each; or null. */
export function offerFor({ lock, pairing, offered, adult = false, console: asConsole = false }) {
  if (asConsole || adult || (isObj(lock) && lock.mode === 'elsewhere')) return null;
  const seen = isObj(offered) ? offered : {};
  return consoleMembers(pairing).find((c) => !seen[c.deviceId]) || null;
}

/** The console's stored codes after a child device sent one (or turned its lock off: code null). */
export function noteCode(prev, deviceId, deviceName, code, now) {
  const out = isObj(prev) ? { ...prev } : {};
  if (typeof deviceId !== 'string' || !deviceId) return out;
  const c = normalizeRecovery(code);
  if (code == null || c.length !== CODE_LEN) delete out[deviceId];
  else out[deviceId] = { code: c, deviceName: String(deviceName || 'Device').slice(0, 60), at: now };
  return out;
}

/* ------------------------------------------- approval by link */
// The child's lock screen makes a link (#/approve?d=&r=&c=) and sends it to
// the parent out of band (WhatsApp, SMS). The link carries no secret: d is
// the child's device id, r the request (the ctl nonce), c a random challenge.
// Tapping it on the parent's console shows the usual "Allow?" prompt; if the
// two devices do not connect, the console can show a reply code made from
// the group secret, which the child checks with the same secret. Only a
// console of the household group gives either answer, and only on a tap.
export const LINK_TTL_MS = 10 * 60e3;
export const REPLY_LEN = 6;
export const ANSWERED_EVENT = 'parentlock:answered';
const LINK_ID = /^[A-Za-z0-9_-]{4,64}$/;
const CHALLENGE = /^[A-Z0-9]{12,32}$/;

export function newToken(len, rand = randomInt) {
  let s = '';
  for (let i = 0; i < len; i++) s += CODE_ALPHABET[rand(CODE_ALPHABET.length)];
  return s;
}

/** A new request on the child: its nonce, challenge and 10-minute life. */
export function newLinkRequest(deviceId, now, rand = randomInt) {
  return { deviceId, nonce: `r${newToken(12, rand)}`, challenge: newToken(16, rand), at: now, expiresAt: now + LINK_TTL_MS, used: false };
}

/** The link, from the app's own address (`base`: the engine URL, any hash or query dropped). */
export function approveLink(base, { deviceId, nonce, challenge }) {
  const b = String(base || '').split('#')[0].split('?')[0];
  return `${b}#/approve?d=${encodeURIComponent(deviceId)}&r=${encodeURIComponent(nonce)}&c=${encodeURIComponent(challenge)}`;
}

/** A link's values ({ d, r, c } from the route), checked; null when anything is off. */
export function parseApprove(params) {
  const d = String(params?.d || '');
  const r = String(params?.r || '');
  const c = String(params?.c || '');
  return LINK_ID.test(d) && LINK_ID.test(r) && CHALLENGE.test(c) ? { deviceId: d, nonce: r, challenge: c } : null;
}

export function approveMessage(childName, link) {
  const who = String(childName || '').trim().slice(0, 40) || 'Your child';
  return `${who} asks to open the parent area in CoAuthor. Tap to allow or say no: ${link}`;
}

export function whatsappLink(text) {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/** The reply code: HMAC-SHA256(group secret, challenge + deviceId + 'approve'), as 6 letters and digits. */
export function replyCode(secret, challenge, deviceId) {
  const mac = hmac(sha256, new TextEncoder().encode(String(secret)), new TextEncoder().encode(`${challenge}${deviceId}approve`));
  let s = '';
  for (let i = 0; i < REPLY_LEN; i++) s += CODE_ALPHABET[mac[i] % CODE_ALPHABET.length];
  return s;
}

/** The child checks a reply code against its open request (not used, not expired). */
export function checkReply(input, request, secret, now) {
  if (!isObj(request) || request.used || !(request.expiresAt > now) || typeof secret !== 'string' || !secret) return false;
  const c = normalizeRecovery(input);
  return c.length === REPLY_LEN && c === replyCode(secret, request.challenge, request.deviceId);
}

/**
 * Who opened the link: 'console' (a parent's device in the same household
 * group as the child's device: it may answer), 'self' (the child's own
 * device), 'member' (another learner device of the group) or 'outsider'.
 * Only 'console' answers; the others are told to open it on the parent's device.
 */
export function approveRole({ isConsole, pairing, selfId, deviceId }) {
  if (!isObj(pairing) || !isObj(pairing.members) || typeof pairing.secret !== 'string') return 'outsider';
  if (deviceId === selfId) return 'self';
  if (!pairing.members[deviceId]) return 'outsider';
  return isConsole ? 'console' : 'member';
}

/* ------------------------------------------- asks on the console */
// How long a console shows "X asks to open the parent area": the child waits
// as long (PeerSync.askOpen) and withdraws the ask after that.
export const ASK_TTL_MS = 90000;
export const ASK_EVENT = 'parentlock:asks';

/** The console's list after an ask from one device: one per device, newest replaces, oldest first, at most 8. */
export function addAsk(asks, ask, now) {
  const list = (Array.isArray(asks) ? asks : []).filter((a) => a.deviceId !== ask.deviceId);
  // A link's ask waits longer (the child said how long, at most 10 minutes).
  const ttl = Math.min(LINK_TTL_MS, Math.max(ASK_TTL_MS, Number(ask.ttl) || 0));
  list.push({ deviceId: ask.deviceId, name: String(ask.name || 'A device').slice(0, 60), nonce: ask.nonce, at: now, expiresAt: now + ttl });
  return list.slice(-8);
}

/** Asks still standing: not expired, and from a device still connected (onlineIds a Set, or null to skip that test). */
export function pruneAsks(asks, now, onlineIds = null) {
  return (Array.isArray(asks) ? asks : []).filter((a) => a.expiresAt > now && (!onlineIds || onlineIds.has(a.deviceId)));
}

/** The tab title while asks wait in a hidden tab. */
export function askTitle(base, n) {
  const clean = String(base || '').replace(/^\(\d+\) Allow\? - /, '');
  return n > 0 ? `(${n}) Allow? - ${clean}` : clean;
}

// The parent area was opened on a locked device (approval or the code): for
// this app session only, so a reload locks it again.
let _sessionOpen = false;

export const ParentLock = {
  async get() {
    const row = await ProgressStore.get('meta', LOCK_KEY).catch(() => null);
    return isObj(row?.value) && row.value.mode === 'elsewhere' ? row.value : null;
  },
  async set(lock) {
    if (lock) await ProgressStore.put('meta', { key: LOCK_KEY, value: lock });
    else await ProgressStore.delete('meta', LOCK_KEY).catch(() => {});
    if (!lock) _sessionOpen = false;
  },
  async offered() {
    const row = await ProgressStore.get('meta', OFFERED_KEY).catch(() => null);
    return isObj(row?.value) ? row.value : {};
  },
  async markOffered(consoleId, now = Date.now()) {
    const prev = await this.offered();
    await ProgressStore.put('meta', { key: OFFERED_KEY, value: { ...prev, [consoleId]: now } });
  },
  async codes() {
    const row = await ProgressStore.get('meta', CODES_KEY).catch(() => null);
    return isObj(row?.value) ? row.value : {};
  },
  async putCodes(v) { await ProgressStore.put('meta', { key: CODES_KEY, value: v }); },
  /**
   * Turn the lock on, kept on a console connected right now (`peer` is the
   * running PeerSync). The code goes to the console first; the lock is
   * stored only once the console confirmed it holds the code.
   * Returns { ok, consoleName } or { ok: false, reason: 'offline' | 'no-reply' }.
   */
  async turnOn(peer, consoleId = null, now = Date.now(), waitMs = 12000) {
    const online = await waitForConsole(peer, waitMs);
    const c = online.find((x) => x.deviceId === consoleId) || online[0];
    if (!c) return { ok: false, reason: 'offline' };
    const code = newRecoveryCode();
    const salt = newSalt();
    if (!(await peer.sendLockCode(c.deviceId, code))) return { ok: false, reason: 'no-reply', consoleName: c.name };
    await this.set(makeLock({ consoleId: c.deviceId, consoleName: c.name, code, salt, now }));
    await this.markOffered(c.deviceId, now);
    return { ok: true, consoleName: c.name };
  },
  /** Back to the hold gate. The console forgets the code if it is connected. */
  async turnOff(peer = null) {
    await this.set(null);
    if (peer) await peer.sendLockOff().catch(() => {});
  },
  get sessionOpen() { return _sessionOpen; },
  openForSession() { _sessionOpen = true; },
  closeSession() { _sessionOpen = false; },
};
