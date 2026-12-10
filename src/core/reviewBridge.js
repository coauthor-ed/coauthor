/**
 * reviewBridge.js — #/review postMessage trust gate, MIME lookup, and
 * localStorage-backed slide-pinned review notes + AI feedback export.
 */

const NOTES_PREFIX = 'coauthor:review-notes:v1:';

/**
 * Determines the sole expected postMessage sender window for #/review based on
 * how the view was opened (explicit ?opener=1 handoff vs. embedded iframe).
 * Standalone top-level loads return expectedSource: null and ignore postMessage.
 */
export function resolveExpectedPreviewSource({
  embed = false,
  opener = false,
  selfWin = null,
  topWin = null,
  parentWin = null,
  openerWin = null,
} = {}) {
  const hasParent = Boolean(parentWin && parentWin !== selfWin);
  const inIframe = Boolean(hasParent && (embed || (topWin != null && selfWin !== topWin)));
  const fromOpener = Boolean(opener && openerWin && openerWin !== selfWin);
  return {
    inIframe,
    fromOpener,
    canPopout: hasParent,
    expectedSource: fromOpener ? openerWin : (hasParent ? parentWin : null),
  };
}

/**
 * Evaluates an inbound `coauthor:preview-bundle` postMessage against the
 * #/review trust gate.
 *
 * Security invariant:
 * - Messages from any window other than `expectedSource` are rejected.
 * - Cross-origin or opaque ('null') senders NEVER auto-start, even on
 *   `?opener=1` ("Open Full Screen" from Gemini Canvas or a third-party site);
 *   the user must explicitly click "Start Preview" inside CoAuthor's origin.
 * - Only a provably same-origin opener (non-null origin matching `appOrigin`)
 *   is allowed to auto-start (same-origin pop-out from an already-consented
 *   CoAuthor preview tab).
 */
export function evaluatePreviewMessage({
  eventSource,
  eventOrigin,
  expectedSource,
  fromOpener = false,
  appOrigin = '',
} = {}) {
  if (!expectedSource || eventSource !== expectedSource) {
    return {
      accepted: false,
      autoStart: false,
      isSameOrigin: false,
      reason: 'unexpected-source',
      originDisplay: '',
    };
  }

  const normApp = typeof appOrigin === 'string' && appOrigin && appOrigin !== 'null' ? appOrigin : '';
  const normEvent = typeof eventOrigin === 'string' && eventOrigin && eventOrigin !== 'null' ? eventOrigin : '';
  const isSameOrigin = Boolean(normApp && normEvent && normEvent === normApp);
  const autoStart = Boolean(fromOpener && isSameOrigin);
  const sourceLabel = isSameOrigin
    ? 'CoAuthor Preview'
    : (normEvent
      ? `External preview from ${normEvent}`
      : (fromOpener ? 'External preview (opened tab)' : 'External preview (embedded frame)'));

  return {
    accepted: true,
    autoStart,
    isSameOrigin,
    reason: autoStart ? 'same-origin-opener' : 'confirm-required',
    originDisplay: normEvent || 'sandboxed / opaque origin',
    sourceLabel,
  };
}

const MIME = {
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.csv': 'text/csv; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

export function mimeForPath(relPath) {
  const m = /(\.[a-z0-9]+)$/i.exec(String(relPath || ''));
  return (m && MIME[m[1].toLowerCase()]) || 'application/octet-stream';
}

// ---------- Slide-pinned review notes (localStorage) ----------

function storage() {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
}

export function loadReviewNotes(originalBundleId) {
  const s = storage();
  if (!s || !originalBundleId) return [];
  try {
    const raw = s.getItem(NOTES_PREFIX + originalBundleId);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveReviewNotes(originalBundleId, notes) {
  const s = storage();
  if (!s || !originalBundleId) return;
  try {
    s.setItem(NOTES_PREFIX + originalBundleId, JSON.stringify(notes));
  } catch { /* storage quota/blocked */ }
}

export function formatNotesForAI(bundleTitle, originalBundleId, notes) {
  const open = (notes || []).filter((n) => !n.resolved);
  if (!open.length) return '';

  const lines = [
    `Please apply these review notes to the CoAuthor course "${bundleTitle}" (\`courses/${originalBundleId}/\`), re-run the kit validators, and regenerate the updated Canvas preview:`,
    '',
  ];

  // Group by lesson code/title while preserving order
  const groups = new Map();
  for (const n of open) {
    const key = n.lessonCode ? `${n.lessonCode} — ${n.lessonTitle || n.lessonRef}` : (n.lessonRef || 'General');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(n);
  }

  let idx = 1;
  for (const [group, list] of groups.entries()) {
    lines.push(`### ${group}`);
    for (const n of list) {
      const loc = [];
      if (n.slideIndex != null) loc.push(`Slide ${n.slideIndex + 1}${n.slideCount ? ` of ${n.slideCount}` : ''}`);
      if (n.beat != null && n.beat > 0) loc.push(`Beat ${n.beat + 1}`);
      if (n.category && n.category !== 'General') loc.push(n.category);
      const files = [n.blockRef, n.markdownRef, n.simSrc].filter(Boolean).map((f) => `\`${f}\``);
      const header = loc.length ? `**${loc.join(' · ')}**` : '**Note**';
      const fileBit = files.length ? ` (${files.join(', ')})` : '';
      lines.push(`${idx++}. ${header}${fileBit}: ${n.text}`);
    }
    lines.push('');
  }

  lines.push('After applying these fixes, run the validators (`validate.mjs`, `prose-lint.mjs`, `sim-lint.mjs`, `check-scene.mjs`) and run `node tools/operator/canvas-preview.mjs --bundle ' + originalBundleId + '` to open the refreshed preview in Canvas.');
  return lines.join('\n');
}

export function buildReviewNotesJson(originalBundleId, notes) {
  return JSON.stringify({
    bundleId: originalBundleId,
    exportedAt: new Date().toISOString(),
    notes: (notes || []).map((n, i) => ({
      id: n.id || `n${i + 1}`,
      state: n.resolved ? 'done' : 'accepted',
      kind: 'fix',
      category: n.category || 'General',
      lesson: n.lessonCode || '',
      lessonRef: n.lessonRef || '',
      slide: n.slideIndex != null ? n.slideIndex + 1 : null,
      blockRef: n.blockRef || '',
      markdownRef: n.markdownRef || '',
      simSrc: n.simSrc || '',
      text: n.text || '',
      createdAt: n.createdAt || new Date().toISOString(),
    })),
  }, null, 2);
}
