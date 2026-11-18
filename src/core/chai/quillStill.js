// The rest of the cast for the concept sheet: Quill (the app mascot, copied shape for shape from
// coauthor/src/core/quill/quillShapes.js so the new companion is judged beside the real bird),
// and Patang the kite (not chosen). Jugnu the firefly was chosen in round 2 (owner D42) as the
// companion of the weekly walk; its rig lives in js/jugnu.js. Quill and Patang are still art.

let seq = 0;
const uid = (p) => `${p}${++seq}`;

/* ---------- Quill (still pose) ---------- */
export function quillMarkup({ ns = uid('q'), joy = false, shadow = true } = {}) {
  const i = (n) => `${ns}-${n}`;
  return `
<svg class="quill-still" viewBox="0 0 240 300" overflow="visible" aria-hidden="true">
  <defs>
    <linearGradient id="${i('b')}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--quill-body-hi)"/><stop offset=".5" stop-color="var(--quill-body-mid)"/><stop offset="1" stop-color="var(--quill-body-lo)"/></linearGradient>
    <linearGradient id="${i('y')}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--quill-belly)"/><stop offset="1" stop-color="var(--quill-belly-lo)"/></linearGradient>
    <linearGradient id="${i('f')}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--quill-foot)"/><stop offset="1" stop-color="var(--quill-foot-lo)"/></linearGradient>
    <radialGradient id="${i('k')}" cx=".5" cy=".3"><stop offset="0" stop-color="var(--quill-beak)"/><stop offset="1" stop-color="var(--quill-beak-lo)"/></radialGradient>
    <radialGradient id="${i('c')}" cx=".5" cy=".5"><stop offset="0" stop-color="var(--quill-cheek)"/><stop offset="1" stop-color="var(--quill-cheek)" stop-opacity="0"/></radialGradient>
  </defs>
  ${shadow ? '<ellipse cx="120" cy="279" rx="58" ry="7" fill="var(--chai-shadow)"/>' : ''}
  <rect x="86" y="240" width="13" height="20" rx="5" fill="var(--quill-limb)"/><ellipse cx="92.5" cy="266" rx="20" ry="10" fill="url(#${i('f')})"/>
  <rect x="141" y="240" width="13" height="20" rx="5" fill="var(--quill-limb)"/><ellipse cx="147.5" cy="266" rx="20" ry="10" fill="url(#${i('f')})"/>
  <path d="M120 18C172 18 198 64 196 124 194 188 162 252 120 256 78 252 46 188 44 124 42 64 68 18 120 18Z" fill="url(#${i('b')})"/>
  <path d="M82 38C102 22 142 20 162 34 140 28 104 30 82 42Z" fill="var(--quill-belly)" opacity=".18"/>
  <ellipse cx="120" cy="186" rx="48" ry="60" fill="url(#${i('y')})"/>
  <ellipse cx="108" cy="160" rx="10" ry="18" fill="var(--quill-belly)" opacity=".6"/>
  <path d="M52 150Q18 168 28 222 54 218 68 188Z" fill="var(--quill-limb)"/>
  <path d="M188 150Q222 168 212 222 186 218 172 188Z" fill="var(--quill-limb)"/>
  <path d="M64 168Q120 200 176 168L184 192Q120 222 56 192Z" fill="var(--quill-scarf)"/>
  <path d="M74 178v16M96 184v18M120 187v18M144 184v18M166 177v16" stroke="var(--quill-scarf-stripe)" stroke-width="2.4" stroke-linecap="round"/>
  <path d="M64 168Q120 200 176 168" stroke="var(--quill-scarf-lo)" stroke-width="2" fill="none" opacity=".4"/>
  <path d="M168 182l22 10q13 30-8 46-6-18-21-36z" fill="var(--quill-scarf-tail)"/>
  <circle cx="74" cy="130" r="18" fill="url(#${i('c')})"/><circle cx="166" cy="130" r="18" fill="url(#${i('c')})"/>
  <path d="M104 80Q100 78 96 80 88 82 80 84 88 80 96 78 102 76 104 80Z" fill="var(--quill-limb)"/>
  <path d="M136 80Q140 78 144 80 152 82 160 84 152 80 144 78 138 76 136 80Z" fill="var(--quill-limb)"/>
  ${joy
    ? '<path d="M84 112Q100 86 116 112M124 112Q140 86 156 112" stroke="var(--quill-iris)" stroke-width="7" stroke-linecap="round" fill="none"/>'
    : `<ellipse cx="100" cy="104" rx="18" ry="20" fill="var(--quill-belly)"/><circle cx="102" cy="108" r="8" fill="var(--quill-iris)"/><circle cx="99" cy="104" r="3" fill="var(--quill-belly)"/>
  <ellipse cx="140" cy="104" rx="18" ry="20" fill="var(--quill-belly)"/><circle cx="138" cy="108" r="8" fill="var(--quill-iris)"/><circle cx="135" cy="104" r="3" fill="var(--quill-belly)"/>`}
  <path d="M101 130Q120 148 139 130 134 154 120 154 106 154 101 130Z" fill="url(#${i('k')})"/>
  <path d="M109 142Q120 150 131 142" stroke="var(--quill-beak-lo)" stroke-width="2.6" fill="none" stroke-linecap="round"/>
  <path d="M110 22q-2-12 6-15-1 9 4 12zM126 21q3-11 12-10-6 6-3 11z" fill="var(--quill-body-hi)"/>
</svg>`;
}

/* ---------- Jugnu the firefly: now a rig of its own (js/jugnu.js), re-exported here ---------- */
