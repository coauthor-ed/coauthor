// Lesson-block structural validator. Unlike lesson.js/question.js there is
// no curriculum cross-reference here — a block has no subject/grade/
// chapterId of its own, only its owning lesson does — and unlike
// question.js there is no dynamic plugin-schema check either: none of these
// block plugins declare a `static schema` the way question plugins do.
//
// Mirrors content-repo-template/validators/validate.mjs's validateBlockLocal
// (kept in lockstep by hand — see that file's header for why its own copy
// diverges: it also stats a `*Ref`'s target file on disk, which needs
// Node's `fs` and isn't available to this module's other consumer,
// authoring-app's browser-side modules/validate.js).
import { checkFigure } from './figure.js';

const VALID_BLOCK_TYPES = ['text-block@1', 'content-block@1', 'poe-predict@1', 'poe-observe-sim@1', 'poe-explain@1', 'diagram-explore@1', 'reflection@1', 'mini-game@1', 'socratic-episode@1', 'socratic-tutor@1'];

/**
 * A `markdown`/`prompt` field and its `*Ref` alternative (docs/sprints/wip/
 * dom-simulations-md-prose-and-explanation-slides.md §6) are mutually
 * exclusive and one of them is required. `poe-predict@1.prompt` is the one
 * bare-string shape (ChoiceListBase.js does no `.en` unwrap); every other
 * field here is `{ en: "..." }`.
 */
function checkProseField(data, field, refField, errors) {
  const inline = data[field];
  const ref = data[refField];
  const isBareString = data.type === 'poe-predict@1';
  const hasInline = isBareString ? (typeof inline === 'string' && inline.length > 0) : !!inline?.en;

  if (hasInline && ref) {
    errors.push(`${data.type} has both "${field}" and "${refField}" — inline wins at runtime, but authoring must pick one.`);
  } else if (!hasInline && !ref) {
    const shapeHint = isBareString ? '(a bare string)' : '(a localized object, e.g. { "en": "..." })';
    errors.push(`${data.type} needs "${field}" ${shapeHint} or "${refField}" pointing at a sibling .md file`);
  }
  // Whether refField actually resolves to a real file is a filesystem check
  // — left to content-repo-template's own Node-only validate.mjs CLI, and to
  // the normal load-time error a dangling ref surfaces as in preview.
}

/** graph.functions[] items: an expression or 2+ [x, y] vertices; fill true or [x0, x1]. */
function checkGraphFunctions(graph, errors) {
  for (const [i, f] of (Array.isArray(graph?.functions) ? graph.functions : []).entries()) {
    const pts = f?.points;
    if (pts !== undefined && !(Array.isArray(pts) && pts.length >= 2 && pts.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)))) errors.push(`graph.functions[${i}].points must be 2+ [x, y] number pairs`);
    if (pts === undefined && !(typeof f?.expression === 'string' && f.expression.trim())) errors.push(`graph.functions[${i}] needs an expression (in x) or points ([[x, y], ...])`);
    const fl = f?.fill;
    if (fl !== undefined && fl !== true && fl !== false && !(Array.isArray(fl) && fl.length === 2 && fl.every(Number.isFinite) && fl[0] < fl[1])) errors.push(`graph.functions[${i}].fill must be true or [x0, x1] with x0 < x1`);
  }
}

/** content-block@1 `graph` / `diagram` companions (stepFigureHost.js): one media per block. */
function checkStepFigure(data, errors) {
  const kinds = ['graph', 'diagram', 'photoDiagram'].filter((k) => data[k]);
  if (!data.graph && !data.diagram) return;
  if (kinds.length > 1) errors.push(`${kinds.join(' and ')} are mutually exclusive on one block - pick one`);
  if (data.image?.src || data.simulation?.src) errors.push(`${data.graph ? 'graph' : 'diagram'} and image/simulation are mutually exclusive on one block - pick one`);
  const fig = data.graph || data.diagram, name = data.graph ? 'graph' : 'diagram';
  if (!fig.a11yCaption || !String(fig.a11yCaption).trim()) errors.push(`${name} needs a non-empty a11yCaption (what a screen reader hears instead of the figure)`);
  const lists = data.graph ? ['functions', 'points'] : ['points', 'segments', 'polygons', 'angles', 'rightAngles', 'parallelMarks', 'circles'];
  for (const l of lists) for (const [i, it] of (fig[l] || []).entries()) {
    if (it?.revealAt !== undefined && !(Number.isInteger(it.revealAt) && it.revealAt >= 0)) errors.push(`${name}.${l}[${i}].revealAt must be a whole beat number (0, 1, 2...)`);
  }
  if (data.graph) {
    if (!(fig.functions?.length || fig.points?.length)) errors.push('graph needs functions or points');
    checkGraphFunctions(fig, errors);
    if (fig.xDomain && !(Array.isArray(fig.xDomain) && fig.xDomain[0] < fig.xDomain[1])) errors.push('graph.xDomain must be [min, max] with min < max');
  } else {
    if (!fig.points?.length) errors.push('diagram needs a non-empty points array');
    const ids = new Set((fig.points || []).map((p) => p.id));
    for (const s of fig.segments || []) if (!ids.has(s.from) || !ids.has(s.to)) errors.push(`diagram segment ${s.from}-${s.to} names a missing point`);
  }
}

