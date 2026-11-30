/**
 * "Sync with another device" over WebRTC (Q-104 step 3; design:
 * docs/sprints/wip/serverless-sync-options-2026-11-11.md sec 15.5-15.6).
 *
 * Loaded only by SyncManager.peer() (a dynamic import), never at app start
 * unless this device is paired with "connect when CoAuthor opens" on. The
 * Trystero modules load per tier as the scheduler reaches them; the
 * crypto.subtle stand-in loads only on a non-secure origin (plain-http LAN).
 *
 * Who sees what:
 *   relays (Nostr, trackers, MQTT)  a scrambled room name and encrypted
 *                                   connection notes. Never children's data.
 *   the other devices               rows, over the WebRTC data channel (DTLS),
 *                                   only after the room password handshake.
 *
 * Pairing: one device shows a 12-character code (and a QR of a link that
 * carries it); the other types or scans it. Both meet in a room named after
 * the code, and the showing device hands over the household's group secret.
 * From then on every paired device meets in the room named after the secret.
 * 3+ devices share that one room.
 *
 * Exchange per device pair (changes only, see syncDigest.js):
 *   hello   device id, name, schema version, its children (with personIds),
 *           its course sources (D61: added here by themselves, see
 *           courseAutoAdd.js; pairing is the parent's approval), and
 *           role: 'console' on a parent's device (labels only: "(parent)";
 *           nothing in the exchange or the merge reads it)
 *   digest  for each of THEIR children I sync with: a hash per row I hold
 *   rows    for each child they asked about: only rows they lack or hold
 *           differently. Merged by SyncFileService.apply (the step-1 merge
 *           engine), through the deferral queue: never during a lesson, a
 *           test or a practice walk (mergeQueue.js).
 *   ctl     forget-a-device rotation notices; and the parent-area lock
 *           (parent-device design sec 6.4, parentLock.js): lock-code /
 *           lock-code-ok / lock-off between a child's device and a console,
 *           open-ask / open-reply for "Allow?" on the console. An older app
 *           ignores ctl types it does not know (pairingState.onRotateNotice).
 *
 * "Which child is which" is asked once, on whichever device answers first;
 * the answer travels in the next hello (personIds), so the other side
 * matches by itself.
 *
 * State for the panel goes out on the EventBus as 'sync:state'.
 */
import { ProgressStore } from '../ProgressStore.js';
import { DeviceIdentity } from '../DeviceIdentity.js';
import { AuthService } from '../AuthService.js';
import { EventBus } from '../EventBus.js';
import { ErrorReporter } from '../ErrorReporter.js';
import { SyncFileService } from './SyncFileService.js';
import { sanitizeSnapshot, SYNC_STORES, sanitizeCourses } from './mergeRules.js';
import { addCourses, pendingCourses, clearPending } from './courseAutoAdd.js';
import * as CFG from '../../config/syncRelays.js';
import {
  groupRoom, groupPassword, pairRoom, pairPassword, newPairCode, formatCode,
  normalizeCode, newSecret, newId, pickRelays,
} from './syncKeys.js';
import { createTierScheduler } from './tierScheduler.js';
import { digestOf, rowsToSend, byProfile } from './syncDigest.js';
import { createMergeQueue } from './mergeQueue.js';
import * as P from './pairingState.js';
import { ParentLock, noteCode, addAsk, pruneAsks, ASK_EVENT, ANSWERED_EVENT, LINK_TTL_MS, newLinkRequest, checkReply } from '../parentLock.js';

export const PROTOCOL = 1;
const LOCK_CTL = new Set(['lock-code', 'lock-code-ok', 'lock-off', 'open-ask', 'open-reply', 'open-cancel']);
const MAX_PROFILES = 50;
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const okStr = (v, n = 256) => typeof v === 'string' && v.length > 0 && v.length <= n;
const linkKey = (l) => `${l.tier}:${l.peerId}`;

let cryptoMode = null;
/** 'native' | 'shim' | 'failed'. Loads the stand-in only when needed. */
export async function ensureCrypto() {
  if (cryptoMode) return cryptoMode;
  if (globalThis.crypto && globalThis.crypto.subtle) { cryptoMode = 'native'; return cryptoMode; }
  const m = await import('./subtleShim.js');
  cryptoMode = m.installSubtleShim();
  return cryptoMode;
}

