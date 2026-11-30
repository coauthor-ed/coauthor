import { ProgressStore } from './ProgressStore.js';

/**
 * What this device is for (parent-device design, Phase 1:
 * docs/sprints/wip/parent-device-role-2026-11-19.md sec 6.1-6.2).
 *
 *   meta device_role        'learner' (default, also when missing) | 'console'.
 *                           A console is a parent's device: it follows the
 *                           children it holds and owns no learner. Device-local,
 *                           never synced, never restored from a backup.
 *   meta console_keep_gate  true: keep the press-and-hold gate on a console
 *                           (default off: a console opens the parent area
 *                           straight away). Device-local.
 *   meta sync_child_seen    { personId: { deviceId, deviceName, via, at } }: when
 *                           rows for that child last came from another
 *                           device, and from which one (freshness line).
 *                           Written inside SyncFileService.apply's merge
 *                           transaction. Device-local.
 *
 * Only AuthService (and through it AppShell's route resolution) asks for
 * the role; nothing else branches on it. The sync data plane never reads it:
 * a console is an ordinary peer that holds more children. The hello carries
 * role: 'console' for labels only.
 *
 * The pure helpers below have unit tests: test/unit/parentDevice.test.mjs.
 */
export const ROLE_KEY = 'device_role';
export const KEEP_GATE_KEY = 'console_keep_gate';
export const SEEN_KEY = 'sync_child_seen';
export const ROLES = ['learner', 'console'];

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const iso = (v) => { const t = typeof v === 'string' ? Date.parse(v) : NaN; return Number.isFinite(t) ? t : 0; };

/** 'console' only for exactly that value; anything else is a learner device. */
export function normalizeRole(v) {
  return v === 'console' ? 'console' : 'learner';
}

/**
 * Who getCurrentUser() returns (AuthService), as a pure decision:
 *   { profile }  an existing row (the active one, else the first)
 *   { create }   mint the unnamed placeholder (learner devices only)
 *   { none }     a console with no children yet: nobody, never a placeholder
 */
export function resolveUser({ role, activeId, profiles = [] }) {
  const list = profiles.filter((p) => p && (p.profileId || p.id));
  const active = activeId ? list.find((p) => (p.profileId || p.id) === activeId) : null;
  if (active) return { profile: active };
  if (list.length) return { profile: list[0] };
  return normalizeRole(role) === 'console' ? { none: true } : { create: true };
}

/** The newest time in one child's synced rows (epoch ms), or 0. */
export function lastActivity(rows = {}) {
  let t = 0;
  for (const r of rows.lessonProgress || []) t = Math.max(t, num(r.lastUpdated), num(r.lastAccessedAt), num(r.completedAt));
  for (const r of rows.testAttempts || []) t = Math.max(t, num(r.lastUpdated), num(r.lastAccessedAt), num(r.completedAt));
  for (const r of rows.questionAttempts || []) t = Math.max(t, iso(r.at), num(r.answeredAt));
  for (const r of rows.answerSummaries || []) t = Math.max(t, num(r.lastAt)); // compacted answers (P-143)
  for (const r of rows.calibrationEvents || []) t = Math.max(t, iso(r.at));
  for (const r of rows.xpEvents || []) t = Math.max(t, num(r.timestamp));
  return t;
}

/**
 * The next sync_child_seen value: each personId in `personIds` was just
 * brought up to date from `from` ({ deviceId, deviceName }) at `now`.
 * from.via 'file': a merged sync file (the name may be unknown).
 */
export function noteSeen(prev, personIds, from, now) {
  const out = prev && typeof prev === 'object' && !Array.isArray(prev) ? { ...prev } : {};
  if (!from) return out;
  for (const id of personIds || []) {
    if (typeof id !== 'string' || !id) continue;
    out[id] = { deviceId: from.deviceId || null, deviceName: from.deviceName ? String(from.deviceName).slice(0, 60) : null, via: from.via === 'file' ? 'file' : 'peer', at: now };
  }
  return out;
}

/**
 * Can a learner device become a console? (sec 6.2: only when it holds no
 * learner of its own whose progress is not on a paired device.) The app
 * cannot see what the other devices hold, so the test is conservative: a
 * child with progress rows counts as safe only when the device is paired,
 * that child's rows have come from another device (seen), and nothing was
 * done here after that exchange (both sides pull at every exchange).
 * Children with no rows and never seen from elsewhere are this device's own
 * empty learners: they are removed on the switch (`drop`).
 * input: [{ profile, rows, seen }]; returns { ok, blockers: [names], drop: [profileIds] }.
 */
export function consoleSwitchCheck({ paired, children = [] }) {
  const blockers = [];
  const drop = [];
  for (const c of children) {
    const name = c.profile?.name || 'Student';
    const last = lastActivity(c.rows);
    if (!last) {
      if (!c.seen) drop.push(c.profile.profileId);
      continue;
    }
    if (!paired || !c.seen || last > num(c.seen.at)) blockers.push(name);
  }
  return { ok: !blockers.length, blockers, drop };
}

let _role = null;
let _keepGate = null;

export const DeviceRole = {
  async get() {
    if (_role) return _role;
    const row = await ProgressStore.get('meta', ROLE_KEY).catch(() => null);
    _role = normalizeRole(row?.value);
    return _role;
  },

  async set(role) {
    const v = normalizeRole(role);
    if (v === 'console') await ProgressStore.put('meta', { key: ROLE_KEY, value: v });
    else await ProgressStore.delete('meta', ROLE_KEY).catch(() => {});
    _role = v;
  },

  /** Forget the cached value (a merge transaction wrote the key directly). */
  reset() { _role = null; _keepGate = null; },

  async keepGate() {
    if (_keepGate != null) return _keepGate;
    const row = await ProgressStore.get('meta', KEEP_GATE_KEY).catch(() => null);
    _keepGate = row?.value === true;
    return _keepGate;
  },

  async setKeepGate(on) {
    _keepGate = !!on;
    await ProgressStore.put('meta', { key: KEEP_GATE_KEY, value: _keepGate });
  },

  async seen() {
    const row = await ProgressStore.get('meta', SEEN_KEY).catch(() => null);
    const v = row?.value;
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  },
};
