/**
 * socraticGraph.js — pure, domain-agnostic graph indexing, weighted route
 * calculation, topological sorting, template interpolation, and ASCII mastery
 * map rendering for `socratic-graph@1` packs.
 *
 * Zero DOM access, zero `/vendor/` imports, zero Node-only imports, and zero
 * subject-specific branching.
 */

export const LEVEL_LABELS = Object.freeze({
  0: 'unaware',
  1: 'active gap',
  2: 'follow along',
  3: 'supported',
  4: 'independent',
  5: 'full mastery',
});

export const DEFAULT_DETOUR_BUDGET = Object.freeze({
  maxEdgeCost: 2.0,
  maxElapsedMs: 180000,
  maxFailedRepairAttempts: 2,
  enforceFidelityCeiling: true,
});

/**
 * Resolves a localized field (`{ en: "..." }`) or plain string.
 */
export function resolveLocalized(value, locale = 'en') {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object') {
    if (typeof value[locale] === 'string') return value[locale];
    if (typeof value.en === 'string') return value.en;
    const first = Object.values(value).find((v) => typeof v === 'string');
    return first || '';
  }
  return String(value);
}

/**
 * Returns the cost of a `requires` or `rootedIn` edge.
 * Default: 1.0 for "conceptual" and "math", 0.5 for "notation".
 */
export function edgeCostFor(edge) {
  if (!edge) return 1.0;
  if (typeof edge.cost === 'number' && Number.isFinite(edge.cost)) {
    return edge.cost;
  }
  const kind = edge.kind || edge.edgeKind || 'conceptual';
  return kind === 'notation' ? 0.5 : 1.0;
}

/**
 * Extracts unique `{{slot}}` names from a template string (or localized object).
 */
export function extractTemplateSlots(template, locale = 'en') {
  const str = resolveLocalized(template, locale);
  const slots = new Set();
  const re = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;
  let m;
  while ((m = re.exec(str)) !== null) {
    slots.add(m[1]);
  }
  return Array.from(slots);
}

/**
 * Interpolates `{{slot}}` placeholders using `context`.
 */
export function interpolateTemplate(template, context = {}, locale = 'en') {
  const str = resolveLocalized(template, locale);
  if (!str) return '';
  return str.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (match, key) => {
    if (context && Object.prototype.hasOwnProperty.call(context, key) && context[key] != null) {
      return String(context[key]);
    }
    return match;
  });
}

/**
 * Renders the normative Temporary Working Model message.
 */
export function renderWorkingModelMessage(workingModel, locale = 'en') {
  if (!workingModel) return '';
  const rule = resolveLocalized(workingModel.rule, locale);
  const validWhen = resolveLocalized(workingModel.validWhen, locale);
  const dependsOnSummary = resolveLocalized(workingModel.dependsOnSummary, locale);
  return `For this lesson, use ${rule} when ${validWhen}. This is a temporary working model; the fuller explanation depends on ${dependsOnSummary}, which we'll revisit separately.`;
}

/**
 * Resolves a federated pack import path (e.g. `"../shared-foundations/pack.json"`)
 * relative to `fromPackRef` (e.g. `"socratic-packs/bio-atp/pack.json"`).
 *
 * Strictly rejects remote URLs, URI schemes, backslashes, leading slashes on
 * `importRef`, and any `..` traversal that escapes above the root of `fromPackRef`.
 */
