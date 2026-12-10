/**
 * SimRemoteSensingSpec - Pure spectral reflectance, True-Color RGB vs Standard
 * FCC (NIR-R-G) channel mapping, NDVI, Whiskbroom vs Pushbroom orbital scanner
 * geometry & GIS thematic layer overlay audit (zero DOM/Canvas, Node-testable,
 * ASCII-only).
 *
 * Exports:
 * - SPECTRAL_BANDS
 * - SPECTRAL_SIGNATURES
 * - computeNdvi(nir, red)
 * - bandCompositeSpec(params)
 * - scannerSpec(params)
 * - gisStackSpec(params)
 * - remoteSensingSpec(kind, params)
 */

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export const SPECTRAL_BANDS = [
  { id: 'blue', label: 'Blue', short: 'B', um: 0.48 },
  { id: 'green', label: 'Green', short: 'G', um: 0.56 },
  { id: 'red', label: 'Red', short: 'R', um: 0.66 },
  { id: 'nir', label: 'NIR', short: 'NIR', um: 0.84 },
];

export const SPECTRAL_SIGNATURES = {
  vegetation: {
    id: 'vegetation',
    label: 'Dense Forest',
    shortLabel: 'Forest',
    bands: { blue: 0.05, green: 0.14, red: 0.06, nir: 0.74 },
    rgbColor: 'Deep Green',
    fccColor: 'Crimson Red',
    reason: 'Chlorophyll absorbs Red; leaf mesophyll reflects ~74% NIR.',
  },
  water: {
    id: 'water',
    label: 'Clear River',
    shortLabel: 'River',
    bands: { blue: 0.10, green: 0.08, red: 0.04, nir: 0.01 },
    rgbColor: 'Clear Blue',
    fccColor: 'Dark Black',
    reason: 'Clear water absorbs almost all NIR energy (1% reflectance).',
  },
  soil: {
    id: 'soil',
    label: 'Dry Soil',
    shortLabel: 'Dry Soil',
    bands: { blue: 0.14, green: 0.22, red: 0.30, nir: 0.38 },
    rgbColor: 'Warm Ochre',
    fccColor: 'Pale Buff-Tan',
    reason: 'Bare dry soil rises steadily from Blue through Red into NIR.',
  },
  urban: {
    id: 'urban',
    label: 'Urban Concrete',
    shortLabel: 'Urban',
    bands: { blue: 0.26, green: 0.28, red: 0.29, nir: 0.31 },
    rgbColor: 'Neutral Grey',
    fccColor: 'Cyan-Grey',
    reason: 'Roofs and tarmac reflect evenly across Green, Red and NIR.',
  },
};

export const SIGNATURE_ORDER = ['vegetation', 'water', 'soil', 'urban'];

/** Exact Normalized Difference Vegetation Index: (NIR - R) / (NIR + R). */
export function computeNdvi(nir, red) {
  const n = Number(nir) || 0;
  const r = Number(red) || 0;
  const denom = n + r;
  if (denom <= 1e-6) return 0;
  return +clamp((n - r) / denom, -1, 1).toFixed(2);
}

/**
 * Beat 0: True-Color RGB [R,G,B] vs Standard False-Color Composite FCC [NIR,R,G]
 * + live NDVI & Spectral Reflectance Curves.
 */
export function bandCompositeSpec(params = {}) {
  const mode = ['split', 'rgb', 'fcc', 'ndvi'].includes(params.mode) ? params.mode : 'rgb';
  const wipeFrac = clamp(Number(params.wipeFrac ?? 0.44), 0.08, 0.92);
  const selectedClass = SPECTRAL_SIGNATURES[params.selectedClass]
    ? params.selectedClass
    : 'vegetation';

  const channels =
    mode === 'split'
      ? { displayR: 'R | NIR', displayG: 'G | Red', displayB: 'B | Grn', label: 'Live Split Wipe (RGB | FCC)' }
      : mode === 'fcc'
        ? { displayR: 'NIR', displayG: 'Red', displayB: 'Green', label: 'Standard FCC (NIR-R-G)' }
        : mode === 'ndvi'
          ? { displayR: 'NDVI', displayG: 'NDVI', displayB: 'NDVI', label: 'NDVI Health Index' }
          : { displayR: 'Red', displayG: 'Green', displayB: 'Blue', label: 'True Color (R-G-B)' };

  const classes = SIGNATURE_ORDER.map((id) => {
    const sig = SPECTRAL_SIGNATURES[id];
    const b = sig.bands;
    const ndvi = computeNdvi(b.nir, b.red);
    const mapped =
      mode === 'fcc' || mode === 'split'
        ? { r: b.nir, g: b.red, b: b.green }
        : { r: b.red, g: b.green, b: b.blue };
    return {
      ...sig,
      ndvi,
      mapped,
      appearance:
        mode === 'fcc'
          ? sig.fccColor
          : mode === 'split'
            ? `${sig.fccColor} (FCC)`
            : mode === 'ndvi'
              ? `NDVI ${ndvi >= 0 ? '+' : ''}${ndvi}`
              : sig.rgbColor,
    };
  });

  const selected = classes.find((cl) => cl.id === selectedClass) || classes[0];

  return {
    kind: 'band-composite',
    mode,
    wipeFrac,
    isSplit: mode === 'split',
    isFcc: mode === 'fcc',
    isNdvi: mode === 'ndvi',
    channels,
    selectedClass,
    selected,
    classes,
    bands: SPECTRAL_BANDS,
  };
}

