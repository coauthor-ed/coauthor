/**
 * Meeting points for "Sync with another device" (Q-104; design:
 * docs/sprints/wip/serverless-sync-options-2026-11-11.md sec 15.6).
 *
 * The services below only help two devices FIND each other: they carry a
 * scrambled room name and an encrypted connection note (Trystero encrypts
 * the WebRTC offer/answer with a password derived from the pairing secret).
 * Children's data never passes through them; it goes device to device over
 * the WebRTC data channel (DTLS).
 *
 * A dead relay is a one-line edit here, shipped with the next release. The
 * CSP needs no change for that: connect-src carries wss: once.
 *
 * Rules (sec 15.6):
 *   - Tiers are ADDED, never dropped: start on the first, add the next after
 *     STAGGER_MS if no other device has said hello, keep the earlier ones
 *     open. Devices meet on whichever tier both have reached.
 *   - Per tier, AT_ONCE relays out of the list. Every device of one pairing
 *     picks the SAME subset (seeded by the room name), else two devices
 *     could sit on disjoint relays; different households spread out.
 *   - Sticky: each pairing remembers the tier (and relay) that last worked
 *     and starts there; the fixed order follows after STAGGER_MS.
 *   - STUN: address lookup only, several providers. Not needed on one Wi-Fi.
 *     No TURN (sec 15.4): "sync at home on the same Wi-Fi".
 */

/** Tier order. Each name is a Trystero module under vendor/trystero/. */
export const TIER_ORDER = ['nostr', 'torrent', 'mqtt'];

/** Relay lists per tier (checked alive 2026-11-16, Q-104 step 2). */
export const RELAYS = {
  nostr: [
    'wss://nos.lol',
    'wss://relay.damus.io',
    'wss://relay.primal.net',
    'wss://nostr.mom',
    'wss://offchain.pub',
    'wss://relay.snort.social',
  ],
  torrent: [
    'wss://tracker.webtorrent.dev',
    'wss://tracker.openwebtorrent.com',
    'wss://tracker.files.fm:7073/announce',
  ],
  mqtt: [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt',
    'wss://test.mosquitto.org:8081/mqtt',
  ],
};

/** How many relays of one tier to use at once ("k of n"). */
export const AT_ONCE = { nostr: 3, torrent: 2, mqtt: 2 };

/** Wait this long for a hello before adding the next tier. */
export const STAGGER_MS = 8000;

/** Give up (show "failed") if no device said hello by then. */
export const GIVE_UP_MS = 120000;

/** A pairing code stays open this long on the device that shows it. */
export const PAIR_WINDOW_MS = 10 * 60 * 1000;

/** Address lookup (STUN) providers; ICE tries all of them. */
export const STUN = [
  'stun:stun.l.google.com:19302',
  'stun:stun1.l.google.com:19302',
  'stun:stun.cloudflare.com:3478',
];

/**
 * Generic application id shown to relays (hashed into topics by Trystero).
 * Deliberately not project-named.
 */
export const APP_ID = 'lab-p2p-7h3q';

/** Largest single message accepted from a peer (bytes). */
export const MAX_RECEIVE_BYTES = 64 * 1024 * 1024;

/** Lazy loaders: a tier's module is imported only when that tier is reached. */
export const TIER_MODULES = {
  nostr: () => import('../../vendor/trystero/nostr.mjs'),
  torrent: () => import('../../vendor/trystero/torrent.mjs'),
  mqtt: () => import('../../vendor/trystero/mqtt.mjs'),
};