export function resolveFederatedImportPath(fromPackRef, importRef) {
  if (typeof fromPackRef !== 'string' || !fromPackRef.trim()) {
    throw new Error('Invalid fromPackRef: must be a non-empty string.');
  }
  if (typeof importRef !== 'string' || !importRef.trim()) {
    throw new Error('Invalid federated import path: must be a non-empty string.');
  }
  const imp = importRef.trim();
  if (/^([a-z][a-z0-9+.-]*:)?\/\//i.test(imp) || /^[a-z][a-z0-9+.-]*:/i.test(imp)) {
    throw new Error(`Unsafe federated import "${imp}": remote URLs and URI schemes are forbidden.`);
  }
  if (imp.includes('\\')) {
    throw new Error(`Unsafe federated import "${imp}": backslashes are forbidden; use POSIX "/".`);
  }
  if (imp.startsWith('/')) {
    throw new Error(`Unsafe federated import "${imp}": federated import must be relative to the importing pack.`);
  }

  const baseClean = fromPackRef.trim().replace(/\\/g, '/');
  const leadingSlash = baseClean.startsWith('/');
  const baseNoSlash = leadingSlash ? baseClean.slice(1) : baseClean;
  const lastSlash = baseNoSlash.lastIndexOf('/');
  const baseDirParts = lastSlash >= 0
    ? baseNoSlash.slice(0, lastSlash).split('/').filter((s) => s && s !== '.')
    : [];

  const stack = [...baseDirParts];
  const impParts = imp.split('/');
  for (const seg of impParts) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      if (stack.length === 0) {
        throw new Error(`Unsafe federated import "${imp}" from "${fromPackRef}": traverses above bundle root.`);
      }
      stack.pop();
    } else {
      stack.push(seg);
    }
  }
  if (stack.length === 0) {
    throw new Error(`Invalid federated import "${imp}": resolved path is empty.`);
  }
  if (!stack[stack.length - 1].endsWith('.json')) {
    stack.push('pack.json');
  }
  return `${leadingSlash ? '/' : ''}${stack.join('/')}`;
}

/**
 * Convenience wrapper combining a primary pack bundle with loaded imported bundles.
 */
export function mergePackBundles(primaryBundle, importedBundles = []) {
  return {
    ...primaryBundle,
    importedBundles: Array.isArray(importedBundles) ? importedBundles : [],
  };
}

function extractPackList(container, key) {
  if (Array.isArray(container)) return container;
  if (Array.isArray(container?.[key])) return container[key];
  return [];
}

function extractPackCells(cellEntries) {
  const out = [];
  for (const entry of (cellEntries || [])) {
    if (Array.isArray(entry?.cells)) {
      out.push(...entry.cells);
    } else if (entry && entry.id && entry.cellKind) {
      out.push(entry);
    }
  }
  return out;
}

/**
 * Indexes a loaded `socratic-pack@1` bundle (and any optional federated
 * `importedBundles`) into fast lookup tables and topological orderings.
 *
 * @param {{
 *   manifest: object,
 *   skills: object | Array<object>,
 *   misconceptions: object | Array<object>,
 *   workbenches: object | Array<object>,
 *   cells: Array<object>,
 *   importedBundles?: Array<object>
 * }} bundle
 */
