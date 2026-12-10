/**
 * GeoMapSvg - SVG map helpers for Survey of India maps, Indian monsoon advance/retreat
 * isochrones, and 28-state + 8-UT centroid lookups (promoted from IndiaMapSvg.js,
 * MonsoonLines.js, and IndiaPartyMapScene.js).
 *
 * LEGAL COMPLIANCE: India's boundary comes ONLY from SimGeo.loadLayer('india')
 * (vendor/geo/india-soi.json, Survey of India). Neighbours come ONLY from
 * SimGeo.loadWorld('land') (continent silhouettes, never 'countries'). Every India map
 * renders CREDIT_INDIA ("Boundary of India: Survey of India") via creditSvg(v).
 *
 * Strictly ASCII-only source. Zero hardcoded hex/rgb colours (closed sim-theme.css tokens only).
 *
 *   loadIndia()                              -> Promise<{ d3, land, india, cache }>
 *   indiaView(geo, box, extent)              -> { box, proj, at, d, id, land, india, line }
 *   mapSvg(v, { dry, rx })                   -> opening SVG markup (clipPath + sea + land + India)
 *   mapEnd(v, { rx })                        -> closing </g> + outer panel rim
 *   creditSvg(v, { size, x, foot })          -> mandatory Survey of India credit plate
 *   mapText(x, y, text, o)                   -> haloed SVG text on map
 *   pinSvg(x, y, o)                          -> ringed circular map pin
 *   MONSOON_ADVANCE, MONSOON_RETREAT         -> standard Indian monsoon normal dates (lon/lat)
 *   MONSOON_PLACES                           -> 13 Indian stations with lon/lat & advance/retreat dates
 *   monsoonLinesSvg(v, list, o)              -> smooth SVG isochrones + date tags
 *   monsoonReachedBy(list, ll)               -> earliest isochrone passing [lon, lat] or null
 *   monsoonDateWords(d) / monsoonDateSpan(d) -> readable date strings
 *   INDIA_STATE_CENTROIDS                    -> 28 States + 8 UTs { code, name, lon, lat, kind }
 *   nearestState(v, px, py, o)               -> closest centroid within maxDist px
 */
import { SimGeo } from 'simulations/base/SimGeo.js';
import { esc } from 'simulations/base/SimUi.js';
import { CREDIT_INDIA } from './GeoMap.js';
import { lookOf } from './lookProfile.js';

export { CREDIT_INDIA };
export const CREDIT = CREDIT_INDIA;
export const INDIA_EXTENT = [[65.5, 3.4], [100.5, 37.6]];

const SEA = 'var(--sim-sea-shallow)';
const SAND = 'var(--sim-strata-1)';
const SAND_DARK = 'color-mix(in oklab, var(--sim-strata-1) 58%, var(--sim-strata-3))';
const GRASS = 'var(--sim-elev-low)';
const INK = 'color-mix(in oklab, var(--sim-strata-6) 70%, black)';
const CLOUD = 'var(--sim-elev-peak)';

const n1 = (v) => Math.round(v * 10) / 10;

// -- Survey of India SVG map projection & framing --------------------------------

/** Load d3, world 'land' (no country borders), and official Survey of India 'india' layer. */
export async function loadIndia() {
  const [d3, land, india] = await Promise.all([
    SimGeo.d3(),
    SimGeo.loadWorld('land'),
    SimGeo.loadLayer('india'),
  ]);
  return { d3, land, india, cache: new Map() };
}

