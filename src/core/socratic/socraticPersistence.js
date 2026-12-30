/**
 * socraticPersistence.js — Bundle pack loader, execution-complete `packHash`,
 * resumable `sessionSnapshots` persistence, durable `calibrationEvents` builders,
 * deferred-foundation queries, and `LessonEngine` remediation config resolver
 * for `socratic-tutor@1`.
 *
 * Pure helpers run directly in Node and plain-HTTP browsers without IndexedDB
 * or WebCrypto; storage calls lazily import `ProgressStore` / `Calibration`
 * (or accept injected test doubles). Zero subject-specific branches.
 */

import { indexPack, resolveFederatedImportPath } from './socraticGraph.js';
import { skillProjection, DEFAULT_REASK_DAYS } from '../metacog/skillMastery.js';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Local calendar day YYYY-MM-DD derived from a Date or ISO/epoch timestamp. */
export function toLocalDay(now = new Date()) {
  const d = now instanceof Date ? now : new Date(now);
  const p2 = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
}

export function createSessionRunId(now = new Date()) {
  const ms = now instanceof Date ? now.getTime() : Number(now) || Date.now();
  return `socrun_${ms.toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

// ---------------------------------------------------------------- Canonical JSON & Pure-JS SHA-256

function canonicalize(value) {
  if (value === null || value === undefined || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(canonicalize);
  const out = {};
  for (const k of Object.keys(value).sort()) {
    if (value[k] !== undefined) out[k] = canonicalize(value[k]);
  }
  return out;
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function utf8Bytes(str) {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str);
  const out = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
      const c2 = str.charCodeAt(++i);
      const cp = 0x10000 + (((c & 0x3ff) << 10) | (c2 & 0x3ff));
      out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else {
      out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
  }
  return new Uint8Array(out);
}

function sha256Hex(str) {
  const bytes = utf8Bytes(str);
  const bitLen = bytes.length * 8;
  const padLen = ((bytes.length + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(padLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(padLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(padLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let off = 0; off < padLen; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
      const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0; let b = h1; let c = h2; let d = h3;
    let e = h4; let f = h5; let g = h6; let h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7].map((x) => x.toString(16).padStart(8, '0')).join('');
}

// ---------------------------------------------------------------- Safe Pack Paths & Bundle Pack Loader

/**
 * Validates that a pack asset path is strictly offline-safe POSIX (no remote
 * URLs, no URI schemes, no backslashes, no `..` traversal segments).
 */
export function assertSafePackPath(rawPath, { allowLeadingSlash = false, label = 'pack path' } = {}) {
  if (typeof rawPath !== 'string' || !rawPath.trim()) {
    throw new Error(`Invalid ${label}: must be a non-empty string.`);
  }
  const p = rawPath.trim();
  if (/^([a-z][a-z0-9+.-]*:)?\/\//i.test(p) || /^[a-z][a-z0-9+.-]*:/i.test(p)) {
    throw new Error(`Unsafe ${label} "${p}": remote URLs and URI schemes are forbidden.`);
  }
  if (p.includes('\\')) {
    throw new Error(`Unsafe ${label} "${p}": backslashes are forbidden; use POSIX "/".`);
  }
  if (!allowLeadingSlash && p.startsWith('/')) {
    throw new Error(`Unsafe ${label} "${p}": relative bundle path must not start with "/".`);
  }
  const segments = p.split('/');
  if (segments.some((seg) => seg === '..')) {
    throw new Error(`Unsafe ${label} "${p}": ".." path traversal segments are forbidden.`);
  }
  return p;
}

function joinPosix(dir, rel) {
  const cleanRel = assertSafePackPath(rel, { allowLeadingSlash: false, label: 'pack ref' });
  if (!dir) return cleanRel;
  const base = dir.endsWith('/') ? dir : `${dir}/`;
  return `${base}${cleanRel.replace(/^\.\//, '')}`;
}

function dirOf(posixPath) {
  const idx = posixPath.lastIndexOf('/');
  return idx >= 0 ? posixPath.slice(0, idx + 1) : '';
}

async function defaultFetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch Socratic pack asset "${url}": HTTP ${res.status}`);
  return res.json();
}

/**
 * Loads a `socratic-pack@1` bundle (`pack.json` plus relative `refs.skills`,
 * `refs.misconceptions`, `refs.workbenches`, and `refs.cells[]`), rejecting
 * remote URLs and `..` segments.
 *
 * @param {string} packRef Bundle-relative (or same-origin) path to `pack.json`
 * @param {(relPath: string) => (string | object | Promise<string | object>)} [resolveAsset]
 * @param {{ loadJson?: (url: string) => Promise<object>, bundleId?: string | null }} [opts]
 */
export async function loadSocraticPack(packRef, resolveAsset = null, opts = {}) {
  const cleanPackRef = assertSafePackPath(packRef, { allowLeadingSlash: true, label: 'packRef' });
  const packDir = dirOf(cleanPackRef);
  const loadJson = typeof opts.loadJson === 'function' ? opts.loadJson : defaultFetchJson;

  let resolver = resolveAsset;
  if (typeof resolver !== 'function') {
    const { CourseSourceManager } = await import('../CourseSourceManager.js');
    const bundleId = opts.bundleId ?? CourseSourceManager.deriveBundleId(cleanPackRef) ?? null;
    resolver = (relPath) => CourseSourceManager.resolveRef(relPath, bundleId);
  }

  const fetchRel = async (relPath) => {
    const resolved = await resolver(relPath);
    if (resolved && typeof resolved === 'object') return resolved;
    if (typeof resolved !== 'string' || !resolved) {
      throw new Error(`resolveAsset returned empty value for "${relPath}"`);
    }
    return loadJson(resolved);
  };

  const fetchSingleBundle = async (refPath, visiting, loadedMap) => {
    if (loadedMap.has(refPath)) return loadedMap.get(refPath);
    if (visiting.has(refPath)) {
      const chain = [...visiting, refPath].join(' -> ');
      throw new Error(`Circular federated pack import detected: ${chain}`);
    }
    visiting.add(refPath);
    const refDir = dirOf(refPath);
    const manifest = await fetchRel(refPath);
    if (!isObj(manifest) || manifest.type !== 'socratic-pack@1' || !isObj(manifest.refs)) {
      throw new Error(`Invalid socratic-pack@1 manifest at "${refPath}"`);
    }

    const skillsPath = joinPosix(refDir, manifest.refs.skills);
    const misconceptionsPath = joinPosix(refDir, manifest.refs.misconceptions);
    const workbenchesPath = joinPosix(refDir, manifest.refs.workbenches);
    const cellPaths = Array.isArray(manifest.refs.cells)
      ? manifest.refs.cells.map((c) => joinPosix(refDir, c))
      : [];

    const [skills, misconceptions, workbenches, ...cells] = await Promise.all([
      fetchRel(skillsPath),
      fetchRel(misconceptionsPath),
      fetchRel(workbenchesPath),
      ...cellPaths.map((cp) => fetchRel(cp)),
    ]);

    const transitiveImports = [];
    const seenImpRefs = new Set();
    if (Array.isArray(manifest.imports)) {
      for (const impRef of manifest.imports) {
        const resolvedImpRef = resolveFederatedImportPath(refPath, impRef);
        const child = await fetchSingleBundle(resolvedImpRef, visiting, loadedMap);
        for (const grand of (child.importedBundles || [])) {
          if (!seenImpRefs.has(grand.packRef)) {
            seenImpRefs.add(grand.packRef);
            transitiveImports.push(grand);
          }
        }
        if (!seenImpRefs.has(child.packRef)) {
          seenImpRefs.add(child.packRef);
          transitiveImports.push(child);
        }
      }
    }

    visiting.delete(refPath);
    const single = {
      packRef: refPath,
      packDir: refDir,
      manifest,
      skills,
      misconceptions,
      workbenches,
      cells,
      importedBundles: transitiveImports,
    };
    loadedMap.set(refPath, single);
    return single;
  };

  const loaded = await fetchSingleBundle(cleanPackRef, new Set(), new Map());
  const rawBundle = {
    manifest: loaded.manifest,
    skills: loaded.skills,
    misconceptions: loaded.misconceptions,
    workbenches: loaded.workbenches,
    cells: loaded.cells,
    importedBundles: loaded.importedBundles,
  };
  const pack = indexPack(rawBundle);
  const packHash = computePackHash(pack);
  return {
    ...rawBundle,
    pack,
    packHash,
    packDir,
  };
}

// ---------------------------------------------------------------- Execution-Complete packHash

function extractChoiceOptionsForHash(options) {
  if (!Array.isArray(options)) return null;
  return options.map((o) => ({
    id: o?.id ?? null,
    correct: o?.correct === true ? true : (o?.correct === false ? false : null),
    isDontKnow: o?.isDontKnow === true ? true : null,
    misconceptionId: o?.misconceptionId ?? o?.misconception ?? null,
    misconceptionIds: Array.isArray(o?.misconceptionIds) ? [...o.misconceptionIds].sort() : null,
    route: isObj(o?.route) ? canonicalize(o.route) : null,
  }));
}

function extractInteractionForHash(inter) {
  if (!isObj(inter)) return null;
  const out = {
    kind: inter.kind ?? null,
  };
  if (inter.workbenchId != null) out.workbenchId = inter.workbenchId;
  if (inter.presetId != null) out.presetId = inter.presetId;
  if (Array.isArray(inter.requiredObservations)) {
    out.requiredObservations = inter.requiredObservations.map((r) => ({
      controlId: r?.controlId ?? r?.control ?? null,
      value: r?.value != null ? String(r.value) : null,
      mode: r?.mode ?? 'ever',
    }));
  }
  if (inter.correctOptionId != null) out.correctOptionId = inter.correctOptionId;
  if (Array.isArray(inter.correctOptionIds)) out.correctOptionIds = [...inter.correctOptionIds].sort();
  if (Array.isArray(inter.options)) out.options = extractChoiceOptionsForHash(inter.options);
  if (Array.isArray(inter.items)) out.items = inter.items.map((it) => ({ id: it?.id ?? null }));
  if (Array.isArray(inter.correctOrder)) out.correctOrder = [...inter.correctOrder];
  if (typeof inter.answer === 'number') out.answer = inter.answer;
  if (typeof inter.tolerance === 'number') out.tolerance = inter.tolerance;
  if (Array.isArray(inter.units)) out.units = [...inter.units];
  if (Array.isArray(inter.wrongValues)) {
    out.wrongValues = inter.wrongValues.map((w) => ({
      value: typeof w?.value === 'number' ? w.value : null,
      tolerance: typeof w?.tolerance === 'number' ? w.tolerance : (typeof w?.tol === 'number' ? w.tol : 0),
      misconceptionId: w?.misconceptionId ?? w?.misconception ?? null,
    }));
  }
  if (Array.isArray(inter.scale)) out.scale = [...inter.scale];
  if (Array.isArray(inter.appliesTo)) out.appliesTo = [...inter.appliesTo].sort();

  // Formal builder structural mappings (excludes display labels & clause prose)
  if (Array.isArray(inter.mappings)) {
    out.mappings = inter.mappings.map((m) => ({
      sourcePointId: m?.sourcePointId ?? null,
      acceptedClauseIds: Array.isArray(m?.acceptedClauses)
        ? m.acceptedClauses.map((c) => c?.id ?? null)
        : [],
    }));
  }

  // semantic-socratic@1 itemSpec execution fields (excludes prompt / probe / label prose)
  if (isObj(inter.itemSpec)) {
    const sp = inter.itemSpec;
    out.itemSpec = {
      id: sp.id ?? null,
      answerMode: sp.answerMode ?? null,
      thresholds: isObj(sp.thresholds) ? canonicalize(sp.thresholds) : null,
      mathAliases: isObj(sp.mathAliases) ? canonicalize(sp.mathAliases) : null,
      rubric: Array.isArray(sp.rubric)
        ? sp.rubric.map((r) => ({
            id: r?.id ?? null,
            required: r?.required !== false,
            accepted: Array.isArray(r?.accepted) ? [...r.accepted] : (r?.accepted ? [r.accepted] : []),
            expectedMath: r?.expectedMath ?? null,
            guards: isObj(r?.guards) ? canonicalize(r.guards) : null,
            onGuardFailMisconceptionId: r?.onGuardFailMisconceptionId ?? null,
          }))
        : [],
      misconceptionRubric: Array.isArray(sp.misconceptionRubric)
        ? sp.misconceptionRubric.map((m) => ({
            misconceptionId: m?.misconceptionId ?? null,
            competesWith: Array.isArray(m?.competesWith) ? [...m.competesWith].sort() : [],
            anchors: Array.isArray(m?.anchors) ? [...m.anchors] : (m?.anchors ? [m.anchors] : []),
            faultMath: m?.faultMath ?? null,
            guards: isObj(m?.guards) ? canonicalize(m.guards) : null,
          }))
        : [],
      formalOverlay: isObj(sp.formalOverlay)
        ? {
            formatChecks: Array.isArray(sp.formalOverlay.formatChecks)
              ? sp.formalOverlay.formatChecks.map((fc) => ({
                  id: fc?.id ?? null,
                  pattern: fc?.pattern ?? null,
                  flags: fc?.flags ?? null,
                  weight: fc?.weight ?? null,
                  mustNot: fc?.mustNot ?? null,
                  point: fc?.point ?? null,
                }))
              : [],
            wordLimit: isObj(sp.formalOverlay.wordLimit) ? canonicalize(sp.formalOverlay.wordLimit) : null,
            minFormatScore: sp.formalOverlay.minFormatScore ?? null,
            minWordLimitScore: sp.formalOverlay.minWordLimitScore ?? null,
          }
        : null,
    };
  }

  if (Array.isArray(inter.fallbackChoices)) {
    out.fallbackChoices = extractChoiceOptionsForHash(inter.fallbackChoices);
  }
  return out;
}

/**
 * Computes an execution-complete canonical SHA-256 `packHash` over all
 * execution-relevant fields of a `socratic-pack@1` bundle. Pure display prose
 * (`title`, `prompt`, `observations` prose, `modelBoundaries` prose, `hints`
 * prose, option labels) is excluded so copyedits never wipe active snapshots.
 */
export function computePackHash(bundleOrPack) {
  const pack = bundleOrPack?.skillsById instanceof Map
    ? bundleOrPack
    : indexPack(bundleOrPack);

  const manifest = pack.manifest || {};
  const skills = [...(pack.skills || [])]
    .sort((a, b) => String(a.id).localeCompare(String(b.id)))
    .map((s) => ({
      id: s.id ?? null,
      fidelityTier: s.fidelityTier ?? null,
      knowledgeType: s.knowledgeType ?? null,
      instructionalTreatment: s.instructionalTreatment ?? null,
      requires: Array.isArray(s.requires)
        ? [...s.requires]
            .map((r) => ({
              skillId: r?.skillId ?? null,
              kind: r?.kind ?? 'conceptual',
              cost: typeof r?.cost === 'number' ? r.cost : null,
            }))
            .sort((a, b) => String(a.skillId).localeCompare(String(b.skillId)))
        : [],
      refines: s.refines ?? null,
    }));

  const misconceptions = [...(pack.misconceptions || [])]
    .sort((a, b) => String(a.id).localeCompare(String(b.id)))
    .map((m) => ({
      id: m.id ?? null,
      disruptsSkill: m.disruptsSkill ?? null,
      rootedIn: isObj(m.rootedIn) ? canonicalize(m.rootedIn) : null,
    }));

  const workbenches = [...(pack.workbenches || [])]
    .sort((a, b) => String(a.id).localeCompare(String(b.id)))
    .map((wb) => {
      const presets = {};
      if (isObj(wb.presets)) {
        for (const pid of Object.keys(wb.presets).sort()) {
          const p = wb.presets[pid];
          if (!isObj(p)) continue;
          presets[pid] = {
            params: isObj(p.params) ? canonicalize(p.params) : {},
            interactiveControls: Array.isArray(p.interactiveControls)
              ? [...p.interactiveControls].map(String).sort()
              : [],
          };
        }
      }
      return {
        id: wb.id ?? null,
        controls: isObj(wb.controls) ? canonicalize(wb.controls) : {},
        presets,
      };
    });

  const cells = [...(pack.cells || [])]
    .sort((a, b) => String(a.id).localeCompare(String(b.id)))
    .map((c) => ({
      id: c.id ?? null,
      forSkill: c.forSkill ?? null,
      forMisconception: c.forMisconception ?? null,
      cellKind: c.cellKind ?? null,
      variantId: c.variantId ?? null,
      skills: Array.isArray(c.skills) ? [...c.skills].sort() : [],
      steps: Array.isArray(c.steps)
        ? c.steps.map((st) => ({
            id: st?.id ?? null,
            phase: st?.phase ?? null,
            commitOnly: st?.commitOnly === true ? true : null,
            interaction: extractInteractionForHash(st?.interaction),
            approachableCheck: isObj(st?.hints?.approachableCheck?.interaction)
              ? extractInteractionForHash(st.hints.approachableCheck.interaction)
              : null,
          }))
        : [],
    }));

  const payload = {
    packId: manifest.packId ?? null,
    ...(Array.isArray(pack.importedPackIds) && pack.importedPackIds.length
      ? { importedPackIds: [...pack.importedPackIds].sort() }
      : {}),
    formalExplanationBuilder: isObj(manifest.formalExplanationBuilder)
      ? canonicalize(manifest.formalExplanationBuilder)
      : null,
    detourBudgetDefaults: isObj(manifest.detourBudgetDefaults)
      ? canonicalize(manifest.detourBudgetDefaults)
      : null,
    skills,
    misconceptions,
    workbenches,
    cells,
  };

  return sha256Hex(JSON.stringify(canonicalize(payload)));
}

// ---------------------------------------------------------------- Session Snapshots (`sessionSnapshots`)

export function makeTutorSessionId(bundleId, packId, entryKey) {
  return `socratic-tutor:${bundleId || 'local'}::${packId || 'pack'}::${entryKey || 'default'}`;
}

async function resolveStore(store) {
  if (store) return store;
  const mod = await import('../ProgressStore.js');
  return mod.ProgressStore;
}

/**
 * Saves the resumable tutor snapshot to `sessionSnapshots`.
 */
export async function saveTutorSnapshot({
  profileId,
  bundleId = 'local',
  packId,
  entryKey = 'default',
  sessionRunId,
  packHash,
  mode,
  repairMode = 'socratic',
  engineState,
  updatedAt = new Date().toISOString(),
}, store = null) {
  if (!profileId || !packId || !engineState) return null;
  const ps = await resolveStore(store);
  const sessionId = makeTutorSessionId(bundleId, packId, entryKey);
  const record = {
    profileId,
    sessionId,
    sessionRunId,
    packHash,
    mode,
    repairMode,
    engineState,
    updatedAt,
  };
  await ps.put('sessionSnapshots', record);
  return record;
}

/**
 * Loads a resumable tutor snapshot. If `snapshot.packHash !== currentPackHash`,
 * cleanly discards the stale `sessionSnapshots` entry (preserving durable
 * `calibrationEvents`) so the caller starts a fresh `sessionRunId`.
 */
export async function loadTutorSnapshot({
  profileId,
  bundleId = 'local',
  packId,
  entryKey = 'default',
  currentPackHash,
}, store = null) {
  if (!profileId || !packId) {
    return { hit: false, stale: false, snapshot: null };
  }
  const ps = await resolveStore(store);
  const sessionId = makeTutorSessionId(bundleId, packId, entryKey);
  const saved = await ps.get('sessionSnapshots', [profileId, sessionId]);
  if (!saved) {
    return { hit: false, stale: false, snapshot: null };
  }
  if (currentPackHash && saved.packHash !== currentPackHash) {
    try {
      await ps.delete('sessionSnapshots', [profileId, sessionId]);
    } catch { /* best-effort cleanup */ }
    return { hit: false, stale: true, snapshot: null };
  }
  return { hit: true, stale: false, snapshot: saved };
}

/**
 * Deletes the `sessionSnapshots` entry on clean terminal completion.
 */
export async function deleteTutorSnapshot({
  profileId,
  bundleId = 'local',
  packId,
  entryKey = 'default',
}, store = null) {
  if (!profileId || !packId) return;
  const ps = await resolveStore(store);
  const sessionId = makeTutorSessionId(bundleId, packId, entryKey);
  await ps.delete('sessionSnapshots', [profileId, sessionId]);
}

// ---------------------------------------------------------------- Durable `calibrationEvents` Builders

export function confidenceWeight(confidence) {
  if (confidence === 'medium' || confidence === 'high') return 3;
  const num = Number(confidence);
  if (Number.isFinite(num) && num >= 2) return 3;
  return 1;
}

/**
 * Phase 1 misconception event — written immediately at initial commitment so
 * skips or direct-explanation opt-outs never erase diagnostic evidence.
 * Fully compatible with `misconceptions.js` (`kind: "episode-misconception"`).
 */
export function buildMisconceptionInitEvent({
  sessionRunId,
  packId,
  packHash = null,
  misconceptionId,
  sourceNodeId = null,
  confidence = null,
  questionKey = null,
  now = new Date(),
}) {
  const at = now instanceof Date ? now.toISOString() : String(now);
  const localDay = toLocalDay(now);
  const weight = confidenceWeight(confidence);
  return {
    kind: 'episode-misconception',
    eventKey: `soc-mc-init:${sessionRunId}:${misconceptionId}`,
    ref: packId,
    at,
    data: {
      id: misconceptionId,
      itemId: sourceNodeId || packId,
      episodeRunId: sessionRunId,
      sessionRunId,
      packId,
      packHash,
      sourceNodeId,
      confidence: confidence ?? null,
      weight,
      initialObservation: weight >= 3 ? 'confident-wrong' : 'wrong',
      questionKey: questionKey ?? null,
      at,
      localDay,
    },
  };
}

/**
 * Phase 2 misconception resolution event — written at session exit or skip.
 * Compatible with `misconceptions.js` (`kind: "episode-misconception-resolution"`):
 * transitions `suspected`/`held` -> `testing` ONLY when resolved via `refute` +
 * unassisted verification pass with zero post-observation `"direct-explanation"`
 * or `"just-tell-me"` scaffolds.
 */
export function buildMisconceptionResolutionEvent({
  sessionRunId,
  packId,
  packHash = null,
  misconceptionId,
  resolvedViaRefute = false,
  unassistedVerificationPassed = false,
  verificationCellId = null,
  postObservationScaffolds = [],
  questionKey = null,
  now = new Date(),
}) {
  const at = now instanceof Date ? now.toISOString() : String(now);
  const localDay = toLocalDay(now);
  const scaffolds = Array.isArray(postObservationScaffolds) ? [...new Set(postObservationScaffolds)] : [];
  const hasDirectScaffold = scaffolds.includes('direct-explanation') || scaffolds.includes('just-tell-me');
  if (scaffolds.includes('just-tell-me') && !scaffolds.includes('direct-explanation')) {
    scaffolds.push('direct-explanation');
  }
  const canTransitionToTesting = Boolean(
    resolvedViaRefute
    && unassistedVerificationPassed
    && verificationCellId
    && !hasDirectScaffold
  );

  return {
    kind: 'episode-misconception-resolution',
    eventKey: `soc-mc-res:${sessionRunId}:${misconceptionId}`,
    ref: packId,
    at,
    data: {
      id: misconceptionId,
      itemId: verificationCellId || packId,
      episodeRunId: sessionRunId,
      sessionRunId,
      packId,
      packHash,
      questionKey: questionKey ?? null,
      at,
      localDay,
      resolution: {
        sourceNodeId: canTransitionToTesting ? verificationCellId : null,
        performance: canTransitionToTesting ? 'correct' : 'unresolved',
        after: scaffolds,
        delayed: false,
      },
    },
  };
}

/**
 * `socratic-evidence@1` calibration event for visited skills reaching in-session
 * Level >= 3. All guided repair/teaching paths are strictly capped at
 * `masteryCredit: "supported"`, `countsForIndependentMastery: false`.
 */
export function buildSocraticEvidenceEvent({
  sessionRunId,
  packId,
  packHash = null,
  skillId,
  inSessionLevel = 3,
  sourceNodeId,
  mode = 'remediation',
  repairMode = 'socratic',
  countsForIndependentMastery = false,
  unassistedMasteryCheck = false,
  questionKey = null,
  now = new Date(),
}) {
  const at = now instanceof Date ? now.toISOString() : String(now);
  const localDay = toLocalDay(now);
  const independent = Boolean(countsForIndependentMastery && unassistedMasteryCheck);
  return {
    kind: 'socratic-evidence',
    eventKey: `soc-ev:${sessionRunId}:${skillId}`,
    at,
    data: {
      type: 'socratic-evidence@1',
      sessionRunId,
      packId,
      packHash,
      skillId,
      sourceNodeId: sourceNodeId || skillId,
      sourceNodeVisited: true,
      performance: 'correct',
      inSessionLevel,
      masteryCredit: 'supported',
      countsForIndependentMastery: independent,
      unassistedMasteryCheck: independent,
      mode,
      repairMode,
      questionKey: questionKey ?? null,
      at,
      localDay,
    },
  };
}

/**
 * Temporary Working Model event (`kind: "socratic-working-model"`).
 */
export function buildWorkingModelEvent({
  sessionRunId,
  packId,
  hostItemId = null,
  deferredFoundation,
  observedRootGap = null,
  cutoffReason = null,
  returnCheckPassed = false,
  now = new Date(),
}) {
  const at = now instanceof Date ? now.toISOString() : String(now);
  const localDay = toLocalDay(now);
  return {
    kind: 'socratic-working-model',
    eventKey: `soc-twm:${sessionRunId}:${deferredFoundation}`,
    at,
    data: {
      sessionRunId,
      packId,
      hostItemId,
      temporary_model_used: true,
      deferred_foundation: deferredFoundation,
      observed_root_gap: observedRootGap || deferredFoundation,
      cutoffReason,
      returnCheckPassed: Boolean(returnCheckPassed),
      penalty: 0,
      masteryGranted: false,
      at,
      localDay,
    },
  };
}

/**
 * Session Policy Audit event (`kind: "socratic-session-audit"`) with identical
 * schema across `repairMode: "socratic"` and `repairMode: "direct-baseline"`.
 */
export function buildSessionAuditEvent({
  sessionRunId,
  packId,
  mode,
  repairMode = 'socratic',
  entrySkillId = null,
  initialMisconceptionId = null,
  turnsTaken = 0,
  elapsedMs = 0,
  detourNodesVisited = [],
  workingModelsUsed = [],
  hintEscalations = 0,
  burdenSignals = [],
  suppressedTwists = 0,
  deliveredTwists = 0,
  optOuts = [],
  formalBuilderCompleted = 0,
  formalBuilderSkipped = 0,
  returnCheckPassed = null,
  policyAuditLog = [],
  now = new Date(),
}) {
  const at = now instanceof Date ? now.toISOString() : String(now);
  const localDay = toLocalDay(now);
  return {
    kind: 'socratic-session-audit',
    eventKey: `soc-audit:${sessionRunId}`,
    at,
    data: {
      sessionRunId,
      packId,
      mode,
      repairMode,
      entrySkillId,
      initialMisconceptionId,
      turnsTaken: Number(turnsTaken) || 0,
      elapsedMs: Math.max(0, Math.round(Number(elapsedMs) || 0)),
      detourNodesVisited: Array.isArray(detourNodesVisited) ? [...detourNodesVisited] : [],
      workingModelsUsed: Array.isArray(workingModelsUsed) ? [...workingModelsUsed] : [],
      hintEscalations: Number(hintEscalations) || 0,
      burdenSignals: Array.isArray(burdenSignals) ? [...burdenSignals] : [],
      suppressedTwists: Number(suppressedTwists) || 0,
      deliveredTwists: Number(deliveredTwists) || 0,
      optOuts: Array.isArray(optOuts) ? [...optOuts] : [],
      formalBuilderCompleted: Number(formalBuilderCompleted) || 0,
      formalBuilderSkipped: Number(formalBuilderSkipped) || 0,
      returnCheckPassed: returnCheckPassed === null || returnCheckPassed === undefined ? null : Boolean(returnCheckPassed),
      policyAuditLog: Array.isArray(policyAuditLog) ? [...policyAuditLog] : [],
      at,
      localDay,
    },
  };
}

/**
 * Pure helper deriving all durable exit `calibrationEvents` from a completed
 * or skipped `SocraticSessionEngine` state.
 */
export function deriveSessionExitEvents({
  pack,
  engineState,
  sessionRunId,
  packHash = null,
  mode = null,
  repairMode = 'socratic',
  hostItemId = null,
  questionKey = null,
  entrySkillId = null,
  initialMisconceptionId = null,
  elapsedMs = 0,
  hintEscalations = 0,
  detourNodesVisited = [],
  committedMisconceptions = [],
  misconceptionOutcomes = {},
  now = new Date(),
}) {
  const st = engineState || {};
  const resolvedMode = mode || st.mode || 'remediation';
  const packId = pack?.manifest?.packId || st.packId || 'unknown-pack';
  const auditLog = Array.isArray(st.policyAuditLog) ? st.policyAuditLog : [];
  const telemetry = Array.isArray(st.telemetry) ? st.telemetry : [];
  const returnCheckPassed = resolvedMode === 'remediation'
    ? Boolean(st.remediation?.returnCheckPassed)
    : null;

  const events = [];

  // 1. socratic-evidence@1 for visited skills reaching in-session Level >= 3
  const skillMastery = isObj(st.skillMastery) ? st.skillMastery : {};
  const workingModelSkills = new Set(
    telemetry
      .filter((t) => t?.kind === 'socratic-working-model' && t.deferred_foundation)
      .map((t) => t.deferred_foundation)
  );
  for (const [skillId, rec] of Object.entries(skillMastery)) {
    if (!rec || rec.level < 3) continue;
    // Working models explicitly grant masteryGranted: false for the deferred skill unless
    // the skill itself was independently passed on a check variant.
    const hasCheckPass = Array.isArray(rec.unassistedCheckPasses) && rec.unassistedCheckPasses.length > 0;
    const hasTeaching = Array.isArray(rec.completedTeachingCells) && rec.completedTeachingCells.length > 0;
    const hasSeenVariant = Array.isArray(rec.seenCheckVariants) && rec.seenCheckVariants.length > 0;
    const visited = hasCheckPass || hasTeaching || hasSeenVariant;
    if (!visited) continue;
    if (workingModelSkills.has(skillId) && !hasCheckPass) continue;

    // Conservative Delayed Mastery Ceiling (Invariant 5):
    // ALL guided repair/teaching paths (Mode 1 remediation, or Mode 2 skills that went
    // through teaching/refute/discover/hints) MUST have countsForIndependentMastery: false.
    // ONLY unassisted Mastery Mode diagnostic / spaced-review check passes qualify for
    // countsForIndependentMastery: true (and skillMastery.js still requires >= 2 passes
    // separated by >= REASK_DAYS[0] calendar days for Level 4).
    const usedDirectForSkill = auditLog.some(
      (a) => a?.rule === 'just-tell-me-direct-explanation' && a.skillId === skillId
    );
    const qualifiesIndependent = resolvedMode === 'mastery'
      && hasCheckPass
      && !hasTeaching
      && !usedDirectForSkill
      && !rec.provisional;

    const lastVariant = hasSeenVariant ? rec.seenCheckVariants[rec.seenCheckVariants.length - 1] : null;
    events.push(buildSocraticEvidenceEvent({
      sessionRunId,
      packId,
      packHash,
      skillId,
      inSessionLevel: rec.level,
      sourceNodeId: lastVariant || `${skillId}:check`,
      mode: resolvedMode,
      repairMode,
      countsForIndependentMastery: qualifiesIndependent,
      unassistedMasteryCheck: qualifiesIndependent,
      questionKey,
      now,
    }));
  }

  // 2. Phase 2 misconception resolution events for every committed misconception
  const committedIds = [...new Set(
    (Array.isArray(committedMisconceptions) ? committedMisconceptions : [])
      .map((m) => (typeof m === 'string' ? m : m?.id))
      .filter(Boolean)
  )];
  for (const mcId of committedIds) {
    const out = misconceptionOutcomes[mcId] || {};
    events.push(buildMisconceptionResolutionEvent({
      sessionRunId,
      packId,
      packHash,
      misconceptionId: mcId,
      resolvedViaRefute: Boolean(out.resolvedViaRefute),
      unassistedVerificationPassed: Boolean(out.unassistedVerificationPassed),
      verificationCellId: out.verificationCellId || null,
      postObservationScaffolds: out.postObservationScaffolds || [],
      questionKey,
      now,
    }));
  }

  // 3. Temporary Working Model events (`soc-twm:<sessionRunId>:<deferredSkillId>`)
  const seenTwm = new Set();
  const workingModelsUsed = [];
  for (const t of telemetry) {
    if (t?.kind !== 'socratic-working-model' || !t.deferred_foundation) continue;
    if (seenTwm.has(t.deferred_foundation)) continue;
    seenTwm.add(t.deferred_foundation);
    workingModelsUsed.push({
      deferredFoundation: t.deferred_foundation,
      observedRootGap: t.observed_root_gap || t.deferred_foundation,
      cutoffReason: t.cutoffReason || null,
    });
    events.push(buildWorkingModelEvent({
      sessionRunId,
      packId,
      hostItemId: hostItemId ?? st.remediation?.hostItemId ?? null,
      deferredFoundation: t.deferred_foundation,
      observedRootGap: t.observed_root_gap || t.deferred_foundation,
      cutoffReason: t.cutoffReason || null,
      returnCheckPassed: Boolean(returnCheckPassed),
      now,
    }));
  }

  // 4. Session Policy Audit event (`soc-audit:<sessionRunId>`)
  const burdenSignals = auditLog
    .filter((a) => a?.rule === 'burden-detector' || a?.signal)
    .map((a) => a.signal || a.type || 'burden');
  const twistEntries = auditLog.filter((a) => a?.rule === 'edge-case-twist-gate');
  const deliveredTwists = twistEntries.filter((a) => a.fired === true).length;
  const suppressedTwists = twistEntries.filter((a) => a.fired === false).length;
  const optOuts = [];
  for (const a of auditLog) {
    if (a?.rule === 'just-tell-me-direct-explanation') optOuts.push('just-tell-me');
    if (a?.rule === 'formal-builder-opt-out') optOuts.push('formal-builder-opt-out');
    if (a?.rule === 'learner-command' && a.command === 'skip-challenges') optOuts.push('skip-challenges');
    if (a?.actionTaken === 'working-model-optout-complete') optOuts.push('show-takeaway-and-return');
  }
  const formalEvents = telemetry.filter((t) => t?.kind === 'socratic-formal-builder');
  const formalBuilderCompleted = formalEvents.filter((t) => t.completed === true).length;
  const formalBuilderSkipped = formalEvents.filter((t) => t.optedOut === true).length;

  // 3b. Written response pairs (Plain-Language Discovery vs Formal Explanation Builder) for blind educator scoring
  const writtenBySkill = new Map();
  for (const t of telemetry) {
    if (t?.kind === 'socratic-written-response' && t.skillId && t.plainLanguageResponse) {
      const rec = writtenBySkill.get(t.skillId) || { skillId: t.skillId, cellId: t.cellId || null, plainLanguageResponse: '', formalBuilderResponse: '' };
      rec.plainLanguageResponse = String(t.plainLanguageResponse);
      writtenBySkill.set(t.skillId, rec);
    } else if (t?.kind === 'socratic-formal-builder' && t.skillId) {
      const rec = writtenBySkill.get(t.skillId) || { skillId: t.skillId, cellId: t.cellId || null, plainLanguageResponse: '', formalBuilderResponse: '' };
      if (t.plainLanguageResponse && !rec.plainLanguageResponse) rec.plainLanguageResponse = String(t.plainLanguageResponse);
      if (t.formalBuilderResponse) rec.formalBuilderResponse = String(t.formalBuilderResponse);
      writtenBySkill.set(t.skillId, rec);
    }
  }
  const writtenAt = now instanceof Date ? now.toISOString() : String(now);
  const writtenLocalDay = toLocalDay(now);
  for (const rec of writtenBySkill.values()) {
    if (!rec.plainLanguageResponse && !rec.formalBuilderResponse) continue;
    events.push({
      kind: 'socratic-written-response',
      eventKey: `soc-written:${sessionRunId}:${rec.skillId}`,
      at: writtenAt,
      data: {
        sessionRunId,
        packId,
        skillId: rec.skillId,
        cellId: rec.cellId,
        mode: resolvedMode,
        repairMode,
        plainLanguageResponse: rec.plainLanguageResponse,
        formalBuilderResponse: rec.formalBuilderResponse,
        at: writtenAt,
        localDay: writtenLocalDay,
      },
    });
  }

  events.push(buildSessionAuditEvent({
    sessionRunId,
    packId,
    mode: resolvedMode,
    repairMode,
    entrySkillId: entrySkillId ?? st.remediation?.targetSkillId ?? st.mastery?.targetSkillIds?.[0] ?? null,
    initialMisconceptionId: initialMisconceptionId ?? st.remediation?.initialMisconceptionId ?? null,
    turnsTaken: st.turnIndex || 0,
    elapsedMs,
    detourNodesVisited,
    workingModelsUsed,
    hintEscalations,
    burdenSignals,
    suppressedTwists,
    deliveredTwists,
    optOuts,
    formalBuilderCompleted,
    formalBuilderSkipped,
    returnCheckPassed,
    policyAuditLog: auditLog,
    now,
  }));

  return events;
}

/**
 * Pure helper deriving exit `calibrationEvents` for `repairMode: "direct-baseline"`,
 * guaranteeing exact `socratic-session-audit` telemetry parity with `"socratic"`.
 */
export function deriveDirectBaselineExitEvents({
  pack,
  sessionRunId,
  packHash = null,
  hostItemId = null,
  questionKey = null,
  targetSkillId,
  initialMisconceptionId = null,
  returnCheckCellId = null,
  returnCheckPassed = false,
  workingModelUsed = null,
  elapsedMs = 0,
  turnsTaken = 1,
  optOuts = [],
  now = new Date(),
}) {
  const packId = pack?.manifest?.packId || 'unknown-pack';
  const events = [];

  if (returnCheckPassed && targetSkillId) {
    events.push(buildSocraticEvidenceEvent({
      sessionRunId,
      packId,
      packHash,
      skillId: targetSkillId,
      inSessionLevel: 3,
      sourceNodeId: returnCheckCellId || `${targetSkillId}:return-check`,
      mode: 'remediation',
      repairMode: 'direct-baseline',
      countsForIndependentMastery: false,
      unassistedMasteryCheck: false,
      questionKey,
      now,
    }));
  }

  if (initialMisconceptionId) {
    events.push(buildMisconceptionResolutionEvent({
      sessionRunId,
      packId,
      packHash,
      misconceptionId: initialMisconceptionId,
      resolvedViaRefute: false,
      unassistedVerificationPassed: Boolean(returnCheckPassed),
      verificationCellId: returnCheckCellId,
      postObservationScaffolds: ['direct-explanation'],
      questionKey,
      now,
    }));
  }

  const workingModelsUsed = [];
  if (workingModelUsed && targetSkillId) {
    workingModelsUsed.push({
      deferredFoundation: targetSkillId,
      observedRootGap: initialMisconceptionId || targetSkillId,
      cutoffReason: 'direct-baseline',
    });
    events.push(buildWorkingModelEvent({
      sessionRunId,
      packId,
      hostItemId,
      deferredFoundation: targetSkillId,
      observedRootGap: initialMisconceptionId || targetSkillId,
      cutoffReason: 'direct-baseline',
      returnCheckPassed: Boolean(returnCheckPassed),
      now,
    }));
  }

  events.push(buildSessionAuditEvent({
    sessionRunId,
    packId,
    mode: 'remediation',
    repairMode: 'direct-baseline',
    entrySkillId: targetSkillId,
    initialMisconceptionId,
    turnsTaken,
    elapsedMs,
    detourNodesVisited: [],
    workingModelsUsed,
    hintEscalations: 0,
    burdenSignals: [],
    suppressedTwists: 0,
    deliveredTwists: 0,
    optOuts,
    formalBuilderCompleted: 0,
    formalBuilderSkipped: 0,
    returnCheckPassed: Boolean(returnCheckPassed),
    policyAuditLog: [{
      rule: 'direct-baseline-arm',
      targetSkillId,
      returnCheckCellId,
      returnCheckPassed: Boolean(returnCheckPassed),
    }],
    now,
  }));

  return events;
}

/**
 * Writes an array of built calibration events through `ctx.logCalibration` or `Calibration.record`.
 */
export async function persistCalibrationEvents(profileId, events, ctxMeta = {}, writer = null) {
  if (!Array.isArray(events) || !events.length) return [];
  const written = [];
  for (const ev of events) {
    if (!ev || !ev.kind) continue;
    const fields = {
      eventKey: ev.eventKey,
      at: ev.at,
      bundleId: ctxMeta.bundleId ?? null,
      lessonId: ctxMeta.lessonId ?? null,
      chapterId: ctxMeta.chapterId ?? null,
      ref: ctxMeta.ref ?? ev.data?.packId ?? null,
      data: ev.data,
    };
    if (typeof writer === 'function') {
      written.push(await writer(ev.kind, fields));
    } else if (typeof ctxMeta.logCalibration === 'function') {
      written.push(await ctxMeta.logCalibration(ev.kind, fields));
    } else if (profileId) {
      const { Calibration } = await import('../metacog/calibration.js');
      written.push(await Calibration.record(profileId, ev.kind, fields));
    }
  }
  return written;
}

// ---------------------------------------------------------------- Deferred Foundations Query

function parseMs(at) {
  if (typeof at === 'number' && Number.isFinite(at)) return at;
  const t = Date.parse(String(at || ''));
  return Number.isFinite(t) ? t : 0;
}

/**
 * Pure derivation of unresolved deferred foundations from `calibrationEvents`
 * and `questionAttempts`, sorted by frequency descending then recency descending
 * (for Mastery Mode recommendations).
 */
export function deriveDeferredFoundations(calibrationEvents = [], questionAttempts = [], {
  reaskDays = DEFAULT_REASK_DAYS,
} = {}) {
  const projection = skillProjection(calibrationEvents, questionAttempts, { reaskDays });
  const bySkill = new Map();

  for (const row of calibrationEvents || []) {
    if (!isObj(row)) continue;
    const d = isObj(row.data) ? row.data : row;
    const isTwm = row.kind === 'socratic-working-model' || d.temporary_model_used === true;
    if (!isTwm || typeof d.deferred_foundation !== 'string' || !d.deferred_foundation) continue;

    const skillId = d.deferred_foundation;
    const at = d.at || row.at || null;
    const atMs = parseMs(at);

    let entry = bySkill.get(skillId);
    if (!entry) {
      entry = {
        skillId,
        packId: d.packId || null,
        count: 0,
        firstAt: at,
        firstAtMs: atMs,
        lastAt: at,
        lastAtMs: atMs,
        observedRootGaps: [],
        cutoffReasons: [],
        hostItemIds: [],
      };
      bySkill.set(skillId, entry);
    }
    entry.count += 1;
    if (d.packId) entry.packId = d.packId;
    if (atMs && (!entry.firstAtMs || atMs < entry.firstAtMs)) {
      entry.firstAt = at;
      entry.firstAtMs = atMs;
    }
    if (atMs >= entry.lastAtMs) {
      entry.lastAt = at;
      entry.lastAtMs = atMs;
    }
    if (d.observed_root_gap && !entry.observedRootGaps.includes(d.observed_root_gap)) {
      entry.observedRootGaps.push(d.observed_root_gap);
    }
    if (d.cutoffReason && !entry.cutoffReasons.includes(d.cutoffReason)) {
      entry.cutoffReasons.push(d.cutoffReason);
    }
    if (d.hostItemId && !entry.hostItemIds.includes(d.hostItemId)) {
      entry.hostItemIds.push(d.hostItemId);
    }
  }

  // Filter out deferred foundations that have subsequently achieved Level 4 independent mastery
  const unresolved = [];
  for (const entry of bySkill.values()) {
    const mastery = projection.get(entry.skillId);
    if (mastery && mastery.level >= 4 && parseMs(mastery.lastAt) >= entry.lastAtMs) {
      continue;
    }
    unresolved.push({
      skillId: entry.skillId,
      packId: entry.packId,
      count: entry.count,
      firstAt: entry.firstAt,
      lastAt: entry.lastAt,
      observedRootGaps: entry.observedRootGaps,
      cutoffReasons: entry.cutoffReasons,
      hostItemIds: entry.hostItemIds,
      currentMasteryLevel: mastery?.level ?? 0,
    });
  }

  unresolved.sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    const bt = parseMs(b.lastAt);
    const at = parseMs(a.lastAt);
    if (bt !== at) return bt - at;
    return a.skillId.localeCompare(b.skillId);
  });

  return unresolved;
}

/**
 * Returns unresolved deferred foundations for `profileId`, sorted by frequency
 * and recency for Mastery Mode recommendations.
 */
export async function getDeferredFoundations(profileId, opts = {}) {
  if (Array.isArray(opts.events)) {
    return deriveDeferredFoundations(opts.events, opts.questionAttempts || [], opts);
  }
  if (!profileId) return [];
  try {
    const ps = await resolveStore(opts.store);
    const [calRows, attemptRows] = await Promise.all([
      ps.getAllFromIndex('calibrationEvents', 'by_profile', profileId),
      ps.getAllFromIndex('questionAttempts', 'by_profile', profileId).catch(() => []),
    ]);
    return deriveDeferredFoundations(calRows || [], attemptRows || [], opts);
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------- LessonEngine Remediation Config Resolver

/**
 * Pure resolver for `LessonEngine`'s additive `socraticRemediation` hook.
 * Maps selected option / wrong value -> `initialMisconceptionId` and resolves
 * `repairMode` (`"socratic"` vs `"direct-baseline"`).
 */
export function resolveRemediationConfig(question, lessonData = null, signal = null) {
  const rem = question?.socraticRemediation;
  if (!isObj(rem) || !rem.packRef || !rem.targetSkillId) return null;

  const repairMode = rem.repairMode
    ?? lessonData?.socraticRepairMode
    ?? 'socratic';

  const optMap = isObj(rem.optionMisconceptions) ? rem.optionMisconceptions : {};
  const valMap = isObj(rem.valueMisconceptions) ? rem.valueMisconceptions : {};
  const selectedId = signal?.option ?? null;
  const wrongVal = signal?.value ?? null;

  const initialMisconceptionId = (selectedId != null && optMap[selectedId])
    || (wrongVal != null && (optMap[wrongVal] || valMap[wrongVal]))
    || signal?.misconception
    || rem.defaultMisconceptionId
    || null;

  return {
    packRef: rem.packRef,
    targetSkillId: rem.targetSkillId,
    initialMisconceptionId,
    returnCheckCellId: rem.returnCheckCellId ?? null,
    repairMode: repairMode === 'direct-baseline' ? 'direct-baseline' : 'socratic',
    learnerFidelityTier: rem.learnerFidelityTier ?? null,
    budgetOverrides: isObj(rem.budgetOverrides) ? rem.budgetOverrides : null,
    workbenches: isObj(rem.workbenches) ? rem.workbenches : {},
    hostItemId: question.id ?? null,
  };
}
