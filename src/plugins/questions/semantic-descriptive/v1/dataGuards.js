/**
 * P-019: shape guards for semantic-descriptive@1/@2 `rubric` and `level3`.
 *
 * Course repos can ship items whose `rubric` or `level3` is an object instead
 * of an array (P-015 bank audit: `{ "en": "..." }` in both). init() used to
 * `.map()` them and throw, which left the item dead behind the error
 * boundary. These guards keep the item alive:
 *  - an array is returned as is (non-object entries dropped);
 *  - a single object that is clearly one entry (a rubric point with
 *    id/accepted, a level3 segment with text/rubricId/eyebrow) becomes a
 *    one-element list;
 *  - anything else is ignored (empty list) with one warning per field via
 *    ErrorReporter. Never throws.
 */
import { ErrorReporter } from 'core/ErrorReporter.js';

const warned = new Set();

function warnOnce(source, questionId, field, message) {
  const key = `${source}|${questionId}|${field}`;
  if (warned.has(key)) return;
  warned.add(key);
  ErrorReporter.reportError(new Error(`${field}: ${message}`),
    { source, phase: 'init-data-guard', questionId, severity: 'warn' });
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function asList(value, field, looksLikeEntry, source, questionId) {
  if (value == null) return [];
  if (Array.isArray(value)) {
    const kept = value.filter(isObj);
    if (kept.length !== value.length) warnOnce(source, questionId, field, 'non-object entries ignored');
    return kept;
  }
  if (isObj(value) && looksLikeEntry(value)) {
    warnOnce(source, questionId, field, 'a single entry, read as a one-item list');
    return [value];
  }
  warnOnce(source, questionId, field, `expected an array, got ${typeof value}; ignored`);
  return [];
}

export function rubricList(value, source, questionId) {
  return asList(value, 'rubric', (v) => 'id' in v || 'accepted' in v, source, questionId);
}

export function level3List(value, source, questionId) {
  return asList(value, 'level3', (v) => 'text' in v || 'rubricId' in v || 'eyebrow' in v, source, questionId);
}

/** Exposed for tests only. */
export function _resetGuardWarnings() { warned.clear(); }