/** content-block@1 `simulation.title` / `simulation.caption`: { en: "..." } (a bare string is tolerated at runtime). */
function checkSimulationText(data, errors) {
  const sim = data.simulation;
  if (!sim || typeof sim !== 'object') return;
  for (const f of ['title', 'caption']) {
    if (!(f in sim)) continue;
    const v = sim[f];
    const ok = typeof v === 'string' || (v && typeof v === 'object' && !Array.isArray(v) && typeof v.en === 'string');
    if (!ok) errors.push(`simulation.${f} must be a localized object with an "en" string (e.g. { "en": "..." }) or a plain string`);
  }
}

/** content-block@1 `fold: { after: N }` (plain look only): the beats after the
 *  first N sit behind one closed "Read more"; N a positive integer. */
function checkFold(data, errors) {
  if (data.fold === undefined) return;
  const n = data.fold?.after;
  if (!(data.fold && typeof data.fold === 'object' && Number.isInteger(n) && n >= 1)) {
    errors.push('fold must be { "after": N } with N a positive integer (the number of beats shown before "Read more")');
  }
}

/** content-block@1 `comic` (comic look only, Q-106; content-authoring-guide
 *  "Comic look"): an optional hint that polishes the derived panels. Step
 *  names are checked against the beats at runtime (unknown ones are dropped). */
const COMIC_TONES = ['paper', 'gold', 'sage', 'sky', 'rose', 'night'];
function checkComic(data, errors) {
  const c = data.comic;
  if (c === undefined) return;
  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  if (!isObj(c)) { errors.push('comic must be an object: { "cols"?: 1..6, "panels": [...] }'); return; }
  if (c.cols !== undefined && !(Number.isInteger(c.cols) && c.cols >= 1 && c.cols <= 6)) errors.push('comic.cols must be a whole number 1..6');
  if (c.panels !== undefined && !Array.isArray(c.panels)) { errors.push('comic.panels must be an array'); return; }
  const seen = new Set();
  for (const [i, p] of (c.panels || []).entries()) {
    const w = `comic.panels[${i}]`;
    if (!isObj(p)) { errors.push(`${w} must be an object`); continue; }
    if (!Array.isArray(p.steps) || !p.steps.length || !p.steps.every((s) => (typeof s === 'string' && s) || (Number.isInteger(s) && s >= 0))) errors.push(`${w}.steps must be a non-empty array of STEP ids (or beat numbers)`);
    else for (const s of p.steps) { if (seen.has(s)) errors.push(`${w}.steps: "${s}" is already in an earlier panel`); seen.add(s); }
    if (p.span !== undefined && !(Number.isInteger(p.span) && p.span >= 1 && p.span <= 6)) errors.push(`${w}.span must be a whole number 1..6`);
    if (p.tone !== undefined && !COMIC_TONES.includes(p.tone)) errors.push(`${w}.tone must be one of ${COMIC_TONES.join(', ')}`);
    const a = p.art;
    if (a !== undefined) {
      const ok = a === 'simulation'
        || (isObj(a) && typeof a.image === 'string' && /^focus:./.test(a.image))
        || (isObj(a) && typeof a.cast === 'string' && /^[a-z][a-z0-9_-]*(\/[a-z0-9_-]+)?$/i.test(a.cast) && (a.at === undefined || ['left', 'center', 'right'].includes(a.at)))
        || a === 'none'
        || (isObj(a) && Array.isArray(a.props) && a.props.length >= 1 && a.props.length <= 2 && a.props.every((s) => typeof s === 'string' && s.trim()) && (a.alt === undefined || typeof a.alt === 'string'));
      if (!ok) errors.push(`${w}.art must be "simulation", "none", { "image": "focus:<stepId>" | "focus:full" }, { "cast": "<who>/<cutout or mood>", "at"?: "left"|"center"|"right" } or { "props": ["<image path>", "<image path>"?], "alt"?: "..." }`);
    }
    if (p.sfx !== undefined && !(Array.isArray(p.sfx) && p.sfx.length <= 3 && p.sfx.every((s) => typeof s?.en === 'string' && s.en.trim() && (s.at === undefined || ['top', 'bottom'].includes(s.at))))) errors.push(`${w}.sfx must be up to 3 { "en": "...", "at"?: "top"|"bottom" } words`);
    for (const f of ['burst', 'glow', 'silence']) if (p[f] !== undefined && typeof p[f] !== 'boolean') errors.push(`${w}.${f} must be true or false`);
  }
}

