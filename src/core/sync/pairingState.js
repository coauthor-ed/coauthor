/**
 * The pairing record and its pure transitions (Q-104 step 3). Stored whole
 * in meta under PAIRING_KEY (key/value: no schema change, no migration).
 * Tests: test/unit/syncPairing.test.mjs.
 *
 *   {
 *     v: 1,
 *     groupId,            random id of this household's pairing
 *     secret,             32-byte hex; the room name and password come from it
 *     epoch,              bumps on every rotation (forget a device)
 *     members: { deviceId: { name, since, lastSeen } },   this device included
 *     sticky: { tier, relay } | null,   last meeting point that worked
 *     decisions: { remotePersonId: 'skip' },   children the parent chose not to sync
 *     autoStart,          join the room when the app opens (default true)
 *     createdAt
 *   }
 *
 * Forgetting a device rotates the secret. Only the devices connected at
 * that moment receive the new one (over the encrypted data channel, never
 * through a relay). A member that was off must be paired again: device ids
 * are not proof of anything, so the new secret is never handed to whoever
 * turns up in the old room.
 */
export const PAIRING_KEY = 'sync_pairing';
export const PAIRING_VERSION = 1;

export function newPairing({ groupId, secret, deviceId, deviceName, now }) {
  return {
    v: PAIRING_VERSION, groupId, secret, epoch: 0,
    members: { [deviceId]: { name: deviceName, since: now, lastSeen: now } },
    sticky: null, decisions: {}, autoStart: true, createdAt: now,
  };
}

/** Union of member lists; lastSeen and name from the most recent sighting. */
export function mergeMembers(mine = {}, theirs = {}) {
  const out = { ...mine };
  for (const [id, m] of Object.entries(theirs || {})) {
    if (!m || typeof id !== 'string' || id.length > 128) continue;
    const cur = out[id];
    const seen = Number(m.lastSeen) || 0;
    if (!cur) out[id] = { name: String(m.name || 'Device').slice(0, 60), since: Number(m.since) || seen, lastSeen: seen };
    else if (seen > (cur.lastSeen || 0)) out[id] = { ...cur, name: String(m.name || cur.name).slice(0, 60), lastSeen: seen };
  }
  return out;
}

export function touchMember(p, deviceId, name, now) {
  const cur = p.members[deviceId];
  return { ...p, members: { ...p.members, [deviceId]: { name: name || cur?.name || 'Device', since: cur?.since || now, lastSeen: now } } };
}

/** The welcome a showing device sends to a device that typed its code. */
export function welcomeFor(p) {
  return { groupId: p.groupId, secret: p.secret, epoch: p.epoch, members: p.members };
}

/** A joining device's pairing from a welcome; null if the welcome is malformed. */
export function pairingFromWelcome(w, { deviceId, deviceName, now }) {
  if (!w || typeof w.secret !== 'string' || !/^[0-9a-f]{64}$/.test(w.secret) || typeof w.groupId !== 'string') return null;
  const p = newPairing({ groupId: w.groupId, secret: w.secret, deviceId, deviceName, now });
  p.epoch = Number.isInteger(w.epoch) && w.epoch >= 0 ? w.epoch : 0;
  p.members = mergeMembers(p.members, w.members);
  return p;
}

/**
 * Forget `deviceId`: new secret, epoch + 1, member removed.
 * Returns { pairing, notice } where notice is what to send to the members
 * still connected.
 */
export function rotate(p, forgetId, newSecret, now) {
  const members = { ...p.members };
  delete members[forgetId];
  const pairing = { ...p, secret: newSecret, epoch: p.epoch + 1, members, sticky: null, rotatedAt: now };
  return { pairing, notice: { type: 'rotate', groupId: p.groupId, epoch: pairing.epoch, secret: newSecret, members, forgot: forgetId } };
}

/**
 * A rotation notice from a connected member `fromDevice`.
 * Returns { action: 'ignore' | 'adopt' | 'forgotten', pairing? }.
 * Concurrent rotations: the higher epoch wins, then the larger secret, so
 * every device settles on the same one.
 */
export function onRotateNotice(p, notice, fromDevice, myDeviceId) {
  if (!p || !notice || notice.type !== 'rotate' || notice.groupId !== p.groupId) return { action: 'ignore' };
  if (!p.members[fromDevice]) return { action: 'ignore' };
  if (typeof notice.secret !== 'string' || !/^[0-9a-f]{64}$/.test(notice.secret)) return { action: 'ignore' };
  const newer = notice.epoch > p.epoch || (notice.epoch === p.epoch && notice.secret > p.secret);
  if (!newer) return { action: 'ignore' };
  if (notice.forgot === myDeviceId || !notice.members?.[myDeviceId]) return { action: 'forgotten' };
  return {
    action: 'adopt',
    pairing: { ...p, secret: notice.secret, epoch: notice.epoch, members: { ...notice.members }, sticky: null },
  };
}
