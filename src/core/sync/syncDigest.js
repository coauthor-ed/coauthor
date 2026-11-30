/**
 * Changes-only exchange (Q-104 step 3). Pure; tests in
 * test/unit/syncDigest.test.mjs.
 *
 * No "last synced" watermark and no clock (but the optional `now` of the
 * P-143 clock guard): each side sends a DIGEST of the
 * rows it holds for a child (one short hash per row key), and the other
 * side answers with only the rows that are missing there or differ. The
 * merge rules (mergeRules.js) are joins, so once both sides merge what they
 * received, their rows are equal again and the next digest sends nothing.
 *
 * Profile ids differ between devices, so a digest is written in a
 * device-neutral form: profileId blanked, the practice XP key
 * practice:<profileId>:<planId> written as practice::<planId>, and the
 * local xpEvents id dropped (portable()). Each device fills in its own
 * profileId when it imports (remapSnapshot).
 *
 * P-143: a digest also carries answerBounds { before, q: { questionKey:
 * before } } (the child's watermark and summary bounds; left out when
 * empty). rowsToSend never sends a questionAttempts row covered by its own
 * folds or by the other side's (mergeRules.coveredBy). An older app ignores
 * the field and sends its old raw rows anyway: the merge drops them.
 */
import { KEY_OF, SYNC_STORES, portable, travelling, boundsOf, joinBounds, coveredBy } from './mergeRules.js';
import { okBound } from './metaRows.js';
import { canonical } from '../practice/derive.js';

/** cyrb53: a fast 53-bit string hash (not cryptographic; change detection only). */
export function hash53(str) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** The device-neutral form of a row (see the file comment). */
export function neutralRow(store, row) {
  const r = { ...portable(store, row), profileId: '' };
  if (store === 'xpEvents' && typeof r.sourceKey === 'string' && row.profileId
    && r.sourceKey.startsWith(`practice:${row.profileId}:`)) {
    r.sourceKey = `practice::${r.sourceKey.slice(`practice:${row.profileId}:`.length)}`;
  }
  return r;
}

export const neutralKey = (store, row) => KEY_OF[store](neutralRow(store, row));
export const rowHash = (store, row) => hash53(canonical(neutralRow(store, row)));

/** Digest of one child's rows: { store: { neutralKey: hash } }. */
export function digestOf(rowsByStore, now = Date.now()) {
  const out = {};
  for (const s of SYNC_STORES) {
    const d = {};
    for (const r of rowsByStore[s] || []) {
      if (!travelling(s, r)) continue;
      d[neutralKey(s, r)] = rowHash(s, r);
    }
    out[s] = d;
  }
  const b = boundsOf(rowsByStore, now);
  if (b.before || b.q.size) out.answerBounds = { before: b.before, q: Object.fromEntries([...b.q.entries()].sort()) };
  return out;
}

/**
 * A digest's answerBounds (untrusted) as childBounds, or null. A day later
 * than metaRows.latestBound(now) is dropped (clock guard, D14a): a peer
 * clock set ahead must not stop us sending this week's answers.
 */
function theirBounds(d, now = Date.now()) {
  const t = d?.answerBounds;
  if (!t || typeof t !== 'object') return null;
  const q = new Map();
  if (t.q && typeof t.q === 'object') {
    for (const [k, v] of Object.entries(t.q)) if (okBound(v, now)) q.set(k, v);
  }
  return { q, before: okBound(t.before, now) ? t.before : null };
}

/**
 * The rows of one child the other side lacks or holds differently, given
 * its digest of the same child. theirDigest null/undefined: everything.
 * Returns { rows: { store: [...] }, count }.
 */
export function rowsToSend(rowsByStore, theirDigest, { now = Date.now() } = {}) {
  const rows = {};
  let count = 0;
  const bounds = joinBounds(boundsOf(rowsByStore, now), theirBounds(theirDigest, now));
  for (const s of SYNC_STORES) {
    const theirs = theirDigest?.[s] || {};
    const out = [];
    for (const r of rowsByStore[s] || []) {
      if (!travelling(s, r)) continue;
      if (s === 'questionAttempts' && coveredBy(bounds, r)) continue;
      const k = neutralKey(s, r);
      if (theirs[k] !== rowHash(s, r)) out.push(portable(s, r));
    }
    rows[s] = out;
    count += out.length;
  }
  return { rows, count };
}

/** Group a snapshot's rows by profileId: { profileId: { store: rows } }. */
export function byProfile(snap) {
  const out = {};
  for (const s of SYNC_STORES) {
    for (const r of snap[s] || []) {
      if (!r || !r.profileId) continue;
      ((out[r.profileId] ||= {})[s] ||= []).push(r);
    }
  }
  return out;
}