/** Build or reuse a fitted Mercator SVG projection for India in box { x, y, w, h }. */
export function indiaView(geo, box, extent = INDIA_EXTENT) {
  const key = `${box.x},${box.y},${box.w},${box.h},${extent}`;
  const hit = geo.cache?.get(key);
  if (hit) return hit;
  const [[x0, y0], [x1, y1]] = extent;
  const proj = geo.d3.geoMercator();
  proj.fitExtent(
    [[box.x, box.y], [box.x + box.w, box.y + box.h]],
    { type: 'MultiPoint', coordinates: [[x0, y0], [x1, y1], [x0, y1], [x1, y0]] },
  );
  const path = geo.d3.geoPath(proj);
  const d = (g) => (path(g) || '').replace(/(\.\d)\d+/g, '$1');
  const at = (ll) => proj(ll);
  const v = {
    box,
    proj,
    at,
    d,
    id: `gm${Math.round(box.x)}_${Math.round(box.y)}_${Math.round(box.w)}x${Math.round(box.h)}`,
    land: d(geo.land),
    india: d(geo.india),
    line(pts) {
      if (!pts?.length) return '';
      const p = pts.map(at).filter(Boolean);
      if (!p.length) return '';
      if (p.length === 1) return `M${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)}`;
      let s = `M${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)}`;
      for (let i = 1; i < p.length - 1; i++) {
        const mx = (p[i][0] + p[i + 1][0]) / 2;
        const my = (p[i][1] + p[i + 1][1]) / 2;
        s += `Q${p[i][0].toFixed(1)} ${p[i][1].toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
      }
      const e = p[p.length - 1];
      return `${s}L${e[0].toFixed(1)} ${e[1].toFixed(1)}`;
    },
  };
  geo.cache?.set(key, v);
  return v;
}

/** Open the clipped SVG map panel: sea, plain neighbour land, and Survey of India outline. Close with mapEnd(v). */
export function mapSvg(v, o = {}) {
  const b = v.box;
  const rx = Math.round((o.rx ?? 16) * lookOf().radius);
  const landFill = o.landFill ?? `color-mix(in oklab, ${SAND} 70%, var(--sim-bg-surface))`;
  const indiaFill = o.indiaFill ?? `color-mix(in oklab, ${GRASS} ${o.dry ? 14 : 34}%, ${SAND})`;
  return `<defs><clipPath id="${v.id}"><rect x="${n1(b.x)}" y="${n1(b.y)}" width="${n1(b.w)}" height="${n1(b.h)}" rx="${rx}"/></clipPath></defs>`
    + `<g clip-path="url(#${v.id})">`
    + `<rect x="${n1(b.x)}" y="${n1(b.y)}" width="${n1(b.w)}" height="${n1(b.h)}" style="fill:${o.seaFill ?? SEA}"/>`
    + `<path d="${v.land}" style="fill:${landFill};stroke:${SAND_DARK};stroke-width:1.4"/>`
    + `<path d="${v.india}" style="fill:${indiaFill};stroke:${o.indiaStroke ?? INK};stroke-width:${o.indiaStrokeWidth ?? 2};stroke-linejoin:round"/>`;
}

/** Close the clipped map group opened by mapSvg(v) and draw the outer rim. */
export function mapEnd(v, o = {}) {
  const b = v.box;
  const L = lookOf();
  const rx = Math.round((o.rx ?? 16) * L.radius);
  const sw = n1((o.strokeWidth ?? 3) * Math.max(0.5, L.rim));
  return `</g><rect x="${n1(b.x)}" y="${n1(b.y)}" width="${n1(b.w)}" height="${n1(b.h)}" rx="${rx}" style="fill:none;stroke:var(--sim-stroke);stroke-width:${sw}"/>`;
}

/** Mandatory Survey of India credit plate at the bottom-right foot of the map box. */
export function creditSvg(v, o = {}) {
  const b = v.box;
  const size = Math.max(14, o.size ?? 14);
  const w = Math.round(CREDIT_INDIA.length * size * 0.54) + 16;
  const h = Math.round(size * 1.58);
  const x = (o.x ?? b.x + b.w - 6) - w;
  const y = b.y + b.h - h - (o.foot ?? 6);
  const rx = Math.round(7 * lookOf().radius);
  return `<g><rect x="${n1(x)}" y="${n1(y)}" width="${w}" height="${h}" rx="${rx}" style="fill:${CLOUD};opacity:0.92"/>`
    + `<text x="${n1(x + w / 2)}" y="${n1(y + h * 0.72)}" text-anchor="middle" style="font:700 ${size}px var(--sim-font);fill:${INK}">${esc(CREDIT_INDIA)}</text></g>`;
}

/** Haloed SVG text placed on the map (readable on both sea and land). */
export function mapText(x, y, s, o = {}) {
  const ink = o.ink ?? INK;
  const halo = o.halo ?? CLOUD;
  const op = o.opacity != null ? `;opacity:${o.opacity}` : '';
  return `<text x="${n1(x)}" y="${n1(y)}" text-anchor="${o.anchor ?? 'middle'}" style="font:${o.weight ?? 700} ${o.size ?? 14}px var(--sim-font-display, var(--sim-font));fill:${ink};paint-order:stroke;stroke:${halo};stroke-width:${o.haloWidth ?? 3.5};stroke-linejoin:round${op}">${esc(s)}</text>`;
}

/** Circular map pin with a crisp halo rim. */
export function pinSvg(x, y, o = {}) {
  const c = o.c ?? o.col ?? 'var(--sim-accent)';
  const r = o.r ?? 5;
  const hit = o.hit ? ` data-hit="${esc(o.hit)}"` : '';
  return `<circle${hit} cx="${n1(x)}" cy="${n1(y)}" r="${n1(r)}" style="fill:${c};stroke:${o.rim ?? CLOUD};stroke-width:${o.strokeWidth ?? 2.5}"/>`;
}

// -- Indian Monsoon Isochrones (Advancing & Retreating) --------------------------

export const MONSOON_ADVANCE = [
  { date: '22 May', day: 0, line: [[85.15, 7.18], [86.45, 8.51], [88.04, 9.66], [90.51, 11.47], [92.89, 12.94], [94.65, 14], [96.07, 14.69], [97.41, 15.21], [98.49, 15.54]] },
  { date: '26 May', day: 4, line: [[79.92, 7.23], [81.39, 8.72], [82.73, 10.07], [83.88, 11.2], [84.92, 11.84], [86.69, 12.41], [88.16, 12.67], [89.8, 13.12], [90.9, 13.72], [92.34, 15.14], [93.81, 16.41], [95.57, 17.63], [96.71, 18.47], [98.71, 19.82]] },
  { date: '1 June', day: 10, line: [[74.87, 10.17], [76.63, 10.44], [77.73, 10.72], [79.28, 11.26], [80.46, 11.56], [83.45, 12.5], [85.88, 13.04], [87.71, 13.66], [89.57, 14.69], [91.31, 16.32], [92.69, 17.94], [93.8, 19.48], [94.94, 20.72]] },
  { date: '5 June', day: 14, line: [[73.61, 14.61], [74.32, 15.01], [75, 15.2], [75.7, 15.29], [76.54, 15.2], [77.31, 14.86], [78.54, 14.45], [79.51, 14.23], [80.21, 14.2], [81.33, 14.2], [83.27, 14.32], [85.26, 14.61], [86.77, 15.19], [88.28, 16.1], [89.26, 17.25], [89.86, 18.4], [90.39, 20.18], [90.5, 22.46], [90.5, 23.84], [90.31, 25.6], [89.9, 27.3], [89.62, 28.07], [89.16, 28.89], [88.93, 29.37], [88.65, 29.81]] },
  { date: '10 June', day: 19, line: [[72.33, 17.48], [72.86, 17.83], [73.4, 18.18], [73.86, 18.5], [74.42, 18.71], [75.36, 18.73], [76.4, 18.66], [77.18, 18.48], [77.76, 18.2], [78.59, 17.81], [79.9, 17.28], [80.69, 17.07], [81.81, 16.91], [82.66, 16.93], [83.72, 17], [84.89, 17.16], [86.05, 17.58], [87.21, 18.45], [87.92, 19.23], [88.55, 20.47], [88.79, 21.55], [89, 22.64], [88.98, 23.27], [88.91, 24.33], [88.81, 25.12], [88.62, 25.74], [88.37, 26.46], [87.89, 27.36], [87.35, 28.29], [86.82, 29.14], [86.34, 29.82]] },
  { date: '15 June', day: 24, line: [[71.36, 18.85], [72.28, 19.61], [72.95, 20.03], [73.53, 20.28], [74.03, 20.57], [74.95, 21.01], [75.89, 21.26], [76.64, 21.29], [78.02, 21.14], [79.48, 21.1], [80.79, 21.14], [83.29, 21.1], [83.97, 21.26], [84.68, 21.64], [85.08, 22.08], [85.45, 22.64], [85.86, 23.26], [86.16, 23.85], [86.23, 24.47], [85.99, 25.55], [85.62, 26.64], [84.85, 28.08], [83.43, 31.06], [82.24, 33.21]] },
  { date: '20 June', day: 29, line: [[70.23, 20.59], [71.6, 21.33], [72.76, 22.05], [73.37, 22.42], [73.79, 22.55], [74.44, 22.73], [76.53, 23.08], [78.64, 23.56], [79.59, 23.74], [80.87, 23.88], [81.96, 23.83], [82.6, 23.81], [83.05, 24.06], [83.59, 24.63], [83.8, 24.92], [83.82, 25.17], [83.67, 25.46], [83.29, 25.95], [82.51, 26.71], [81.32, 27.69], [80.3, 28.49], [79.85, 29.03], [79.29, 29.7], [78.97, 30.3], [78.85, 30.86], [78.85, 31.41], [79.03, 32.05], [79.29, 32.35], [79.57, 32.59]] },
  { date: '25 June', day: 34, line: [[69.13, 21.12], [70.38, 21.71], [71.81, 22.43], [72.83, 23.07], [73.89, 23.56], [75.16, 24.18], [75.77, 24.42], [76.93, 24.83], [77.79, 25.05], [78.48, 25.26], [79.46, 25.88], [80.01, 26.38], [80.16, 26.69], [80.2, 27.07], [80.03, 27.49], [79.38, 28.18], [78.5, 29.25], [77.58, 30.26], [76.85, 31.11], [75.91, 32.1], [75.48, 32.67], [75.3, 33.03], [75.17, 33.53], [75.3, 33.9], [75.72, 34.21], [77.17, 35], [77.93, 35.28], [79.11, 35.6], [80.28, 35.91]] },
  { date: '30 June', day: 39, line: [[68.17, 22.88], [69.71, 23.44], [70.74, 23.97], [72.35, 24.7], [73.32, 25.05], [74.38, 25.37], [75.45, 25.78], [76.09, 26.19], [76.73, 26.73], [76.96, 27.22], [76.93, 28.11], [76.54, 28.91], [75.51, 30.33], [75.22, 30.78], [74.77, 31.33], [73.87, 32.37], [72.45, 33.91], [71.77, 34.71]] },
  { date: '5 July', day: 44, line: [[67.62, 24.17], [68.75, 24.27], [69.96, 24.68], [70.53, 25.03], [71.43, 25.51], [72.38, 26.02], [73.1, 26.49], [73.59, 27.16], [73.7, 27.8], [73.55, 28.73], [73.4, 29.69], [72.87, 30.96], [72.19, 32.06], [71.66, 32.73]] },
  { date: '8 July', day: 47, line: [[67.65, 25.61], [68.61, 26.08], [69.54, 26.68], [70.29, 27.14], [70.62, 27.48], [71.03, 28.07], [71.51, 28.82], [71.66, 29.37], [71.66, 30.02], [71.18, 31.04], [70.58, 32.06], [70.18, 32.69]] },
];

export const MONSOON_RETREAT = [
  { date: '17 Sep', day: 0, line: [[68.27, 23.5], [69.33, 23.85], [70.41, 24.38], [71.3, 24.88], [71.42, 24.94], [72.36, 25.63], [73.09, 26.41], [73.8, 27.55], [74.15, 28.27], [74.31, 28.61], [74.52, 29.32], [74.54, 29.37], [74.54, 29.56], [74.54, 29.57], [74.56, 30.5], [74.49, 31.17]] },
  { date: '20 Sep', day: 3, line: [[67.91, 22.09], [70.38, 23.39], [71.98, 24.27], [73.32, 24.9], [74.45, 25.55], [75.1, 26.13], [75.48, 26.75], [75.92, 27.65], [76.1, 28.46], [76.13, 29.23], [76.05, 29.98], [76, 30.53], [75.89, 30.93], [75.43, 31.79], [74.76, 32.77], [74.04, 33.61], [72.39, 35.31]] },
  { date: '25 Sep', day: 8, line: [[69.08, 21.44], [70.45, 21.85], [71.59, 22.42], [73.21, 23.08], [74.29, 23.56], [75.56, 24.19], [76.5, 24.87], [77.52, 25.82], [78.39, 26.93], [79.01, 28.2], [79.26, 29.2], [79.63, 30.9], [80.16, 32.64], [80.34, 33.21]] },
  { date: '30 Sep', day: 13, line: [[69.95, 20.32], [71.53, 20.93], [73.11, 21.49], [75.22, 22.08], [76.32, 22.35], [77.3, 22.7], [78.35, 23.16], [78.85, 23.6], [79.23, 24.15], [79.75, 24.95], [80.13, 25.77], [80.68, 27.3], [81.33, 28.96], [81.71, 30.61], [81.93, 31.43]] },
  { date: '5 Oct', day: 18, line: [[72.61, 18.87], [74.13, 19.34], [75.38, 19.88], [76.38, 20.28], [77.3, 20.5], [78.28, 20.75], [79.89, 21.21], [80.93, 21.63], [82, 22.34], [82.81, 22.8], [83.43, 23.23], [84.28, 23.82], [84.8, 24.25], [85.04, 24.75], [85.23, 25.68], [85.37, 27.31], [85.51, 28.6]] },
  { date: '10 Oct', day: 23, line: [[72.69, 16.24], [75.04, 16.9], [76.66, 17.48], [78.46, 18.28], [80.42, 19.05], [81.44, 19.47], [83.21, 20.26], [84.47, 20.57], [85.84, 21.23], [86.83, 21.81], [87.5, 22.31], [88.25, 23.01], [88.52, 23.56], [88.73, 24.52], [88.85, 25.66], [88.82, 27.14], [88.7, 28.05]] },
  { date: '15 Oct', day: 28, line: [[74.79, 13.15], [75.74, 14.15], [76.37, 14.75], [77.18, 15.33], [78.02, 15.86], [79.07, 16.55], [80.19, 17.1], [81.27, 17.42], [82.82, 17.9], [83.85, 18.15], [84.4, 18.22], [85.46, 18.26], [87.39, 17.93], [89.72, 17.42], [91.65, 16.78], [93.11, 16.4], [94.66, 16.13], [96.25, 16.26], [99.06, 17.47], [100.08, 17.98]] },
];

export const MONSOON_PLACES = {
  thiruvananthapuram: { name: 'Thiruvananthapuram', ll: [76.95, 8.5], advance: { after: '26 May', by: '1 June' }, retreat: null },
  kochi: { name: 'Kochi', ll: [76.27, 9.93], advance: { after: '26 May', by: '1 June' }, retreat: null },
  chennai: { name: 'Chennai', ll: [80.27, 13.08], advance: { after: '1 June', by: '5 June' }, retreat: null },
  bengaluru: { name: 'Bengaluru', ll: [77.6, 12.97], advance: { after: '1 June', by: '5 June' }, retreat: null },
  shillong: { name: 'Shillong', ll: [91.88, 25.57], advance: { after: '1 June', by: '5 June' }, retreat: { after: '10 Oct', by: '15 Oct' } },
  mumbai: { name: 'Mumbai', ll: [72.88, 19.07], advance: { after: '10 June', by: '15 June' }, retreat: { on: '5 Oct' } },
  kolkata: { name: 'Kolkata', ll: [88.36, 22.57], advance: { after: '10 June', by: '15 June' }, retreat: { after: '10 Oct', by: '15 Oct' } },
  nagpur: { name: 'Nagpur', ll: [79.08, 21.15], advance: { on: '15 June' }, retreat: { on: '5 Oct' } },
  patna: { name: 'Patna', ll: [85.14, 25.6], advance: { after: '15 June', by: '20 June' }, retreat: { on: '5 Oct' } },
  lucknow: { name: 'Lucknow', ll: [80.95, 26.85], advance: { after: '20 June', by: '25 June' }, retreat: { after: '30 Sep', by: '5 Oct' } },
  delhi: { name: 'Delhi', ll: [77.2, 28.6], advance: { after: '25 June', by: '30 June' }, retreat: { after: '20 Sep', by: '25 Sep' } },
  jodhpur: { name: 'Jodhpur', ll: [73.02, 26.3], advance: { on: '5 July' }, retreat: { on: '17 Sep' } },
  jaisalmer: { name: 'Jaisalmer', ll: [70.9, 26.9], advance: { after: '5 July', by: '8 July' }, retreat: { before: '17 Sep' } },
};

const inPoly = (x, y, poly) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [a, b] = poly[i], [e, f] = poly[j];
    if ((b > y) !== (f > y) && x < ((e - a) * (y - b)) / (f - b) + a) c = !c;
  }
  return c;
};

/** The earliest entry of MONSOON_ADVANCE or MONSOON_RETREAT whose line has passed [lon, lat], or null. */
export function monsoonReachedBy(list, ll) {
  for (let i = 0; i < list.length; i++) {
    const l = list[i].line, first = l[0], last = l[l.length - 1];
    let poly;
    if (list === MONSOON_RETREAT) poly = [...l, [last[0], 50], [50, 50], [50, first[1]]];
    else if (i < 3) poly = [...l, [120, last[1]], [120, -10], [50, -10], [50, first[1]]];
    else poly = [...l, [last[0], 50], [120, 50], [120, -10], [50, -10], [50, first[1]]];
    if (inPoly(ll[0], ll[1], poly)) return list[i];
  }
  return null;
}

/** A place's monsoon date as plain words: "5 July", or "between 1 June and 5 June". */
export function monsoonDateWords(d) {
  if (!d) return '';
  if (d.on) return d.on;
  return d.before ? `before ${d.before}` : `between ${d.after} and ${d.by}`;
}

/** Short date range: "25-30 June", "26 May to 1 June", or single date. */
export function monsoonDateSpan(d) {
  if (!d) return '';
  if (d.on) return d.on;
  if (d.before) return `before ${d.before}`;
  const [a, ma] = d.after.split(' '), [b, mb] = d.by.split(' ');
  return ma === mb ? `${a}-${b} ${mb}` : `${d.after} to ${d.by}`;
}

const DEFAULT_TAGS = {
  '22 May': { end: 0, dx: 0, dy: 14 },
  '26 May': { end: 0, dx: 0, dy: 14 },
  '1 June': { end: 0, dx: -6, dy: 4, a: 'end' },
  '5 June': { end: 0, dx: -6, dy: 4, a: 'end' },
  '10 June': { end: 1, dx: 0, dy: -5 },
  '15 June': { end: 0, dx: -6, dy: 2, a: 'end' },
  '20 June': { end: 0, dx: -6, dy: 4, a: 'end' },
  '25 June': { end: 1, dx: 0, dy: -5 },
  '30 June': { end: 1, dx: -4, dy: -5 },
  '5 July': { end: 0, dx: -6, dy: 8, a: 'end' },
  '8 July': { end: 0, dx: -4, dy: -3, a: 'end' },
  '17 Sep': { end: 0, dx: -4, dy: 12, a: 'end' },
  '20 Sep': { end: 1, dx: 4, dy: -4, a: 'start' },
  '25 Sep': { end: 1, dx: 6, dy: -4, a: 'start' },
  '30 Sep': { end: 1, dx: 6, dy: -4, a: 'start' },
  '5 Oct': { end: 0, dx: -4, dy: 4, a: 'end' },
  '10 Oct': { end: 0, dx: -4, dy: 4, a: 'end' },
  '15 Oct': { end: 0, dx: -4, dy: 12, a: 'end' },
};

/**
 * Draw Indian monsoon advance or retreat isochrones on an indiaView v.
 * o: { tone, lit (Set | Array of date strings), animate (boolean), labels (true),
 *      width (3), litWidth (4.5), dash (string), maxIndex (number) }
 */
export function monsoonLinesSvg(v, list = MONSOON_ADVANCE, o = {}) {
  const isRetreat = list === MONSOON_RETREAT;
  const col = o.tone ?? (isRetreat ? 'var(--sim-series-8)' : 'var(--sim-series-6)');
  const litSet = o.lit == null ? null : (o.lit instanceof Set ? o.lit : new Set(o.lit));
  const dash = o.dash ?? (isRetreat ? '8 5' : '');
  const showLabels = o.labels !== false;
  const limit = o.maxIndex != null ? Math.min(list.length, o.maxIndex + 1) : list.length;
  let out = '';
  for (let i = 0; i < limit; i++) {
    const entry = list[i];
    const isLit = !litSet || litSet.has(entry.date);
    const dim = litSet && !isLit;
    const sw = litSet && isLit ? (o.litWidth ?? 4.5) : (o.width ?? 3);
    const anim = o.animate
      ? ` class="sv-draw" pathLength="1" style="--len:1;--dur:0.5s;--d:${(0.1 + i * 0.2).toFixed(2)}s;`
      : ' style="';
    const dashCss = dash && !o.animate ? `;stroke-dasharray:${dash}` : '';
    out += `<path d="${v.line(entry.line)}"${anim}fill:none;stroke:${col};stroke-width:${sw};stroke-linecap:round;opacity:${dim ? 0.28 : 1}${dashCss}"/>`;
    if (showLabels) {
      const t = (o.tags ?? DEFAULT_TAGS)[entry.date] ?? { end: 0, dx: 0, dy: -6 };
      const pt = v.at(entry.line[t.end ? entry.line.length - 1 : 0]);
      if (pt) {
        const estW = entry.date.length * 7.2;
        const right = t.a === 'end';
        const tx = right ? Math.max(pt[0] + t.dx, v.box.x + 6 + estW) : Math.min(pt[0] + t.dx, v.box.x + v.box.w - 6 - (t.a === 'start' ? estW : estW / 2));
        const ty = Math.max(v.box.y + 14, Math.min(v.box.y + v.box.h - 26, pt[1] + t.dy));
        out += mapText(tx, ty, entry.date, {
          anchor: t.a ?? 'middle',
          size: litSet && isLit ? 14 : 12.5,
          opacity: dim ? 0.4 : 1,
        });
      }
    }
  }
  return out;
}

// -- 28 Indian States + 8 Union Territories rough centroids (for pins & taps) ----

export const INDIA_STATE_CENTROIDS = [
  // 28 States
  { code: 'AP', name: 'Andhra Pradesh', lon: 79.4, lat: 15.8, kind: 'state' },
  { code: 'AR', name: 'Arunachal Pradesh', lon: 94.5, lat: 27.8, kind: 'state' },
  { code: 'AS', name: 'Assam', lon: 92.5, lat: 26.2, kind: 'state' },
  { code: 'BR', name: 'Bihar', lon: 85.5, lat: 25.4, kind: 'state' },
  { code: 'CG', name: 'Chhattisgarh', lon: 82.2, lat: 21.3, kind: 'state' },
  { code: 'GA', name: 'Goa', lon: 74.0, lat: 15.3, kind: 'state' },
  { code: 'GJ', name: 'Gujarat', lon: 71.5, lat: 22.3, kind: 'state' },
  { code: 'HR', name: 'Haryana', lon: 76.7, lat: 29.4, kind: 'state' },
  { code: 'HP', name: 'Himachal Pradesh', lon: 77.2, lat: 31.8, kind: 'state' },
  { code: 'JH', name: 'Jharkhand', lon: 85.3, lat: 23.6, kind: 'state' },
  { code: 'KA', name: 'Karnataka', lon: 76.0, lat: 15.0, kind: 'state' },
  { code: 'KL', name: 'Kerala', lon: 76.6, lat: 10.3, kind: 'state' },
  { code: 'MP', name: 'Madhya Pradesh', lon: 78.5, lat: 23.5, kind: 'state' },
  { code: 'MH', name: 'Maharashtra', lon: 75.5, lat: 19.5, kind: 'state' },
  { code: 'MN', name: 'Manipur', lon: 93.9, lat: 24.7, kind: 'state' },
  { code: 'ML', name: 'Meghalaya', lon: 91.2, lat: 25.5, kind: 'state' },
  { code: 'MZ', name: 'Mizoram', lon: 92.9, lat: 23.3, kind: 'state' },
  { code: 'NL', name: 'Nagaland', lon: 94.5, lat: 25.9, kind: 'state' },
  { code: 'OD', name: 'Odisha', lon: 84.5, lat: 20.5, kind: 'state' },
  { code: 'PB', name: 'Punjab', lon: 75.3, lat: 30.9, kind: 'state' },
  { code: 'RJ', name: 'Rajasthan', lon: 74.0, lat: 27.0, kind: 'state' },
  { code: 'SK', name: 'Sikkim', lon: 88.5, lat: 27.5, kind: 'state' },
  { code: 'TN', name: 'Tamil Nadu', lon: 78.5, lat: 11.0, kind: 'state' },
  { code: 'TS', name: 'Telangana', lon: 79.0, lat: 18.0, kind: 'state' },
  { code: 'TR', name: 'Tripura', lon: 91.6, lat: 23.7, kind: 'state' },
  { code: 'UP', name: 'Uttar Pradesh', lon: 80.9, lat: 26.8, kind: 'state' },
  { code: 'UK', name: 'Uttarakhand', lon: 78.7, lat: 30.3, kind: 'state' },
  { code: 'WB', name: 'West Bengal', lon: 87.6, lat: 23.3, kind: 'state' },
  // 8 Union Territories
  { code: 'AN', name: 'Andaman and Nicobar Islands', lon: 92.7, lat: 11.7, kind: 'ut' },
  { code: 'CH', name: 'Chandigarh', lon: 76.8, lat: 30.7, kind: 'ut' },
  { code: 'DN', name: 'Dadra and Nagar Haveli and Daman and Diu', lon: 73.0, lat: 20.4, kind: 'ut' },
  { code: 'DL', name: 'Delhi', lon: 77.2, lat: 28.6, kind: 'ut' },
  { code: 'JK', name: 'Jammu and Kashmir', lon: 74.8, lat: 33.8, kind: 'ut' },
  { code: 'LA', name: 'Ladakh', lon: 77.6, lat: 34.2, kind: 'ut' },
  { code: 'LD', name: 'Lakshadweep', lon: 72.6, lat: 10.6, kind: 'ut' },
  { code: 'PY', name: 'Puducherry', lon: 79.8, lat: 11.9, kind: 'ut' },
];

/** Find the nearest Indian state/UT centroid to a stage point (px, py). o: { statesOnly, maxDist (65) }. */
export function nearestState(v, px, py, o = {}) {
  const maxDist = o.maxDist ?? 65;
  const list = o.statesOnly ? INDIA_STATE_CENTROIDS.filter((s) => s.kind === 'state') : INDIA_STATE_CENTROIDS;
  let best = null, bd = maxDist;
  for (const s of list) {
    const q = v.at([s.lon, s.lat]);
    if (!q) continue;
    const d = Math.hypot(q[0] - px, q[1] - py);
    if (d < bd) { bd = d; best = { ...s, x: q[0], y: q[1], dist: d }; }
  }
  return best;
}

