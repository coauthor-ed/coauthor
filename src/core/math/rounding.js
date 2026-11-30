/**
 * rounding.js - rounding-aware answers (P-108). Pure, no DOM, no imports.
 *
 * An answer with `dp: n` (an integer 0..10) accepts the exact value AND the
 * value rounded to n decimal places. The learner's typed number is read as
 * written:
 *   - fewer than n places (73.8 for 73.82): not accepted unless it is exact;
 *   - exactly n places: accepted when it equals the exact value rounded to n
 *     places (half away from zero: 2.345 -> 2.35, -2.345 -> -2.35);
 *   - more than n places (73.818): accepted when it rounds to the same n-place
 *     value AND is within one unit of its own last typed place of the exact
 *     value (73.818 passes for 73.8181..., and so does 73.819; 73.8249
 *     does not: it rounds to 73.82 but its extra places are wrong).
 * Used by numeric-value@1 and math-workspace@1 (step-chain final lines,
 * expression parts, slots and table cells).
 */

export const MAX_DP = 10;

/** A usable dp value: a whole number 0..MAX_DP. */
export function validDp(dp) {
  return Number.isInteger(dp) && dp >= 0 && dp <= MAX_DP;
}

/** Round half away from zero to n places, with float slack (1.005 -> 1.01). */
export function roundTo(x, n) {
  const f = 10 ** n;
  const s = Math.sign(x) || 1;
  return (s * Math.round(Math.abs(x) * f + 1e-7)) / f;
}

/**
 * A plain decimal as typed (text or LaTeX): "73.82", "-0.5", "74", "73{,}82"
 * and a unicode minus are read; anything else (fractions, sums, letters) is
 * null. -> { value, places } | null
 */
export function readDecimal(raw) {
  const s = String(raw ?? '')
    .replace(/\\[,;! ]/g, '')
    .replace(/\{,\}/g, '.')
    .replace(/−/g, '-')
    .replace(/\s+/g, '');
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(s) || /^(-?)()\.(\d+)$/.exec(s);
  if (!m) return null;
  const value = Number(s.startsWith('.') || s.startsWith('-.') ? s.replace('.', '0.') : s);
  if (!Number.isFinite(value)) return null;
  return { value, places: m[3] ? m[3].length : 0 };
}

/**
 * Does the typed decimal `raw` count as `exact` given to `dp` places?
 * The exact match itself is the caller's own check; this is only the
 * rounded path. false for a bad dp or a value that is not a plain decimal.
 */
export function dpMatch(raw, exact, dp) {
  if (!validDp(dp) || !Number.isFinite(exact)) return false;
  const d = readDecimal(raw);
  if (!d) return false;
  if (d.places < dp) return false;
  const want = roundTo(exact, dp);
  if (Math.abs(roundTo(d.value, dp) - want) > 1e-9 * Math.max(1, Math.abs(want))) return false;
  if (d.places === dp) return true;
  return Math.abs(d.value - exact) <= 10 ** -d.places + 1e-12;
}

/** Lint: [message] for a dp field that cannot work (undefined dp = no message). */
export function dpErrors(dp, at = 'dp') {
  if (dp === undefined) return [];
  return validDp(dp) ? [] : [`${at} must be a whole number from 0 to ${MAX_DP}, got ${JSON.stringify(dp)}`];
}
