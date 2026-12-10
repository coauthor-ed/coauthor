/**
 * sandboxProtocol.js — pure DOM-independent inbound message validator for
 * CoAuthor's `<sandbox-frame>` (`coauthor:sandbox:v1`).
 */
import { isAllowedMiniLmPath } from '../core/runtimeEnv.js';

export const SANDBOX_NS = 'coauthor:sandbox:v1';
export const RATE_LIMIT_PER_SEC = 15;

const ALLOWED_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'Escape']);
const ALLOWED_LESSON_MODES = new Set(['classic', 'story']);
const MAX_STEP_TEXT = 400;
const MAX_ERROR_MSG = 800;
const MAX_FILE_LEN = 240;

function clampNonNegInt(v) {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Validates an inbound `MessageEvent` from the opaque-origin sandbox iframe.
 * Enforces:
 *   1. Exact `ev.source === expectedWindow`, `ev.origin === 'null'`, `ns === SANDBOX_NS`.
 *   2. Exact `channelId === expectedChannelId` (except `boot-ready`).
 *   3. Rate limiting (max 15/sec) for `key-edge` and `error`.
 *   4. Strict allowlists, numeric clamping, and string length caps.
 */
export function validateSandboxMessage(ev, {
  expectedWindow,
  expectedChannelId,
  allowedRefs = null,
  rateState = null,
  now = Date.now(),
} = {}) {
  if (!expectedWindow || ev?.source !== expectedWindow) return { ok: false, reason: 'bad-source' };
  if (ev?.origin !== 'null') return { ok: false, reason: 'bad-origin' };
  const data = ev?.data;
  if (!data || typeof data !== 'object' || data.ns !== SANDBOX_NS) return { ok: false, reason: 'bad-ns' };

  const type = data.type;
  if (typeof type !== 'string') return { ok: false, reason: 'bad-type' };

  if (type === 'boot-ready') {
    if (data.protocol !== SANDBOX_NS) return { ok: false, reason: 'bad-protocol' };
    return { ok: true, type, payload: { protocol: SANDBOX_NS } };
  }

  if (!expectedChannelId || data.channelId !== expectedChannelId) {
    return { ok: false, reason: 'bad-channel' };
  }

  // Token-bucket rate limit for noisy channels (key-edge, error)
  if ((type === 'key-edge' || type === 'error') && rateState) {
    const elapsedSec = Math.max(0, (now - rateState.lastRefill) / 1000);
    rateState.tokens = Math.min(RATE_LIMIT_PER_SEC, rateState.tokens + elapsedSec * RATE_LIMIT_PER_SEC);
    rateState.lastRefill = now;
    if (rateState.tokens < 1) return { ok: false, reason: 'rate-limited' };
    rateState.tokens -= 1;
  }

  switch (type) {
    case 'stage-ready':
      return { ok: true, type, payload: {} };

    case 'lesson-mode': {
      if (!ALLOWED_LESSON_MODES.has(data.lessonMode)) return { ok: false, reason: 'bad-lesson-mode' };
      return {
        ok: true,
        type,
        payload: {
          lessonMode: data.lessonMode,
          forced: Boolean(data.forced),
          switchable: Boolean(data.switchable),
        },
      };
    }

    case 'fragment-state': {
      let beat = null;
      if (data.beat && typeof data.beat === 'object') {
        const steps = clampNonNegInt(data.beat.steps);
        const step = Math.min(clampNonNegInt(data.beat.step), Math.max(0, steps - 1));
        if (steps > 1) beat = { step, steps };
      }
      return {
        ok: true,
        type,
        payload: {
          seq: clampNonNegInt(data.seq),
          ready: Boolean(data.ready),
          beat,
          done: Boolean(data.done),
        },
      };
    }

    case 'step-ack': {
      let beat = null;
      if (data.beat && typeof data.beat === 'object') {
        const steps = clampNonNegInt(data.beat.steps);
        const step = Math.min(clampNonNegInt(data.beat.step), Math.max(0, steps - 1));
        if (steps > 1) beat = { step, steps };
      }
      const stepText = typeof data.stepText === 'string' ? data.stepText.slice(0, MAX_STEP_TEXT) : '';
      return {
        ok: true,
        type,
        payload: {
          reqId: clampNonNegInt(data.reqId),
          consumed: Boolean(data.consumed),
          beat,
          stepText,
        },
      };
    }

    case 'position': {
      const kind = data.kind === 'test' ? 'test' : 'lesson';
      const ref = typeof data.ref === 'string' ? data.ref : '';
      if (allowedRefs && !allowedRefs.has(ref)) return { ok: false, reason: 'bad-ref' };
      return {
        ok: true,
        type,
        payload: {
          kind,
          ref,
          slideIndex: clampNonNegInt(data.slideIndex),
          beatIndex: clampNonNegInt(data.beatIndex),
          nodeId: typeof data.nodeId === 'string' ? data.nodeId.slice(0, 120) : null,
          detour: Boolean(data.detour),
        },
      };
    }

    case 'fetch-vendor-asset': {
      const relPath = typeof data.relPath === 'string' ? data.relPath : '';
      if (!isAllowedMiniLmPath(relPath)) return { ok: false, reason: 'bad-vendor-path' };
      return {
        ok: true,
        type,
        payload: {
          reqId: clampNonNegInt(data.reqId),
          relPath,
        },
      };
    }

    case 'key-edge': {
      if (!ALLOWED_KEYS.has(data.key)) return { ok: false, reason: 'bad-key' };
      return { ok: true, type, payload: { key: data.key } };
    }

    case 'focus-mode': {
      return { ok: true, type, payload: { focusMode: Boolean(data.focusMode) } };
    }

    case 'error': {
      const phase = typeof data.phase === 'string' ? data.phase.slice(0, 40) : 'runtime';
      const message = typeof data.message === 'string' ? data.message.slice(0, MAX_ERROR_MSG) : 'Unknown error';
      const file = typeof data.file === 'string' ? data.file.slice(0, MAX_FILE_LEN) : '';
      return { ok: true, type, payload: { phase, message, file } };
    }

    default:
      return { ok: false, reason: 'unknown-type' };
  }
}