export function indexPack(bundle) {
  const manifest = bundle?.manifest || {};
  const primaryPackId = manifest.packId || 'primary';

  // Deduplicate diamond imports by packId (preserving deterministic dependency-first order)
  const importedBundles = [];
  const seenImportedPackIds = new Set();
  for (const imp of (Array.isArray(bundle?.importedBundles) ? bundle.importedBundles : [])) {
    if (!imp) continue;
    const impId = imp.manifest?.packId || imp.packDir || `import-${importedBundles.length}`;
    if (impId === primaryPackId || seenImportedPackIds.has(impId)) continue;
    seenImportedPackIds.add(impId);
    importedBundles.push(imp);
  }
  const importedPackIds = importedBundles.map((b) => b.manifest?.packId).filter(Boolean);

  const skillList = [];
  const misconceptionList = [];
  const workbenchList = [];
  const rawCells = [];

  const skillsById = new Map();
  const misconceptionsById = new Map();
  const workbenchesById = new Map();
  const cellsById = new Map();

  const skillPackById = new Map();
  const misconceptionPackById = new Map();
  const workbenchPackById = new Map();
  const cellPackById = new Map();

  const localSkillIds = new Set();
  const localMisconceptionIds = new Set();
  const localWorkbenchIds = new Set();
  const localCellIds = new Set();
  const importCollisions = [];

  const orderedSources = [
    ...importedBundles.map((b) => ({ bundle: b, isPrimary: false, packId: b.manifest?.packId || 'imported' })),
    { bundle, isPrimary: true, packId: primaryPackId },
  ];

  for (const src of orderedSources) {
    for (const s of extractPackList(src.bundle?.skills, 'skills')) {
      if (src.isPrimary && s?.id) localSkillIds.add(s.id);
      if (s?.id && skillsById.has(s.id) && skillPackById.get(s.id) !== src.packId) {
        importCollisions.push({
          kind: 'skill',
          id: s.id,
          existingPackId: skillPackById.get(s.id),
          duplicatePackId: src.packId,
        });
      }
      skillList.push(s);
      if (s?.id) {
        skillsById.set(s.id, s);
        skillPackById.set(s.id, src.packId);
      }
    }

    for (const m of extractPackList(src.bundle?.misconceptions, 'misconceptions')) {
      if (src.isPrimary && m?.id) localMisconceptionIds.add(m.id);
      if (m?.id && misconceptionsById.has(m.id) && misconceptionPackById.get(m.id) !== src.packId) {
        importCollisions.push({
          kind: 'misconception',
          id: m.id,
          existingPackId: misconceptionPackById.get(m.id),
          duplicatePackId: src.packId,
        });
      }
      misconceptionList.push(m);
      if (m?.id) {
        misconceptionsById.set(m.id, m);
        misconceptionPackById.set(m.id, src.packId);
      }
    }

    for (const w of extractPackList(src.bundle?.workbenches, 'workbenches')) {
      if (src.isPrimary && w?.id) localWorkbenchIds.add(w.id);
      if (w?.id && workbenchesById.has(w.id) && workbenchPackById.get(w.id) !== src.packId) {
        importCollisions.push({
          kind: 'workbench',
          id: w.id,
          existingPackId: workbenchPackById.get(w.id),
          duplicatePackId: src.packId,
        });
      }
      workbenchList.push(w);
      if (w?.id) {
        workbenchesById.set(w.id, w);
        workbenchPackById.set(w.id, src.packId);
      }
    }

    for (const c of extractPackCells(src.bundle?.cells)) {
      if (src.isPrimary && c?.id) localCellIds.add(c.id);
      if (c?.id && cellsById.has(c.id) && cellPackById.get(c.id) !== src.packId) {
        importCollisions.push({
          kind: 'cell',
          id: c.id,
          existingPackId: cellPackById.get(c.id),
          duplicatePackId: src.packId,
        });
      }
      rawCells.push(c);
      if (c?.id) {
        cellsById.set(c.id, c);
        cellPackById.set(c.id, src.packId);
      }
    }
  }

  const cellsBySkill = new Map();
  const cellsByMisconception = new Map();
  for (const c of rawCells) {
    if (c.forSkill) {
      if (!cellsBySkill.has(c.forSkill)) cellsBySkill.set(c.forSkill, []);
      cellsBySkill.get(c.forSkill).push(c);
    }
    if (c.forMisconception) {
      if (!cellsByMisconception.has(c.forMisconception)) {
        cellsByMisconception.set(c.forMisconception, []);
      }
      cellsByMisconception.get(c.forMisconception).push(c);
    }
  }

  // Build adjacency (prerequisites -> dependents) for Kahn topological sort
  const dependentsBySkill = new Map();
  const inDegree = new Map();
  for (const s of skillList) {
    dependentsBySkill.set(s.id, []);
    inDegree.set(s.id, 0);
  }
  for (const s of skillList) {
    for (const req of (s.requires || [])) {
      if (!skillsById.has(req.skillId)) continue;
      dependentsBySkill.get(req.skillId).push(s.id);
      inDegree.set(s.id, (inDegree.get(s.id) || 0) + 1);
    }
  }

  const queue = [];
  for (const s of skillList) {
    if ((inDegree.get(s.id) || 0) === 0) queue.push(s.id);
  }
  const topoOrder = [];
  const topoDepth = new Map();
  for (const id of queue) topoDepth.set(id, 0);

  let qi = 0;
  while (qi < queue.length) {
    const u = queue[qi++];
    topoOrder.push(u);
    const uDepth = topoDepth.get(u) ?? 0;
    for (const v of (dependentsBySkill.get(u) || [])) {
      const prevDepth = topoDepth.get(v) ?? 0;
      topoDepth.set(v, Math.max(prevDepth, uDepth + 1));
      const deg = (inDegree.get(v) || 1) - 1;
      inDegree.set(v, deg);
      if (deg === 0) queue.push(v);
    }
  }

  // Fallback for cyclic graphs (validator will reject cycles separately)
  for (const s of skillList) {
    if (!topoDepth.has(s.id)) {
      topoDepth.set(s.id, 0);
      topoOrder.push(s.id);
    }
  }

  const topoIndex = new Map(topoOrder.map((id, idx) => [id, idx]));

  return {
    manifest,
    skills: skillList,
    misconceptions: misconceptionList,
    workbenches: workbenchList,
    cells: rawCells,
    skillsById,
    misconceptionsById,
    workbenchesById,
    cellsById,
    cellsBySkill,
    cellsByMisconception,
    dependentsBySkill,
    topoOrder,
    topoDepth,
    topoIndex,
    importedPackIds,
    localSkillIds,
    localMisconceptionIds,
    localWorkbenchIds,
    localCellIds,
    skillPackById,
    misconceptionPackById,
    workbenchPackById,
    cellPackById,
    importCollisions,
  };
}