/** "Android phone, Chrome": a name a parent recognises, from the user agent. */
export function deviceNameFrom(ua = '') {
  let kind = 'Computer';
  if (/iPhone/.test(ua)) kind = 'iPhone';
  else if (/iPad/.test(ua) || (/Macintosh/.test(ua) && /Mobile/.test(ua))) kind = 'iPad';
  else if (/Android/.test(ua)) kind = /Mobile/.test(ua) ? 'Android phone' : 'Android tablet';
  else if (/CrOS/.test(ua)) kind = 'Chromebook';
  else if (/Windows/.test(ua)) kind = 'Windows computer';
  else if (/Mac OS X|Macintosh/.test(ua)) kind = 'Mac';
  else if (/Linux/.test(ua)) kind = 'Linux computer';
  let browser = '';
  if (/Firefox\//.test(ua)) browser = 'Firefox';
  else if (/Edg\//.test(ua)) browser = 'Edge';
  else if (/Chrome\//.test(ua)) browser = 'Chrome';
  else if (/Safari\//.test(ua)) browser = 'Safari';
  return browser ? `${kind}, ${browser}` : kind;
}

/* ------------------------------------------------------------------ */
/* One room joined on several tiers (meeting-point kinds) at once.     */
/* ------------------------------------------------------------------ */

class TieredRoom {
  constructor({ roomName, password, sticky, actions, giveUpMs, onPeerJoin, onPeerLeave, onMessage, onChange, onGiveUp }) {
    Object.assign(this, { roomName, password, sticky, actionNames: actions, onPeerJoin, onPeerLeave, onMessage, onChange });
    this.tiers = {}; // name -> { name, state, relays, error, room, actions }
    this.closed = false;
    this.scheduler = createTierScheduler({
      order: CFG.TIER_ORDER, sticky: sticky?.tier || null, staggerMs: CFG.STAGGER_MS, giveUpMs,
      onAddTier: (name) => { this._join(name); },
      onGiveUp: () => onGiveUp?.(),
    });
  }

  start() { this.scheduler.start(); this.onChange(); }

  async _join(name) {
    const relays = pickRelays(CFG.RELAYS[name] || [], CFG.AT_ONCE[name] || 2, this.roomName, this.sticky?.tier === name ? this.sticky.relay : null);
    const t = (this.tiers[name] = { name, state: 'loading', relays, error: null, room: null, actions: null });
    this.onChange();
    try {
      const mod = await CFG.TIER_MODULES[name]();
      if (this.closed) return;
      const config = {
        appId: CFG.APP_ID,
        password: this.password,
        relayConfig: { urls: relays },
        rtcConfig: { iceServers: [{ urls: CFG.STUN }] },
        maxReceiveBytes: CFG.MAX_RECEIVE_BYTES,
      };
      const room = mod.joinRoom(config, this.roomName, {
        onJoinError: (d) => { t.error = String(d?.error || 'join error').slice(0, 200); this.onChange(); },
      });
      t.room = room;
      t.actions = {};
      for (const a of this.actionNames) {
        const act = room.makeAction(a);
        act.onMessage = (payload, meta) => {
          try { this.onMessage(a, payload, { tier: name, peerId: meta?.peerId }); } catch (e) { ErrorReporter.reportError(e, { where: 'PeerSync.onMessage', action: a }); }
        };
        t.actions[a] = act;
      }
      room.onPeerJoin = (peerId) => this.onPeerJoin({ tier: name, peerId });
      room.onPeerLeave = (peerId) => this.onPeerLeave({ tier: name, peerId });
      t.state = 'open';
    } catch (e) {
      t.state = 'error';
      t.error = String(e?.message || e).slice(0, 200);
      ErrorReporter.reportError(e, { where: 'PeerSync.joinTier', tier: name });
    }
    this.onChange();
  }

  send(link, action, payload) {
    const act = this.tiers[link.tier]?.actions?.[action];
    if (!act) return Promise.resolve();
    return act.send(payload, { target: link.peerId }).catch((e) => {
      console.warn('[PeerSync] send failed', action, e?.message || e);
    });
  }

  connected() { this.scheduler.connected(); }
  allLeft() { this.scheduler.allLeft(); }

  status() {
    const s = this.scheduler.status();
    return {
      startedAt: s.startedAt, nextAt: s.nextAt, gaveUp: s.gaveUp,
      plan: this.scheduler.plan,
      tiers: s.added.map((n) => ({ name: n, state: this.tiers[n]?.state || 'loading', relays: this.tiers[n]?.relays || [], error: this.tiers[n]?.error || null })),
    };
  }

  async leave() {
    this.closed = true;
    this.scheduler.stop();
    await Promise.all(Object.values(this.tiers).map((t) => (t.room ? t.room.leave().catch(() => {}) : null)));
  }
}

/* ------------------------------------------------------------------ */

export class PeerSync {
  constructor() {
    this.deviceId = null;
    this.deviceName = deviceNameFrom(globalThis.navigator?.userAgent || '');
    this.pairing = null;
    this.group = null;       // TieredRoom for the household room
    this.pair = null;        // { role, code, room, expiresAt, timer, result }
    this.peers = new Map();  // deviceId -> { links: [link], hello, helloKey, decisions, unresolved, since }
    this.linkToDevice = new Map();
    this.early = new Map();  // linkKey -> [[action, payload]] before that link's hello
    this.failed = false;
    this.error = null;
    this.notice = null;      // one-off message for the panel ("Forgotten ...", "Paired with ...")
    this.lastMerge = null;   // { total, counts, at, from }
    this.mergedTotal = 0;
    this.mergedCounts = {};
    this.exchanges = 0;
    this.connectedAt = null;
    // Courses from the other devices (D61): added this app session, and the
    // ones still waiting (could not be loaded here yet).
    this.courses = { added: [], pending: [] };
    this._courseTimer = null;
    this._wasBusy = false;
    this._ready = null;
    // Setting up a new device from one already in use (Q-133, onboarding):
    // { hostId, pending, adopted, waiter }. See joinForSetup().
    this.setup = null;
    this.isConsole = false;
    // Parent-area lock (sec 6.4). Console: asks waiting for "Allow?" and the
    // recovery codes children sent. Child: replies being waited for.
    this.asks = [];          // [{ deviceId, name, nonce, at }]
    this.linkAsk = null;     // the child's ask by link (parentLock.js), or null
    this.lockCodes = {};     // deviceId -> { code, deviceName, at }
    this._waiters = new Map(); // key -> { resolve, timer }
    this.queue = createMergeQueue({
      canApply: () => SyncFileService.canMergeNow(),
      apply: (item, from) => SyncFileService.apply(item.snap, item.decisions, { via: 'peer', from: this._from(from) }),
      onApplied: (res, from) => this._merged(res, from),
      onError: (e) => { this.error = `Could not merge: ${e.message}`; ErrorReporter.reportError(e, { where: 'PeerSync.merge' }); this._emit(); },
    });
    EventBus.on('sync:courses', (r) => this._onCourses(r));
    if (typeof window !== 'undefined') {
      window.addEventListener('hashchange', () => this._onRouteOrWake());
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') this._onRouteOrWake(); });
    }
  }

  ready() {
    return (this._ready ||= (async () => {
      this.deviceId = await DeviceIdentity.getDeviceId();
      this.isConsole = await AuthService.isConsole().catch(() => false);
      if (this.isConsole) this.lockCodes = await ParentLock.codes().catch(() => ({}));
      const row = await ProgressStore.get('meta', P.PAIRING_KEY).catch(() => null);
      this.pairing = row?.value && row.value.v === P.PAIRING_VERSION ? row.value : null;
      this.courses = { added: [], pending: await pendingCourses().catch(() => []) };
      this._emit();
    })());
  }

  async _save() {
    if (this.pairing) await ProgressStore.put('meta', { key: P.PAIRING_KEY, value: this.pairing });
    else await ProgressStore.delete('meta', P.PAIRING_KEY);
  }

  /* --------------------------------------------------------- state */

  get state() {
    const peers = [...this.peers.entries()].map(([id, e]) => ({ deviceId: id, name: e.hello?.name || 'Device', tier: e.links[0]?.tier }));
    const members = Object.entries(this.pairing?.members || {}).map(([id, m]) => ({
      deviceId: id, name: m.name, lastSeen: m.lastSeen, self: id === this.deviceId, online: id === this.deviceId || this.peers.has(id),
      console: id === this.deviceId ? this.isConsole : (this.peers.get(id)?.hello?.role || this.pairing?.roles?.[id]) === 'console',
      lockCode: this.isConsole ? this.lockCodes[id]?.code || null : null,
    })).sort((a, b) => (a.self ? -1 : b.self ? 1 : (b.lastSeen || 0) - (a.lastSeen || 0)));
    const choose = [...this.peers.entries()].find(([, e]) => e.unresolved)?.[1];
    let phase = 'off';
    // Once the code was accepted the code room only lingers to deliver the
    // welcome: show the group (connected the moment a hello arrives).
    if (this.pair?.role === 'show' && !this.pair.accepted) phase = 'pairing';
    else if (this.pair?.role === 'join') phase = this.failed ? 'join-failed' : 'joining';
    else if (choose) phase = 'choose';
    else if (this.peers.size) phase = this.lastMerge && this.lastMerge.at >= (this.connectedAt || 0) ? 'merged' : 'connected';
    else if (this.group) phase = this.failed ? 'failed' : 'waiting';
    else if (this.pairing) phase = 'idle';
    const room = (this.pair && !this.pair.accepted ? this.pair.room : null) || this.group;
    return {
      phase,
      paired: !!this.pairing,
      deviceId: this.deviceId,
      deviceName: this.deviceName,
      // A parent's console (AuthService): the panel offers Follow / Not mine
      // for unmatched children instead of "which child is which".
      console: this.isConsole,
      asks: this.asks.map((a) => ({ deviceId: a.deviceId, name: a.name, nonce: a.nonce, expiresAt: a.expiresAt })),
      autoStart: this.pairing ? this.pairing.autoStart !== false : false,
      code: this.pair?.role === 'show' ? formatCode(this.pair.code) : null,
      pairLink: this.pair?.role === 'show' ? this.pairLink(this.pair.code) : null,
      pairExpiresAt: this.pair?.expiresAt || null,
      progress: room ? room.status() : null,
      peers,
      devices: this.peers.size + 1,
      members,
      choose: choose ? { deviceName: choose.hello?.name || 'the other device', matches: choose.unresolved.matches, localProfiles: choose.unresolved.localProfiles } : null,
      courses: {
        added: this.courses.added.map((a) => ({ bundleId: a.bundleId, title: a.title, from: a.from })),
        pending: this.courses.pending.map((p) => ({ bundleId: p.bundleId, title: p.title, sourceUrl: p.sourceUrl, from: p.from, reason: p.reason })),
      },
      pending: this.queue.pending,
      lastMerge: this.lastMerge,
      mergedTotal: this.mergedTotal,
      mergedCounts: { ...this.mergedCounts },
      error: this.error,
      notice: this.notice,
      crypto: cryptoMode,
      running: !!this.group,
      setup: this._setupState(),
    };
  }

  _emit() {
    try { EventBus.emit('sync:state', this.state); } catch (e) { console.warn('[PeerSync] emit', e); }
  }

  /** The link inside the QR: opens this app's parent area on the other device with the code filled in. */
  pairLink(code) {
    const { origin, pathname } = window.location;
    return `${origin}${pathname}#/parent?open=backup&pair=${code}`;
  }

  /* ----------------------------------------------- household room */

  async startGroup() {
    await this.ready();
    if (!this.pairing || this.group) return;
    await ensureCrypto();
    this.failed = false;
    this.error = null;
    const secret = this.pairing.secret;
    this.group = new TieredRoom({
      roomName: groupRoom(secret),
      password: groupPassword(secret),
      sticky: this.pairing.sticky,
      actions: ['hello', 'digest', 'rows', 'ctl'],
      giveUpMs: CFG.GIVE_UP_MS,
      onPeerJoin: (link) => this._sendHello(link),
      onPeerLeave: (link) => this._peerLeft(link),
      onMessage: (a, payload, link) => this._groupMessage(a, payload, link),
      onChange: () => this._emit(),
      // Keep listening after "failed": the other device may open later.
      onGiveUp: () => { this.failed = true; this._emit(); },
    });
    this.group.start();
  }

  async stopGroup() {
    const g = this.group;
    this.group = null;
    this.peers.clear();
    if (this.asks.length) this._setAsks([]);
    this.linkToDevice.clear();
    this.early.clear();
    this.connectedAt = null;
    clearTimeout(this._courseTimer);
    if (g) await g.leave();
    this._emit();
  }

  /** Start if needed, or exchange again with every connected device. */
  async syncNow() {
    await this.ready();
    this.notice = null;
    this.error = null;
    if (!this.group) { await this.startGroup(); return; }
    this.failed = false;
    await this._helloAll(); // a course re-added there with a new address travels now
    for (const id of this.peers.keys()) this._sendDigest(id, { ask: true });
    this._emit();
  }

  async _helloPayload() {
    const db = await ProgressStore.getDB();
    // A device being set up (onboarding) has no learner of its own yet, only
    // the unnamed placeholder AuthService made: it lists no children, so the
    // other devices never ask "which child is which" about it.
    const profiles = this.setup && !this.setup.adopted ? [] : (await SyncFileService.profilesForSync()).slice(0, MAX_PROFILES);
    const hello = {
      v: PROTOCOL, kind: 'group', groupId: this.pairing.groupId, epoch: this.pairing.epoch,
      deviceId: this.deviceId, name: this.deviceName, schema: db.version,
      profiles, members: this.pairing.members,
      courses: await SyncFileService.coursesForSync().catch(() => []),
    };
    // Labels only (parent-device design sec 5 item 2): old versions ignore it.
    if (this.isConsole) hello.role = 'console';
    return hello;
  }

  async _sendHello(link) {
    if (!this.group || !this.pairing) return;
    this.group.send(link, 'hello', await this._helloPayload());
  }

  async _helloAll() {
    for (const e of this.peers.values()) this._sendHello(e.links[0]);
  }

  _groupMessage(action, payload, link) {
    if (action === 'hello') { this._onHello(payload, link); return; }
    const deviceId = this.linkToDevice.get(linkKey(link));
    if (!deviceId) {
      // Arrived before that link's hello: keep it until the hello comes.
      const list = this.early.get(linkKey(link)) || [];
      if (list.length < 8) list.push([action, payload]);
      this.early.set(linkKey(link), list);
      return;
    }
    if (action === 'digest') this._onDigest(payload, deviceId);
    else if (action === 'rows') this._onRows(payload, deviceId);
    else if (action === 'ctl') this._onCtl(payload, deviceId);
  }

  async _onHello(h, link) {
    if (!isObj(h) || h.v !== PROTOCOL || h.kind !== 'group' || !this.pairing || h.groupId !== this.pairing.groupId) return;
    if (!okStr(h.deviceId, 128) || h.deviceId === this.deviceId) return;
    const profiles = (Array.isArray(h.profiles) ? h.profiles : []).filter((p) => isObj(p) && okStr(p.profileId, 512)).slice(0, MAX_PROFILES)
      .map((p) => ({ ...p, personIds: Array.isArray(p.personIds) ? p.personIds.filter((x) => okStr(x, 512)) : undefined }));
    const hello = { ...h, name: String(h.name || 'Device').slice(0, 60), profiles, courses: sanitizeCourses(h.courses), role: h.role === 'console' ? 'console' : 'learner' };
    let e = this.peers.get(h.deviceId);
    const isNew = !e;
    if (!e) { e = { links: [], since: Date.now() }; this.peers.set(h.deviceId, e); }
    if (!e.links.some((l) => linkKey(l) === linkKey(link))) e.links.push(link);
    this.linkToDevice.set(linkKey(link), h.deviceId);
    const key = JSON.stringify([profiles.map((p) => [p.profileId, p.personIds]), h.schema, hello.courses.map((c) => [c.bundleId, c.sourceUrl, c.shelf])]);
    const changed = e.helloKey !== key;
    e.hello = hello;
    e.helloKey = key;

    if (!this.connectedAt) this.connectedAt = Date.now();
    this.failed = false;
    this.group?.connected();
    // Remember where we met (sec 15.6 tier 0) and who this device is.
    const tier = e.links[0].tier;
    const relay = this.group?.tiers[tier]?.relays?.[0] || null;
    this.pairing = P.touchMember({ ...this.pairing, members: P.mergeMembers(this.pairing.members, h.members), sticky: { tier, relay } }, h.deviceId, hello.name, Date.now());
    // Which members are a parent's console, for the "(parent)" label while
    // they are offline too. Device-local, like the rest of the pairing record.
    const roles = { ...(this.pairing.roles || {}) };
    if (hello.role === 'console') roles[h.deviceId] = 'console'; else delete roles[h.deviceId];
    this.pairing = { ...this.pairing, roles };
    this._save().catch(() => {});
    if (isNew) this._sendHello(link); // answer, in case its hello reached us first
    this._emit();
    // A link's ask stands for 10 minutes: a console that connects later (the
    // parent tapped the link) gets it too.
    if (isNew && hello.role === 'console') this._sendLinkAsk(h.deviceId);

    const early = this.early.get(linkKey(link));
    if (early) { this.early.delete(linkKey(link)); early.forEach(([a, p]) => this._groupMessage(a, p, link)); }

    const db = await ProgressStore.getDB();
    if (Number(h.schema) > db.version) {
      this.error = `${hello.name} has a newer version of CoAuthor. Update this device (reload the page), then sync again.`;
      this._emit();
      return;
    }
    if (isNew || changed) await this._sendDigest(h.deviceId);
  }

  /* ------------------------------------------ courses travel (D61) */

  /** Run the course pass soon (several triggers in a row make one pass). */
  _coursesSoon(ms = 300) {
    clearTimeout(this._courseTimer);
    this._courseTimer = setTimeout(() => { this._coursePass().catch((e) => ErrorReporter.reportError(e, { where: 'PeerSync.courses' })); }, ms);
  }

  /**
   * Every course a connected device has and this one lacks is added here
   * (courseAutoAdd.js: same checks as a hand add, removed ones stay
   * removed, unreachable ones wait and are retried). Runs after each
   * digest (children matched by then) and each merge. If anything was
   * added, this device's next hello lists it.
   */
  async _coursePass() {
    // A device being set up takes courses only once its learner is chosen,
    // so going back from onboarding leaves none behind.
    if (this.setup && !this.setup.adopted) return;
    let any = false;
    for (const [id, e] of [...this.peers.entries()]) {
      if (!e.hello) continue;
      // eslint-disable-next-line no-await-in-loop
      const r = await addCourses(e.hello.courses || [], { from: e.hello.name || 'your other device', fromDevice: id, map: e.decisions || {}, complete: true });
      if (r.added.length) any = true;
    }
    if (any) this._helloAll();
  }

  /** Any course pass (here, a sync file, the retry at app open): update the panel. */
  _onCourses(r) {
    if (!r) return;
    const fresh = (r.added || []).filter((a) => !this.courses.added.some((x) => x.bundleId === a.bundleId));
    this.courses = { added: [...this.courses.added, ...fresh], pending: r.pending || [] };
    this._emit();
  }

  _peerLeft(link) {
    const id = this.linkToDevice.get(linkKey(link));
    this.linkToDevice.delete(linkKey(link));
    this.early.delete(linkKey(link));
    if (!id) return;
    const e = this.peers.get(id);
    if (e) {
      e.links = e.links.filter((l) => linkKey(l) !== linkKey(link));
      if (!e.links.length) this.peers.delete(id);
    }
    if (!this.peers.has(id) && this.asks.some((x) => x.deviceId === id)) this._setAsks(this.asks.filter((x) => x.deviceId !== id));
    if (!this.peers.size) { this.connectedAt = null; this.group?.allLeft(); }
    this._emit();
  }

  _sendTo(deviceId, action, payload) {
    const e = this.peers.get(deviceId);
    if (!e || !this.group) return Promise.resolve();
    return this.group.send(e.links[0], action, payload);
  }

  /**
   * Tell `deviceId` what I hold for each of its children I sync with; it
   * answers with the rows I lack (a pull). ask: also ask it to pull from me,
   * so my own new rows travel too (Sync now, back from a lesson).
   */
  async _sendDigest(deviceId, { ask = false } = {}) {
    const e = this.peers.get(deviceId);
    if (!e) return;
    const { localProfiles, matches } = await SyncFileService.matches({ profiles: e.hello.profiles });
    const snap = await SyncFileService.buildSnapshot();
    const mine = byProfile(snap);
    const want = [];
    const have = {};
    const decisions = {};
    const unresolved = [];
    for (const m of matches) {
      if (m.local) {
        want.push(m.remote.profileId);
        have[m.remote.profileId] = digestOf(mine[m.local.profileId] || {});
        decisions[m.remote.profileId] = m.local.profileId;
      } else if (!this._skipped(m.remote)) {
        unresolved.push(m);
      }
    }
    e.decisions = decisions;
    e.unresolved = unresolved.length ? { matches: unresolved, localProfiles } : null;
    this._emit();
    this._coursesSoon();
    this.exchanges++;
    await this._sendTo(deviceId, 'digest', { v: PROTOCOL, want, have, ask: !!ask });
  }

  _skipped(remote) {
    const d = this.pairing?.decisions || {};
    return [remote.personId, ...(remote.personIds || [])].some((id) => id && d[id] === 'skip');
  }

  /** Answer a digest with only the rows the other device lacks. */
  async _onDigest(d, deviceId) {
    if (!isObj(d) || d.v !== PROTOCOL || !Array.isArray(d.want)) return;
    const snap = await SyncFileService.buildSnapshot();
    const mine = byProfile(snap);
    const out = { v: PROTOCOL, schema: (await ProgressStore.getDB()).version, profiles: [] };
    SYNC_STORES.forEach((s) => { out[s] = []; });
    let count = 0;
    for (const pid of d.want.slice(0, MAX_PROFILES)) {
      const prof = snap.profiles.find((p) => p.profileId === pid);
      if (!okStr(pid, 512) || !prof) continue;
      out.profiles.push(prof);
      const { rows, count: n } = rowsToSend(mine[pid] || {}, isObj(d.have?.[pid]) ? d.have[pid] : null);
      SYNC_STORES.forEach((s) => out[s].push(...rows[s]));
      count += n;
    }
    out.count = count;
    await this._sendTo(deviceId, 'rows', out);
    if (d.ask === true) this._sendDigest(deviceId); // pull back (never with ask: no loop)
  }

  /** Rows from another device: check, then merge now or after the lesson. */
  async _onRows(msg, deviceId) {
    if (!isObj(msg) || msg.v !== PROTOCOL) return;
    const e = this.peers.get(deviceId);
    if (!e) return;
    const db = await ProgressStore.getDB();
    if (Number(msg.schema) > db.version) return; // error already shown at hello
    const { snap } = sanitizeSnapshot(msg);
    if (this.setup?.pending && !this.setup.adopted && deviceId === this.setup.hostId) {
      const want = Object.keys(this.setup.pending.decisions);
      if (want.every((id) => snap.profiles.some((p) => p.profileId === id))) { await this._adopt(snap, deviceId); return; }
    }
    const decisions = {};
    for (const p of snap.profiles) if (e.decisions?.[p.profileId]) decisions[p.profileId] = e.decisions[p.profileId];
    const rows = SYNC_STORES.reduce((n, s) => n + snap[s].length, 0);
    if (!rows || !Object.keys(decisions).length) {
      // Nothing new, but these children are up to date with that device now.
      if (Object.keys(decisions).length) await SyncFileService.noteSeen(Object.values(decisions), this._from(deviceId)).catch(() => {});
      this._merged({ total: 0, counts: {} }, deviceId);
      return;
    }
    await this.queue.push(deviceId, snap, decisions);
    this._emit();
  }

  /** { deviceId, deviceName } of a connected (or known) device, for the freshness marks. */
  _from(deviceId) {
    if (!deviceId) return null;
    return { deviceId, deviceName: this.peers.get(deviceId)?.hello?.name || this.pairing?.members?.[deviceId]?.name || null };
  }

  _merged(res, deviceId) {
    const name = this.peers.get(deviceId)?.hello?.name || this.pairing?.members?.[deviceId]?.name || 'the other device';
    this.lastMerge = { total: res.total || 0, counts: res.counts || {}, at: Date.now(), from: name };
    this.mergedTotal += res.total || 0;
    for (const [k, v] of Object.entries(res.counts || {})) this.mergedCounts[k] = (this.mergedCounts[k] || 0) + v;
    this._emit();
    this._coursesSoon();
  }

  _onRouteOrWake() {
    const free = SyncFileService.canMergeNow();
    const leaving = this._wasBusy && free;
    this._wasBusy = !free;
    if (free) this.queue.flush();
    // Offer this device's new rows to everyone connected: on any route change
    // (sending is read-only here; what comes back waits in the queue while a
    // session is open), and always at once on leaving a lesson, test or walk,
    // so a walk stopped half way resumes on the other device (D55).
    const now = Date.now();
    if (this.peers.size && (leaving || !this._lastNudge || now - this._lastNudge > 5000)) {
      this._lastNudge = now;
      for (const id of this.peers.keys()) this._sendDigest(id, { ask: true });
    }
  }

  /* ------------------------------------------------- which child */

  /**
   * The parent's answer for the children of a connected device:
   * decisions { remoteProfileId: localProfileId | 'new' | 'skip' }.
   * Links / new children are written at once (no rows yet), so the next
   * hello carries the matching personIds and the other side never asks.
   */
  async choose(decisions) {
    const entry = [...this.peers.values()].find((x) => x.unresolved);
    if (!entry) return;
    const remote = entry.unresolved.matches.map((m) => m.remote);
    const keep = {};
    let skipped = false;
    for (const r of remote) {
      const d = decisions[r.profileId];
      if (!d) continue;
      if (d === 'skip') {
        this.pairing = { ...this.pairing, decisions: { ...this.pairing.decisions, [r.personId || r.profileId]: 'skip' } };
        skipped = true;
      } else keep[r.profileId] = d;
    }
    if (skipped) await this._save();
    if (Object.keys(keep).length) {
      const snap = { profiles: remote.filter((r) => keep[r.profileId]) };
      SYNC_STORES.forEach((s) => { snap[s] = []; });
      await SyncFileService.apply(snap, keep, { via: 'peer' });
    }
    entry.unresolved = null;
    await this._helloAll();
    for (const id of this.peers.keys()) this._sendDigest(id);
    this._emit();
  }

  /* ------------------------------------------------------ pairing */

  /** Show a code (and QR) for another device. Creates the household pairing if there is none. */
  async showCode() {
    await this.ready();
    await this.cancelPairing();
    this.notice = null;
    this.error = null;
    if (!this.pairing) {
      this.pairing = P.newPairing({ groupId: newId('g'), secret: newSecret(), deviceId: this.deviceId, deviceName: this.deviceName, now: Date.now() });
      await this._save();
    }
    await this.startGroup();
    await this._openPairRoom('show', newPairCode());
  }

  /** Join the household of the device showing `input` (code or link). */
  async joinWithCode(input) {
    await this.ready();
    const code = normalizeCode(input);
    if (!code) throw new Error('That code does not look right. It has 12 letters and numbers, like ABCD-EFGH-JKMN.');
    await this.cancelPairing();
    this.notice = null;
    this.error = null;
    this.failed = false;
    await this._openPairRoom('join', code);
  }

  async _openPairRoom(role, code) {
    await ensureCrypto();
    const pair = { role, code, expiresAt: role === 'show' ? Date.now() + CFG.PAIR_WINDOW_MS : null };
    pair.room = new TieredRoom({
      roomName: pairRoom(code), password: pairPassword(code), sticky: null,
      actions: ['hello', 'welcome'],
      giveUpMs: role === 'join' ? CFG.GIVE_UP_MS : 0,
      onPeerJoin: (link) => pair.room.send(link, 'hello', { v: PROTOCOL, kind: 'pair', role, deviceId: this.deviceId, name: this.deviceName }),
      onPeerLeave: () => {},
      onMessage: (a, payload, link) => this._pairMessage(pair, a, payload, link),
      onChange: () => this._emit(),
      onGiveUp: () => { this.failed = true; this._emit(); },
    });
    if (role === 'show') pair.timer = setTimeout(() => { if (this.pair === pair) this.cancelPairing(); }, CFG.PAIR_WINDOW_MS);
    this.pair = pair;
    pair.room.start();
    this._emit();
  }

  async _pairMessage(pair, action, msg, link) {
    if (this.pair !== pair || !isObj(msg) || msg.v !== PROTOCOL) return;
    if (pair.role === 'show' && action === 'hello' && msg.role === 'join' && okStr(msg.deviceId, 128) && msg.deviceId !== this.deviceId) {
      const name = String(msg.name || 'Device').slice(0, 60);
      this.pairing = P.touchMember(this.pairing, msg.deviceId, name, Date.now());
      await this._save();
      await pair.room.send(link, 'welcome', { v: PROTOCOL, ...P.welcomeFor(this.pairing) });
      this.notice = { kind: 'paired', text: `Paired with ${name}.` };
      pair.accepted = true;
      // Let the welcome leave before closing the code room.
      setTimeout(() => { if (this.pair === pair) this.cancelPairing(); }, 1500);
      this._emit();
    } else if (pair.role === 'join' && action === 'welcome') {
      const fresh = P.pairingFromWelcome(msg, { deviceId: this.deviceId, deviceName: this.deviceName, now: Date.now() });
      if (!fresh) return;
      const host = Object.entries(fresh.members).find(([id]) => id !== this.deviceId);
      const hostName = host?.[1]?.name || 'the other device';
      if (this.setup) { this.setup.hostId = host?.[0] || null; this.setup.hostName = hostName; this.setup.paired = true; }
      await this.stopGroup();
      this.pairing = fresh;
      await this._save();
      this.notice = { kind: 'paired', text: `Paired with ${hostName}.` };
      await this.cancelPairing();
      await this.startGroup();
    }
  }

  async cancelPairing() {
    const p = this.pair;
    this.pair = null;
    if (p) {
      clearTimeout(p.timer);
      await p.room.leave();
      if (p.role === 'join') this.failed = false;
    }
    this._emit();
  }

  /* ------------------------------- a new device, set up from an old one */

  /**
   * Onboarding's "I already use CoAuthor on another device" (Q-133, D68).
   * Joins the household of the device showing `input`, like joinWithCode,
   * but this device takes its learner from that device instead of being
   * asked "which child is which": the learner picks a name from
   * state.setup.profiles, then adoptForSetup() brings that profile over
   * whole (same personId, name, class, look, learner type, course choices)
   * with its progress. Nothing is written to the profiles or progress here
   * until the other device's rows have arrived; cancelSetup() then leaves no
   * trace but the pairing it undoes.
   * console (parent-device design sec 6.2, onboarding's "I'm a parent"):
   * this device becomes a parent's console instead; adoptForSetup then adds
   * every pick as itself and owns no learner.
   */
  async joinForSetup(input, { console: asConsole = false } = {}) {
    await this.ready();
    this.setup = { hostId: null, hostName: null, paired: false, pending: null, adopted: null, waiter: null, console: !!asConsole };
    try {
      await this.joinWithCode(input);
    } catch (e) {
      this.setup = null;
      throw e;
    }
  }

  _setupState() {
    const s = this.setup;
    if (!s) return null;
    const hello = s.hostId ? this.peers.get(s.hostId)?.hello : null;
    return {
      paired: s.paired,
      hostName: hello?.name || s.hostName || null,
      // null until the other device's hello arrives (the list may be empty).
      profiles: hello ? hello.profiles.map((p) => ({
        profileId: p.profileId, name: typeof p.name === 'string' ? p.name.slice(0, 60) : '', avatar: typeof p.avatar === 'string' ? p.avatar.slice(0, 8) : '',
        grade: p.grade ?? null, learner: p.learner || null, look: typeof p.look === 'string' ? p.look.slice(0, 40) : null,
      })) : null,
      bringing: !!s.pending && !s.adopted,
      console: !!s.console,
      adopted: s.adopted ? { localIds: s.adopted.localIds } : null,
    };
  }

  /**
   * Bring the chosen children of the other device here (remote profileIds
   * from state.setup.profiles). Resolves with their local profileIds once
   * the profiles and every row are merged and their courses added, or
   * rejects (nothing written) when the other device does not answer within
   * `timeoutMs`; calling it again asks again.
   */
  async adoptForSetup(remoteIds, { timeoutMs = 45000 } = {}) {
    const s = this.setup;
    if (!s) throw new Error('Not setting up this device.');
    if (s.adopted) return s.adopted.localIds;
    const hello = s.hostId ? this.peers.get(s.hostId)?.hello : null;
    if (!hello) throw new Error(`${s.hostName || 'The other device'} is not connected. Keep CoAuthor open there and try again.`);
    const remote = hello.profiles.filter((p) => remoteIds.includes(p.profileId));
    if (!remote.length) throw new Error('Choose a name first.');
    const local = (await ProgressStore.getAll('profiles')).filter((p) => p && p.profileId);
    const decisions = {};
    let placeholder = null;
    let drop = [];
    if (s.console) {
      // A console owns no learner: every pick comes as itself (same
      // profileId and personId), and the unnamed placeholder AuthService
      // made before the role existed goes, unless something was done under it.
      remote.forEach((r) => { decisions[r.profileId] = 'new'; });
      drop = await this._emptyPlaceholders(local);
    } else {
      // The unnamed placeholder (AuthService, autoCreated) becomes the first
      // child, as onboarding does, so anything already done under it stays.
      placeholder = local.find((p) => p.autoCreated) || null;
      remote.forEach((r, i) => { decisions[r.profileId] = i === 0 && placeholder ? placeholder.profileId : 'new'; });
    }
    s.pending = { decisions, placeholder, drop, skip: hello.profiles.filter((p) => !remoteIds.includes(p.profileId)) };
    const done = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (s.waiter?.timer !== timer) return;
        s.waiter = null;
        if (!s.adopted) s.pending = null;
        this._emit();
        reject(new Error(`${s.hostName || 'The other device'} stopped answering. Keep CoAuthor open on both devices and try again.`));
      }, timeoutMs);
      s.waiter = { resolve, reject, timer };
    });
    this._emit();
    // Ask for every row of these children (an empty digest: "I hold none").
    await this._sendTo(s.hostId, 'digest', { v: PROTOCOL, want: remote.map((r) => r.profileId), have: {}, ask: false });
    return done;
  }

  /** Placeholder profiles (autoCreated) with no progress rows at all. */
  async _emptyPlaceholders(local) {
    const out = [];
    for (const p of local.filter((x) => x.autoCreated)) {
      let rows = 0;
      for (const st of ['lessonProgress', 'testAttempts', 'questionAttempts', 'answerSummaries', 'xpEvents']) {
        // eslint-disable-next-line no-await-in-loop
        rows += (await ProgressStore.getAllFromIndex(st, 'by_profile', p.profileId).catch(() => [])).length;
      }
      if (!rows) out.push(p.profileId);
    }
    return out;
  }

  /** The rows arrived: profiles and progress in one merge, then courses. */
  async _adopt(snap, deviceId) {
    const s = this.setup;
    const { decisions, placeholder, skip, drop } = s.pending;
    let res;
    try {
      if (placeholder) {
        const r = snap.profiles.find((p) => decisions[p.profileId] === placeholder.profileId);
        const take = {};
        ['personId', 'name', 'avatar', 'grade', 'learner', 'look'].forEach((k) => { if (r[k] !== undefined) take[k] = r[k]; });
        await ProgressStore.put('profiles', { ...placeholder, ...take, autoCreated: false });
      }
      try {
        res = await SyncFileService.apply(snap, decisions, { via: 'peer', setup: true, from: this._from(deviceId), console: !!s.console, drop: drop || [] });
      } catch (e) {
        if (placeholder) await ProgressStore.put('profiles', placeholder).catch(() => {});
        throw e;
      }
    } catch (e) {
      s.pending = null;
      const w = s.waiter;
      s.waiter = null;
      if (w) { clearTimeout(w.timer); w.reject(new Error(`Could not bring the profile here: ${e.message}`)); }
      ErrorReporter.reportError(e, { where: 'PeerSync.adopt' });
      this._emit();
      return;
    }
    if (skip.length) {
      const d = { ...(this.pairing?.decisions || {}) };
      skip.forEach((r) => { d[r.personId || r.profileId] = 'skip'; });
      this.pairing = { ...this.pairing, decisions: d };
      await this._save().catch(() => {});
    }
    const localIds = Object.keys(decisions).map((id) => res.map[id]).filter(Boolean);
    s.adopted = { localIds, at: Date.now() };
    if (s.console) this.isConsole = true;
    this._merged(res, deviceId);
    // Courses: added (and the children enrolled) before the app reloads.
    const e = this.peers.get(deviceId);
    if (e) e.decisions = { ...(e.decisions || {}), ...res.map };
    clearTimeout(this._courseTimer);
    await this._coursePass().catch((err) => ErrorReporter.reportError(err, { where: 'PeerSync.setupCourses' }));
    // From here on this device syncs as any other: its hello lists the
    // children (same personIds), so every device matches them by itself.
    await this._helloAll();
    for (const id of this.peers.keys()) this._sendDigest(id);
    const w = s.waiter;
    s.waiter = null;
    if (w) { clearTimeout(w.timer); w.resolve(localIds); }
    this._emit();
  }

  /** Leave the setup. Undoes a pairing it made; never touches profiles. */
  async cancelSetup() {
    const s = this.setup;
    if (!s) return;
    this.setup = null;
    if (s.waiter) { clearTimeout(s.waiter.timer); s.waiter.reject(new Error('Cancelled.')); }
    if (s.adopted) { this._emit(); return; }
    if (s.paired) await this.unpair();
    else await this.cancelPairing();
    this.notice = null;
    this.error = null;
    this._emit();
  }

  /* ------------------------------------------ forget and rotation */

  /**
   * Forget a device: new secret for everyone still here. Returns
   * { told: [names], mustRepair: [names] }: members connected now get the
   * new secret over the data channel; members that are off must pair again.
   */
  async forget(deviceId) {
    await this.ready();
    if (!this.pairing) return { told: [], mustRepair: [] };
    if (deviceId === this.deviceId) { await this.unpair(); return { told: [], mustRepair: [] }; }
    const { pairing, notice } = P.rotate(this.pairing, deviceId, newSecret(), Date.now());
    const told = [];
    const mustRepair = [];
    const sends = [];
    for (const [id, m] of Object.entries(pairing.members)) {
      if (id === this.deviceId) continue;
      if (this.peers.has(id)) { told.push(m.name); sends.push(this._sendTo(id, 'ctl', { v: PROTOCOL, ...notice })); } else mustRepair.push(m.name);
    }
    if (this.peers.has(deviceId)) sends.push(this._sendTo(deviceId, 'ctl', { v: PROTOCOL, type: 'forgotten', groupId: this.pairing.groupId }));
    await Promise.all(sends);
    await new Promise((r) => setTimeout(r, 800)); // let the notices leave
    await this.stopGroup();
    this.pairing = pairing;
    await this._save();
    this.notice = { kind: 'forgot', text: mustRepair.length ? `Forgotten. Pair again: ${mustRepair.join(', ')} (it was off).` : 'Forgotten. The other devices have the new key.' };
    await this.startGroup();
    return { told, mustRepair };
  }

  /* ------------------------------- parent-area lock (sec 6.4) */

  /** Consoles connected right now: [{ deviceId, name }]. */
  consolesOnline() {
    return [...this.peers.entries()].filter(([, e]) => e.hello?.role === 'console').map(([deviceId, e]) => ({ deviceId, name: e.hello.name }));
  }

  _wait(key, ms) {
    return new Promise((resolve) => {
      const timer = setTimeout(() => { this._waiters.delete(key); resolve(null); }, ms);
      this._waiters.set(key, { resolve: (v) => { clearTimeout(timer); this._waiters.delete(key); resolve(v); }, timer });
    });
  }

  _settle(key, value) { this._waiters.get(key)?.resolve(value); }

  /** Child: hand the recovery code to a connected console. True once it confirmed. */
  async sendLockCode(consoleId, code, { timeoutMs = 8000 } = {}) {
    await this.ready();
    if (!this.peers.has(consoleId)) return false;
    const nonce = newId('k');
    const wait = this._wait(`lock:${nonce}`, timeoutMs);
    await this._sendTo(consoleId, 'ctl', { v: PROTOCOL, type: 'lock-code', nonce, code });
    return !!(await wait);
  }

  /** Child: the lock is off; the console may forget the code (best effort). */
  async sendLockOff() {
    await this.ready();
    await Promise.all(this.consolesOnline().map((c) => this._sendTo(c.deviceId, 'ctl', { v: PROTOCOL, type: 'lock-off' })));
  }

  /** Child: ask every connected console "Allow?". Resolves 'allow' | 'deny' | 'none' (no console) | 'timeout'. */
  async askOpen({ timeoutMs = 90000 } = {}) {
    await this.ready();
    const consoles = this.consolesOnline();
    if (!consoles.length) return 'none';
    const nonce = newId('a');
    const wait = this._wait(`ask:${nonce}`, timeoutMs);
    this._askNonce = nonce;
    await Promise.all(consoles.map((c) => this._sendTo(c.deviceId, 'ctl', { v: PROTOCOL, type: 'open-ask', nonce })));
    const r = await wait;
    if (this._askNonce === nonce) this._askNonce = null;
    if (r == null) {
      // Withdrawn on the consoles too.
      consoles.forEach((c) => this._sendTo(c.deviceId, 'ctl', { v: PROTOCOL, type: 'open-cancel', nonce }));
      return 'timeout';
    }
    return r ? 'allow' : 'deny';
  }

  /** Child: stop waiting (the person left the screen). */
  cancelAsk() {
    if (this._askNonce) this._settle(`ask:${this._askNonce}`, null);
    if (this.linkAsk) this._settle(`ask:${this.linkAsk.nonce}`, 'cancel');
  }

  /**
   * Child: an ask that waits for 10 minutes, for a link sent to the parent
   * (parentLock.js, "approval by link"). Goes to every console connected now
   * and to each one that connects later. Returns { request, result }; result
   * resolves 'allow' | 'deny' | 'code' (a reply code was used) | 'cancel' |
   * 'timeout'. The request (its challenge) is used up by any of these.
   */
  async askByLink({ timeoutMs = LINK_TTL_MS } = {}) {
    await this.ready();
    if (!this.pairing || !this.deviceId) throw new Error('This device does not sync with anyone yet.');
    if (this.linkAsk) this.cancelAsk();
    if (!this.group) await this.startGroup().catch(() => {});
    const request = newLinkRequest(this.deviceId, Date.now());
    request.expiresAt = request.at + timeoutMs;
    this.linkAsk = request;
    const wait = this._wait(`ask:${request.nonce}`, timeoutMs);
    this.consolesOnline().forEach((c) => this._sendLinkAsk(c.deviceId));
    const result = wait.then((v) => {
      request.used = true;
      if (this.linkAsk === request) this.linkAsk = null;
      if (v !== true && v !== false) {
        this.consolesOnline().forEach((c) => this._sendTo(c.deviceId, 'ctl', { v: PROTOCOL, type: 'open-cancel', nonce: request.nonce }).catch(() => {}));
      }
      return v === true ? 'allow' : v === false ? 'deny' : v === 'code' || v === 'cancel' ? v : 'timeout';
    });
    return { request, result };
  }

  _sendLinkAsk(consoleId) {
    const r = this.linkAsk;
    if (!r || r.used || !(r.expiresAt > Date.now())) return;
    this._sendTo(consoleId, 'ctl', { v: PROTOCOL, type: 'open-ask', nonce: r.nonce, ttl: r.expiresAt - Date.now() }).catch(() => {});
  }

  /** Child: a reply code from the parent for the link's request. True once, then the request is used up. */
  useReplyCode(input) {
    const r = this.linkAsk;
    if (!checkReply(input, r, this.pairing?.secret, Date.now())) return false;
    this._settle(`ask:${r.nonce}`, 'code');
    return true;
  }

  /**
   * Console: the asks changed. They go out on the EventBus (ASK_EVENT) for
   * the one shell-level prompt (ui/components/ConsoleAskPrompt.js), shown
   * on every console route; a timer drops each one when it expires.
   */
  _setAsks(list) {
    this.asks = list;
    clearTimeout(this._askTimer);
    if (list.length) {
      const next = Math.min(...list.map((a) => a.expiresAt)) - Date.now();
      this._askTimer = setTimeout(() => this._setAsks(pruneAsks(this.asks, Date.now())), Math.max(50, next + 20));
    }
    try { EventBus.emit(ASK_EVENT, this.asks.map((a) => ({ ...a }))); } catch (e) { console.warn('[PeerSync] asks', e); }
    this._emit();
  }

  /** Console: answer one ask. */
  async answerAsk(nonce, allow) {
    const a = this.asks.find((x) => x.nonce === nonce);
    this._setAsks(this.asks.filter((x) => x.nonce !== nonce));
    if (a) { try { EventBus.emit(ANSWERED_EVENT, { nonce, deviceId: a.deviceId, allow: !!allow }); } catch { /* ignore */ } }
    if (a && this.peers.has(a.deviceId)) await this._sendTo(a.deviceId, 'ctl', { v: PROTOCOL, type: 'open-reply', nonce, allow: !!allow });
  }

  async _onLockCtl(msg, fromDevice) {
    const t = msg.type;
    const name = this.peers.get(fromDevice)?.hello?.name || this.pairing.members[fromDevice]?.name || 'A device';
    const nonce = okStr(msg.nonce, 64) ? msg.nonce : null;
    if (t === 'lock-code' && this.isConsole && nonce) {
      this.lockCodes = noteCode(this.lockCodes, fromDevice, name, msg.code, Date.now());
      await ParentLock.putCodes(this.lockCodes).catch(() => {});
      if (this.lockCodes[fromDevice]) await this._sendTo(fromDevice, 'ctl', { v: PROTOCOL, type: 'lock-code-ok', nonce });
      this._emit();
    } else if (t === 'lock-off' && this.isConsole) {
      this.lockCodes = noteCode(this.lockCodes, fromDevice, name, null, Date.now());
      await ParentLock.putCodes(this.lockCodes).catch(() => {});
      this._emit();
    } else if (t === 'open-ask' && this.isConsole && nonce) {
      this._setAsks(addAsk(this.asks, { deviceId: fromDevice, name, nonce, ttl: msg.ttl }, Date.now()));
    } else if (t === 'open-cancel' && nonce) {
      this._setAsks(this.asks.filter((a) => a.nonce !== nonce));
    } else if (t === 'lock-code-ok' && nonce) {
      this._settle(`lock:${nonce}`, true);
    } else if (t === 'open-reply' && nonce && this.peers.get(fromDevice)?.hello?.role === 'console') {
      this._settle(`ask:${nonce}`, msg.allow === true);
    }
  }

  async _onCtl(msg, fromDevice) {
    if (!isObj(msg) || msg.v !== PROTOCOL || !this.pairing) return;
    if (LOCK_CTL.has(msg.type)) {
      if (this.pairing.members[fromDevice]) await this._onLockCtl(msg, fromDevice);
      return;
    }
    if (msg.type === 'forgotten' && msg.groupId === this.pairing.groupId && this.pairing.members[fromDevice]) {
      const by = this.pairing.members[fromDevice].name;
      await this.unpair();
      this.notice = { kind: 'forgotten', text: `${by} removed this device from sync. Your progress here stays.` };
      this._emit();
      return;
    }
    const res = P.onRotateNotice(this.pairing, msg, fromDevice, this.deviceId);
    if (res.action === 'forgotten') { await this.unpair(); return; }
    if (res.action !== 'adopt') return;
    await this.stopGroup();
    this.pairing = res.pairing;
    await this._save();
    await this.startGroup();
  }

  /** Leave sync on this device only. Progress stays. */
  async unpair() {
    await this.cancelPairing();
    await this.stopGroup();
    this.queue.clear();
    this.pairing = null;
    await this._save();
    this.lastMerge = null;
    // Courses still waiting would otherwise be retried after sync is off (D61).
    await clearPending().catch(() => {});
    this.courses = { added: [], pending: [] };
    this._emit();
  }

  async setAutoStart(on) {
    await this.ready();
    if (!this.pairing) return;
    this.pairing = { ...this.pairing, autoStart: !!on };
    await this._save();
    this._emit();
  }

  clearNotice() { this.notice = null; this.error = null; this.courses = { ...this.courses, added: [] }; this._emit(); }
}

let instance = null;
export function getPeerSync() {
  return (instance ||= new PeerSync());
}