/** poe-predict@1 options render `$...$` as maths (choiceText.js); an odd
 *  number of unescaped `$` leaves the rest of the string as broken maths. */
function checkOptionMath(options, warnings) {
  for (const [i, opt] of (Array.isArray(options) ? options : []).entries()) {
    for (const k of ['text', 'feedback']) {
      const v = opt?.[k];
      const t = v && typeof v === 'object' ? v.en : v;
      if (typeof t !== 'string') continue;
      const n = (t.replace(/\\\$/g, '').match(/\$/g) || []).length;
      if (n % 2) warnings.push(`poe-predict@1 options[${i}].${k} has an unbalanced $ (${n}); maths will not render`);
    }
  }
}

export function validateBlock(blockData) {
  const errors = [];
  const warnings = [];
  if (!blockData.id) errors.push('Missing block id');
  if (!blockData.type) errors.push('Missing block type');
  if (blockData.type && !VALID_BLOCK_TYPES.includes(blockData.type)) {
    errors.push(`Unknown block type: ${blockData.type}`);
  }

  if (blockData.type === 'content-block@1') checkProseField(blockData, 'markdown', 'markdownRef', errors);
  if (blockData.type === 'content-block@1') checkStepFigure(blockData, errors);
  if (blockData.type === 'content-block@1') checkSimulationText(blockData, errors);
  if (blockData.type === 'content-block@1') checkFold(blockData, errors);
  if (blockData.type === 'content-block@1') checkComic(blockData, errors);
  if (blockData.type === 'content-block@1' && blockData.figure !== undefined) checkFigure(blockData.figure, errors, blockData);
  if (blockData.type === 'poe-explain@1' || blockData.type === 'poe-observe-sim@1' || blockData.type === 'reflection@1') {
    checkProseField(blockData, 'prompt', 'promptRef', errors);
  }
  if (blockData.type === 'poe-predict@1') {
    checkProseField(blockData, 'prompt', 'promptRef', errors);
    if (!Array.isArray(blockData.options) || !blockData.options.length) errors.push('poe-predict@1 needs a non-empty options array');
    if (!blockData.correctOptionId) errors.push('poe-predict@1 needs correctOptionId');
    checkOptionMath(blockData.options, warnings);
  }
  if (blockData.type === 'socratic-episode@1') {
    const ref = blockData.episodeRef;
    const validRef = typeof ref === 'string' && ref.trim().endsWith('.json')
      && !ref.startsWith('/') && !ref.includes('://') && !ref.split('/').includes('..');
    if (!validRef) errors.push('socratic-episode@1 needs a bundle-relative .json "episodeRef"');
    if (!blockData.authoring || typeof blockData.authoring !== 'object' || Array.isArray(blockData.authoring)) {
      errors.push('socratic-episode@1 needs an "authoring" object');
    }
    checkSimulationText(blockData, errors);
  }
  if (blockData.type === 'socratic-tutor@1') {
    const ref = blockData.packRef;
    const validRef = typeof ref === 'string' && ref.trim().endsWith('.json')
      && !ref.startsWith('/') && !ref.includes('://') && !ref.split('/').includes('..');
    if (!validRef) errors.push('socratic-tutor@1 needs a bundle-relative .json "packRef"');
    if (blockData.mode !== undefined && blockData.mode !== 'mastery' && blockData.mode !== 'remediation') {
      errors.push('socratic-tutor@1 "mode" must be "mastery" or "remediation"');
    }
    if (blockData.targetSkills !== undefined) {
      if (!Array.isArray(blockData.targetSkills) || blockData.targetSkills.some((s) => typeof s !== 'string' || !s.trim())) {
        errors.push('socratic-tutor@1 "targetSkills" must be an array of non-empty skill IDs');
      }
    }
    if (blockData.workbenches !== undefined) {
      if (!blockData.workbenches || typeof blockData.workbenches !== 'object' || Array.isArray(blockData.workbenches)) {
        errors.push('socratic-tutor@1 "workbenches" must be an object mapping workbench keys to .js paths');
      } else {
        for (const [k, v] of Object.entries(blockData.workbenches)) {
          const okPath = typeof v === 'string' && v.trim().endsWith('.js')
            && !v.startsWith('/') && !v.includes('://') && !v.split('/').includes('..');
          if (!okPath) errors.push(`socratic-tutor@1 workbenches["${k}"] must be a bundle-relative .js path`);
        }
      }
    }
    if (!blockData.authoring || typeof blockData.authoring !== 'object' || Array.isArray(blockData.authoring)) {
      errors.push('socratic-tutor@1 needs an "authoring" object');
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}
