import { html } from 'lit';
import { mathSpan } from './field.js';

/**
 * Short inline text with $...$ math (chip labels, hint strategies, why
 * notes). Text parts go through Lit text bindings (auto-escaped); math parts
 * become MathLive math-span elements. A per-string cache keeps the same
 * element across re-renders, since a math-span renders once on connect.
 * Pass the rendering element as `owner`: the cache is then per owner, so two
 * items on one page with the same text never steal each other's math-span
 * (one DOM node can sit in one place only; the other copy went blank).
 */
const shared = new Map();
const owned = new WeakMap();

export function loc(v) {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  return v.en || '';
}

export function rich(value, key = '', owner = null) {
  const s = loc(value);
  if (!s.includes('$')) return s;
  let cache = shared;
  if (owner && typeof owner === 'object') {
    cache = owned.get(owner);
    if (!cache) { cache = new Map(); owned.set(owner, cache); }
  }
  const parts = s.split(/(\$[^$]+\$)/g).filter(Boolean);
  return html`${parts.map((p, i) => {
    if (p.startsWith('$') && p.endsWith('$') && p.length > 2) {
      const k = `${key}|${i}|${p}`;
      let el = cache.get(k);
      if (!el) {
        el = mathSpan(p.slice(1, -1));
        cache.set(k, el);
        if (cache.size > 400) cache.delete(cache.keys().next().value);
      }
      return el;
    }
    return p;
  })}`;
}