/**
 * Finds the minimum-cost path along `requires` edges from `fromSkillId`
 * (downstream) to `toSkillId` (upstream prerequisite) via Dijkstra.
 */
export function findShortestRequirementPath(pack, fromSkillId, toSkillId) {
  if (!fromSkillId || !toSkillId) {
    return { found: false, cost: Infinity, path: [] };
  }
  if (fromSkillId === toSkillId) {
    return { found: true, cost: 0, path: [] };
  }

  const dist = new Map([[fromSkillId, 0]]);
  const prev = new Map();
  const visited = new Set();

  while (true) {
    let bestId = null;
    let bestDist = Infinity;
    for (const [id, d] of dist.entries()) {
      if (!visited.has(id) && d < bestDist) {
        bestDist = d;
        bestId = id;
      }
    }
    if (bestId === null || bestDist === Infinity) break;
    if (bestId === toSkillId) break;
    visited.add(bestId);

    const skill = pack.skillsById.get(bestId);
    if (!skill) continue;
    for (const req of (skill.requires || [])) {
      const w = edgeCostFor(req);
      const nd = bestDist + w;
      if (nd < (dist.get(req.skillId) ?? Infinity)) {
        dist.set(req.skillId, nd);
        prev.set(req.skillId, { from: bestId, edgeKind: req.kind || 'conceptual', edgeCost: w });
      }
    }
  }

  if (!dist.has(toSkillId)) {
    return { found: false, cost: Infinity, path: [] };
  }

  const path = [];
  let cur = toSkillId;
  while (cur !== fromSkillId) {
    const step = prev.get(cur);
    if (!step) break;
    path.push({ skillId: cur, edgeKind: step.edgeKind, edgeCost: step.edgeCost });
    cur = step.from;
  }
  path.reverse();

  return { found: true, cost: dist.get(toSkillId), path };
}

/**
 * Returns all ancestor prerequisite skill IDs reachable from `skillId` via `requires`.
 */
export function getPrerequisiteAncestors(pack, skillId) {
  const visited = new Set();
  const stack = [skillId];
  while (stack.length) {
    const cur = stack.pop();
    const skill = pack.skillsById.get(cur);
    if (!skill) continue;
    for (const req of (skill.requires || [])) {
      if (!visited.has(req.skillId) && pack.skillsById.has(req.skillId)) {
        visited.add(req.skillId);
        stack.push(req.skillId);
      }
    }
  }
  return visited;
}

/**
 * Returns all downstream dependent skill IDs reachable from `skillId`.
 */
export function getDependentDescendants(pack, skillId) {
  const visited = new Set();
  const stack = [skillId];
  while (stack.length) {
    const cur = stack.pop();
    for (const dep of (pack.dependentsBySkill.get(cur) || [])) {
      if (!visited.has(dep)) {
        visited.add(dep);
        stack.push(dep);
      }
    }
  }
  return visited;
}