/**
 * Beat 1: Whiskbroom (oscillating mirror) vs Pushbroom (linear CCD array) orbital scanner.
 */
export function scannerSpec(params = {}) {
  const scannerType = params.scannerType === 'pushbroom' ? 'pushbroom' : 'whiskbroom';
  const isPushbroom = scannerType === 'pushbroom';
  const altitudeKm = clamp(Math.round(Number(params.altitudeKm ?? 705)), 400, 950);
  const swathKm = clamp(Math.round(Number(params.swathKm ?? 185)), 60, 300);

  return {
    kind: 'scanner',
    scannerType,
    isPushbroom,
    title: isPushbroom ? 'Pushbroom (Along-Track Linear CCD)' : 'Whiskbroom (Across-Track Mirror)',
    altitudeKm,
    swathKm,
    ifovM: isPushbroom ? 23.5 : 30,
    detectors: isPushbroom ? 6000 : 16,
    dwellUs: isPushbroom ? 3600 : 9.6,
    dwellNorm: isPushbroom ? 0.96 : 0.14,
    snrNorm: isPushbroom ? 0.94 : 0.26,
    movingMirror: !isPushbroom,
    snrLabel: isPushbroom ? 'High SNR (Long Dwell)' : 'Short Dwell / Mechanical Mirror',
    missions: isPushbroom ? 'IRS LISS-III, SPOT, Sentinel-2' : 'Landsat MSS, TM, ETM+',
    mechanismNote: isPushbroom
      ? 'Full-width CCD bar captures an entire cross-track row simultaneously.'
      : 'Oscillating mirror sweeps one IFOV spot back and forth across swath.',
  };
}

/**
 * Beat 2: GIS Multi-Layer Thematic Overlay Stack & Suitability Audit.
 */
const GIS_LAYER_DEFS = [
  {
    id: 'dem',
    label: 'Elevation DEM',
    shortLabel: 'DEM',
    dataModel: 'Raster Grid',
    note: 'Continuous terrain height & slope cells',
  },
  {
    id: 'drainage',
    label: 'River Drainage',
    shortLabel: 'Rivers',
    dataModel: 'Vector Line',
    note: 'Streams & flood-buffer corridors',
  },
  {
    id: 'roads',
    label: 'Road Network',
    shortLabel: 'Roads',
    dataModel: 'Vector Line',
    note: 'Highway access & transport links',
  },
  {
    id: 'landcover',
    label: 'Land Cover',
    shortLabel: 'Land Cover',
    dataModel: 'Raster / Poly',
    note: 'Forest reserves vs buildable open land',
  },
];

export function gisStackSpec(params = {}) {
  const raw = params.layers || {};
  const layers = {
    dem: raw.dem !== undefined ? Boolean(raw.dem) : true,
    drainage: raw.drainage !== undefined ? Boolean(raw.drainage) : true,
    roads: raw.roads !== undefined ? Boolean(raw.roads) : true,
    landcover: raw.landcover !== undefined ? Boolean(raw.landcover) : false,
  };
  const collapsed = Boolean(params.collapsed);

  const layerList = GIS_LAYER_DEFS.map((def) => ({
    ...def,
    active: layers[def.id],
  }));

  const activeCount = layerList.filter((l) => l.active).length;
  const allActive = activeCount === layerList.length;
  const isCompositeComplete = allActive && collapsed;

  let verdict = 'Toggle all 4 layers to complete spatial overlay.';
  if (allActive && !collapsed) {
    verdict = 'All 4 layers ready! Combine into Composite Map.';
  } else if (isCompositeComplete) {
    verdict = 'Composite GIS Suitability Site Identified!';
  } else if (activeCount >= 3) {
    verdict = `${activeCount}/4 layers active - add remaining layer.`;
  }

  return {
    kind: 'gis-stack',
    layers,
    layerList,
    activeCount,
    totalLayers: layerList.length,
    allActive,
    collapsed,
    isCompositeComplete,
    verdict,
  };
}

/** Unified dispatcher. */
export function remoteSensingSpec(kind, params = {}) {
  if (kind === 'scanner') return scannerSpec(params);
  if (kind === 'gis-stack') return gisStackSpec(params);
  return bandCompositeSpec(params);
}
