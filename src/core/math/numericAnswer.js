/**
 * numericAnswer.js - Pure numeric parsing & unit-aware grading for socratic-episode@1 (WP-1).
 * Zero DOM/Lit/IndexedDB imports; runnable directly in Node and browser ESM.
 */

import { convertUnit, unitFamily } from '../metacog/decisionPath.js';

export const EPS = 1e-9;

const DECIMAL_SCI_RE = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
const FRACTION_RE = /^[+-]?\d+\s*\/\s*\d+$/;

/**
 * Deterministically parse a decimal, integer, scientific notation, or simple fraction (a/b).
 * @param {string|number} raw
 * @returns {{ ok: true, value: number } | { ok: false, reason: 'empty'|'unfinished'|'zero-den'|'invalid', value: null }}
 */
export function parseNumericInput(raw) {
  if (typeof raw === 'number') {
    if (Number.isFinite(raw)) return { ok: true, value: raw };
    return { ok: false, reason: 'invalid', value: null };
  }
  const s = String(raw ?? '').trim();
  if (!s) return { ok: false, reason: 'empty', value: null };
  if (s === '-' || s === '+' || s === '.' || s === '-.' || s === '+.') {
    return { ok: false, reason: 'unfinished', value: null };
  }
  if (s.includes('/')) {
    if (/\/\s*$/.test(s) || /^[+-]?\s*\//.test(s)) {
      return { ok: false, reason: 'unfinished', value: null };
    }
    if (!FRACTION_RE.test(s)) return { ok: false, reason: 'invalid', value: null };
    const [topRaw, denRaw] = s.split('/');
    const top = Number(topRaw.trim());
    const den = Number(denRaw.trim());
    if (!Number.isFinite(top) || !Number.isFinite(den)) {
      return { ok: false, reason: 'invalid', value: null };
    }
    if (den === 0) return { ok: false, reason: 'zero-den', value: null };
    return { ok: true, value: top / den };
  }
  if (!DECIMAL_SCI_RE.test(s)) return { ok: false, reason: 'invalid', value: null };
  const value = Number(s);
  if (!Number.isFinite(value)) return { ok: false, reason: 'invalid', value: null };
  return { ok: true, value };
}

/**
 * Grade a numeric response against an authored numeric node specification.
 *
 * @param {{ answer: number, tolerance?: number, units?: string[], wrongValues?: Array<{ value: number, tolerance?: number, tol?: number, misconception?: string, feedback?: any }> }} spec
 * @param {string|number} rawInput
 * @param {string|null} [selectedUnit=null]
 * @returns {{ valid: boolean, reason?: string, numericValue: number|null, convertedValue: number|null, outcome: 'correct'|'incorrect', matchedWrongValue: object|null }}
 */
export function gradeNumeric(spec, rawInput, selectedUnit = null) {
  const parsed = parseNumericInput(rawInput);
  if (!parsed.ok) {
    return {
      valid: false,
      reason: parsed.reason,
      numericValue: null,
      convertedValue: null,
      outcome: 'incorrect',
      matchedWrongValue: null,
    };
  }

  const numericValue = parsed.value;
  const tol = typeof spec?.tolerance === 'number' && spec.tolerance >= 0 ? spec.tolerance : 0;
  const units = Array.isArray(spec?.units) ? spec.units.filter((u) => typeof u === 'string' && u) : [];

  let convertedValue = numericValue;
  let unitMismatch = false;
  if (units.length > 0 && selectedUnit != null && selectedUnit !== '') {
    const baseUnit = units[0];
    if (selectedUnit === baseUnit) {
      convertedValue = numericValue;
    } else if (unitFamily(selectedUnit) && unitFamily(selectedUnit) === unitFamily(baseUnit)) {
      convertedValue = convertUnit(numericValue, selectedUnit, baseUnit);
    } else {
      convertedValue = null;
      unitMismatch = true;
    }
  }

  if (!unitMismatch && convertedValue !== null && typeof spec?.answer === 'number' && Number.isFinite(spec.answer)) {
    if (Math.abs(convertedValue - spec.answer) <= tol + EPS) {
      return {
        valid: true,
        numericValue,
        convertedValue,
        outcome: 'correct',
        matchedWrongValue: null,
      };
    }
  }

  let matchedWrongValue = null;
  const wrongList = Array.isArray(spec?.wrongValues) ? spec.wrongValues : [];
  const checkVal = convertedValue !== null ? convertedValue : numericValue;
  for (const w of wrongList) {
    if (!w || typeof w.value !== 'number' || !Number.isFinite(w.value)) continue;
    const wTol = typeof w.tolerance === 'number' ? w.tolerance : (typeof w.tol === 'number' ? w.tol : tol);
    if (Math.abs(checkVal - w.value) <= wTol + EPS) {
      matchedWrongValue = w;
      break;
    }
  }

  return {
    valid: true,
    numericValue,
    convertedValue,
    outcome: 'incorrect',
    matchedWrongValue,
  };
}