/**
 * Sorts an array of misconception IDs ascending by topological depth of
 * `disruptsSkill` so foundational upstream nodes resolve strictly before
 * downstream nodes.
 */
export function sortMisconceptionsTopologically(pack, misconceptionIds) {
  const unique = Array.from(new Set(misconceptionIds.filter(Boolean)));
  return unique.sort((a, b) => {
    const ma = pack.misconceptionsById.get(a);
    const mb = pack.misconceptionsById.get(b);
    const sa = ma?.disruptsSkill;
    const sb = mb?.disruptsSkill;
    const da = sa ? (pack.topoDepth.get(sa) ?? Number.MAX_SAFE_INTEGER) : Number.MAX_SAFE_INTEGER;
    const db = sb ? (pack.topoDepth.get(sb) ?? Number.MAX_SAFE_INTEGER) : Number.MAX_SAFE_INTEGER;
    if (da !== db) return da - db;
    const ia = sa ? (pack.topoIndex.get(sa) ?? Number.MAX_SAFE_INTEGER) : Number.MAX_SAFE_INTEGER;
    const ib = sb ? (pack.topoIndex.get(sb) ?? Number.MAX_SAFE_INTEGER) : Number.MAX_SAFE_INTEGER;
    if (ia !== ib) return ia - ib;
    return a.localeCompare(b);
  });
}

/**
 * Finds the nearest valid `temporaryWorkingModel` for a blocked detour from
 * `fromSkillId` toward `targetSkillId`.
 */
export function findNearestWorkingModel(pack, targetSkillId, fromSkillId) {
  const targetSkill = pack.skillsById.get(targetSkillId);
  if (targetSkill?.temporaryWorkingModel) {
    return { skillId: targetSkill.id, workingModel: targetSkill.temporaryWorkingModel };
  }
  if (fromSkillId && targetSkillId) {
    const route = findShortestRequirementPath(pack, fromSkillId, targetSkillId);
    if (route.found) {
      for (let i = route.path.length - 1; i >= 0; i--) {
        const s = pack.skillsById.get(route.path[i].skillId);
        if (s?.temporaryWorkingModel) {
          return { skillId: s.id, workingModel: s.temporaryWorkingModel };
        }
      }
    }
  }
  const fromSkill = pack.skillsById.get(fromSkillId);
  if (fromSkill) {
    for (const req of (fromSkill.requires || [])) {
      const s = pack.skillsById.get(req.skillId);
      if (s?.temporaryWorkingModel) {
        return { skillId: s.id, workingModel: s.temporaryWorkingModel };
      }
    }
    if (fromSkill.temporaryWorkingModel) {
      return { skillId: fromSkill.id, workingModel: fromSkill.temporaryWorkingModel };
    }
  }
  return null;
}

/**
 * Renders the 0-5 ASCII Skill Map using `█` and `░` bars.
 */
export function renderSkillMapAscii(pack, skillLevels = {}, options = {}) {
  const locale = options.locale || 'en';
  const skillIds = Array.isArray(options.skillIds) && options.skillIds.length
    ? options.skillIds
    : pack.topoOrder;
  const title = resolveLocalized(pack.manifest?.title, locale) || pack.manifest?.packId || 'Skill Map';
  const lines = [`=== Skill Map: ${title} ===`];
  for (const id of skillIds) {
    const skill = pack.skillsById.get(id);
    if (!skill) continue;
    const raw = Number(skillLevels[id] ?? 0);
    const level = Math.max(0, Math.min(5, Math.floor(Number.isFinite(raw) ? raw : 0)));
    const bar = `${'█'.repeat(level)}${'░'.repeat(5 - level)}`;
    const label = LEVEL_LABELS[level] || 'unaware';
    const name = resolveLocalized(skill.title, locale) || id;
    lines.push(`${bar} ${level}/5 (${label})  ${name} [${id}]`);
  }
  return lines.join('\n');
}
