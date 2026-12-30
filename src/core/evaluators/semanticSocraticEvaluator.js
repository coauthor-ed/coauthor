/**
 * semanticSocraticEvaluator.js — pure, domain-agnostic contrastive evaluator
 * for free-text and symbolic-math Socratic responses (`semantic-socratic@1`).
 *
 * Layered over CoAuthor's existing `semanticSimilarityEvaluator.js` and
 * `semantic-descriptive/v2/scoring.js`. Zero DOM access, zero `/vendor/`
 * imports, zero hardcoded subject/domain vocabulary — every polarity stem,
 * directional source/sink noun, role pair, and math symbol alias is supplied
 * via the item/pack JSON, and `embed(text)` / math checkers are injected by
 * the caller.
 */

import {
  acceptedList,
  cosineSim,
  normalizeMathNotation,
  splitIntoSentences,
  buildWindows,
  extractMathSpans,
  normalizeLatexSubscripts,
  computeChainConsistency,
} from './semanticSimilarityEvaluator.js';

import {
  evaluateFormatChecks,
  scoreFormatChecks,
  scoreWordLimit,
} from '../../plugins/questions/semantic-descriptive/v2/scoring.js';

export const DEFAULT_SOCRATIC_THRESHOLDS = {
  highConfirmed: 0.50,      // used when expectedMath, socraticFastMatch, or cueConfirmed === true
  high: 0.63,               // used when !hasAuthoredCues(r)
  highUnconfirmed: 0.63,    // used when hasAuthoredCues(r) && !cueConfirmed
  low: 0.46,                // minimum score for 'partial'
  misconceptionHigh: 0.66,  // minimum score for a misconception anchor to fire
  margin: 0.08,             // required lead (truthScore - maxCompetingMisconceptionScore)
  strictMarginBonus: 0.04,  // extra margin required when polarity.mustMatchAny has no lexical hit
};

export const GUARD_FAIL_SCORE_CAP = 0.25;      // below DEFAULT_SOCRATIC_THRESHOLDS.low
export const NUMERIC_MISMATCH_SCORE_CAP = 0.30;

export const DEFAULT_NEGATION_WORDS = [
  'not', 'no', 'never', 'neither', 'nor', 'without', 'hardly',
  'instead', 'rather', 'unlike',
  'cannot', "can't", 'dont', "don't", 'doesnt', "doesn't",
  'didnt', "didn't", 'isnt', "isn't", 'arent', "aren't",
  'wasnt', "wasn't", 'werent', "weren't", 'wont', "won't",
];

const CLAUSE_SPLIT_RE = /[,;:!?]|\.(?!\d)|\b(?:but|whereas|while|yet|although|however)\b/i;
const ROLE_CLAUSE_SPLIT_RE = /[,;:!?]|\.(?!\d)|\b(?:but|whereas|while|yet|although|however|and)\b/i;
const COORD_CLAUSE_SPLIT_RE = /\b(?:and|so|then|therefore|hence|thus)\b|\boffset\s+by\b/i;
const PREP_BEFORE_AND_RE = /\b(?:of|between|into|from|with|for|to|across|inside|outside)\b(?:\s+[\p{L}\p{N}'-]+){1,2}\s*$/iu;
const WITHOUT_PREDICATE_BOUNDARY_RE = /\b(?:still|also|even|always|automatically|directly|can|will|does|do|is|are|was|were|learns?|collapses?|creates?|makes?)\b/i;
const DONT_KNOW_RE = /^(?:i\s*don'?t\s*know|idk|not\s*sure|no\s*idea|unsure|skip|pass|\?+)$/i;
const REBUTTAL_PREFIX_RE = /^(?:it\s+is\s+(?:false|wrong|incorrect|a\s+myth)|many\s+(?:people|students)\s+think|contrary\s+to)/i;
const WORD_CHAR_RE = /[\p{L}\p{N}]/u;

function normalizeApostrophes(text) {
  return String(text || '').replace(/[\u2018\u2019]/g, "'");
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function edgeAt(hay, j) {
  return j >= hay.length || !WORD_CHAR_RE.test(hay[j]);
}

function pluralEdge(hay, j, suffix) {
  return hay.startsWith(suffix, j) && edgeAt(hay, j + suffix.length);
}

function containsWhole(hay, needle) {
  if (!needle) return false;
  const headWord = WORD_CHAR_RE.test(needle[0]);
  const tailWord = WORD_CHAR_RE.test(needle[needle.length - 1]);
  let i = hay.indexOf(needle);
  while (i !== -1) {
    const before = i > 0 ? hay[i - 1] : '';
    const end = i + needle.length;
    const okHead = !headWord || !before || !WORD_CHAR_RE.test(before);
    const okTail = !tailWord || edgeAt(hay, end)
      || (needle.length >= 3 && (pluralEdge(hay, end, 's') || pluralEdge(hay, end, 'es')));
    if (okHead && okTail) return true;
    i = hay.indexOf(needle, i + 1);
  }
  return false;
}

function extractNumbers(text, { stripMathSpans = true } = {}) {
  const stripped = stripMathSpans
    ? (text || '').replace(/\$[^$\n]+\$/g, ' ')
    : (text || '').replace(/\$/g, ' ');
  const matches = stripped.match(/(?<![a-zA-Z])\d+(?:\.\d+)?/g) || [];
  return new Set(matches.map(Number));
}

function numbersConsistent(phraseNumbers, windowText) {
  if (!phraseNumbers.size) return true;
  const windowNumbers = extractNumbers(windowText, { stripMathSpans: false });
  for (const n of phraseNumbers) {
    if (!windowNumbers.has(n)) return false;
  }
  return true;
}

/**
 * Safe literal fast-match for full-answer Socratic windows.
 *
 * Unlike `fastAcceptedMatch`, this NEVER checks reverse prefix containment
 * (`acc.includes(v)`), filters out short accepted fragments (< 3 words AND
 * < 12 non-whitespace chars), and skips accepted phrases already echoed
 * verbatim in `promptText`.
 */
function findSocraticFastMatch(windowText, acceptedPhrases, promptText = '') {
  const accepted = acceptedList(acceptedPhrases, 'socraticFastMatch');
  const v = normalizeMathNotation(normalizeApostrophes(windowText).trim().toLowerCase());
  if (!v) return null;
  const promptNorm = promptText
    ? normalizeMathNotation(normalizeApostrophes(promptText).trim().toLowerCase())
    : '';
  const vCompact = v.replace(/[\s$]+/g, '');

  for (const rawAcc of accepted) {
    const acc = normalizeMathNotation(normalizeApostrophes(rawAcc).trim().toLowerCase());
    if (!acc) continue;
    const wordCount = acc.split(/\s+/).filter(Boolean).length;
    const nonWsLen = acc.replace(/\s+/g, '').length;
    if (wordCount < 3 && nonWsLen < 12) continue;
    if (promptNorm && containsWhole(promptNorm, acc)) continue;

    if (v === acc || containsWhole(v, acc)) return rawAcc;
    const accCompact = acc.replace(/[\s$]+/g, '');
    if (accCompact.length >= 6 && containsWhole(vCompact, accCompact)) return rawAcc;
  }
  return null;
}

export function socraticFastMatch(windowText, acceptedPhrases, promptText = '') {
  return findSocraticFastMatch(windowText, acceptedPhrases, promptText) !== null;
}

/**
 * Converts a wildcard stem (e.g. "absorb*", "giv* out") into a Unicode regex
 * fragment with word-boundary guards on letter/digit edges.
 */
function stemToPattern(stem) {
  const clean = normalizeApostrophes(String(stem || '')).trim();
  if (!clean) return null;
  if (clean === '-' || clean === '+') {
    return `(?<![\\p{L}\\p{N}])${escapeRegExp(clean)}(?![\\p{L}\\p{N}])`;
  }
  const parts = clean.split(/\s+/).map((part) => {
    const escaped = escapeRegExp(part).replace(/\\\*/g, '\\p{L}*');
    return escaped;
  });
  const body = parts.join('\\s+');
  const startsWord = WORD_CHAR_RE.test(clean[0]) || clean[0] === '*';
  const endsWord = WORD_CHAR_RE.test(clean[clean.length - 1]) || clean[clean.length - 1] === '*';
  const head = startsWord ? '(?<![\\p{L}\\p{N}])' : '';
  const tail = endsWord ? '(?![\\p{L}\\p{N}])' : '';
  return `${head}${body}${tail}`;
}

function compileStemRegex(stem, flags = 'giu') {
  const pat = stemToPattern(stem);
  return pat ? new RegExp(pat, flags) : null;
}

function makeNegationSet(customWords) {
  const list = Array.isArray(customWords) && customWords.length
    ? customWords
    : DEFAULT_NEGATION_WORDS;
  return new Set(list.map((w) => normalizeApostrophes(String(w)).toLowerCase().trim()).filter(Boolean));
}

function isNegatedBefore(clause, matchIndex, negationSet, negationWindow = 4) {
  if (matchIndex <= 0) return false;
  const prefix = clause.slice(0, matchIndex).toLowerCase();
  const tokens = prefix.match(/[\p{L}\p{N}']+/gu) || [];
  const slice = tokens.slice(-negationWindow);
  for (let i = 0; i < slice.length; i++) {
    const tok = slice[i];
    if (!negationSet.has(tok)) continue;
    if (tok === 'without') {
      const between = slice.slice(i + 1);
      const nextTok = (clause.slice(matchIndex).match(/[\p{L}\p{N}']+/u) || [''])[0];
      if (
        between.length <= 2
        && !between.some((t) => WITHOUT_PREDICATE_BOUNDARY_RE.test(t))
        && !WITHOUT_PREDICATE_BOUNDARY_RE.test(nextTok)
      ) {
        return true;
      }
      continue;
    }
    return true;
  }
  return false;
}

function hasNegationToken(text, negationSet) {
  const tokens = String(text || '').toLowerCase().match(/[\p{L}\p{N}']+/gu) || [];
  return tokens.some((tok) => negationSet.has(tok));
}

function splitClauses(text, re = CLAUSE_SPLIT_RE) {
  return normalizeApostrophes(text)
    .split(re)
    .map((c) => c.trim())
    .filter(Boolean);
}

/**
 * Evaluates declarative guards (`polarity`, `flowOrder`, `rolePairs`) against
 * `windowText`. Completely domain-agnostic: all vocabulary comes from `guards`.
 *
 * Returns `{ vetoed: boolean, guardReason: string | null, affirmativeHit: boolean }`.
 */
export function evaluateGuards(windowText, guards) {
  const result = {
    vetoed: false,
    guardReason: null,
    affirmativeHit: false,
    flowForwardHit: false,
    roleAllowedHit: false,
    allRolesConfirmed: false,
  };
  if (!guards || !windowText) return result;

  const normalized = normalizeApostrophes(windowText);
  const clauses = splitClauses(normalized, CLAUSE_SPLIT_RE);

  // 1. Polarity guard
  if (guards.polarity) {
    const {
      mustMatchAny = [],
      forbidUnlessNegated = [],
      negationWords,
      negationWindow = 4,
    } = guards.polarity;
    const negSet = makeNegationSet(negationWords);

    let unnegatedForbidden = false;
    let unnegatedMust = false;
    let negatedMust = false;

    for (const clause of clauses) {
      for (const stem of forbidUnlessNegated) {
        const re = compileStemRegex(stem, 'giu');
        if (!re) continue;
        let m;
        while ((m = re.exec(clause)) !== null) {
          if (!isNegatedBefore(clause, m.index, negSet, negationWindow)) {
            unnegatedForbidden = true;
            break;
          }
          if (m[0].length === 0) re.lastIndex++;
        }
        if (unnegatedForbidden) break;
      }

      for (const stem of mustMatchAny) {
        const re = compileStemRegex(stem, 'giu');
        if (!re) continue;
        let m;
        while ((m = re.exec(clause)) !== null) {
          if (isNegatedBefore(clause, m.index, negSet, negationWindow)) {
            negatedMust = true;
          } else {
            unnegatedMust = true;
          }
          if (m[0].length === 0) re.lastIndex++;
        }
      }
    }

    result.affirmativeHit = unnegatedMust;
    if (unnegatedForbidden) {
      result.vetoed = true;
      result.guardReason = 'forbidden-polarity';
      return result;
    }
    if (negatedMust && !unnegatedMust) {
      result.vetoed = true;
      result.guardReason = 'negated-truth';
      return result;
    }
  }

  // 2. Flow-order guard
  if (guards.flowOrder) {
    const {
      sources = [],
      sinks = [],
      negationWords,
      negationWindow = 4,
    } = guards.flowOrder;
    const negSet = makeNegationSet(negationWords);

    const buildDirectionalRegexes = (fromPat, toPat) => [
      new RegExp(`\\bfrom\\b[^,;.]*?${fromPat}[^,;.]*?\\b(?:to|into|towards?)\\b[^,;.]*?${toPat}`, 'giu'),
      new RegExp(`${fromPat}[^,;.]*?\\b(?:into|to|towards?|enters?)\\b[^,;.]*?${toPat}`, 'giu'),
      new RegExp(`\\b(?:into|to|towards?)\\b[^,;.]*?${toPat}[^,;.]*?\\bfrom\\b[^,;.]*?${fromPat}`, 'giu'),
      new RegExp(`\\bout\\s+of\\b[^,;.]*?${fromPat}[^,;.]*?\\binto\\b[^,;.]*?${toPat}`, 'giu'),
    ];

    let forwardUnnegated = false;
    let reversedUnnegated = false;

    for (const src of sources) {
      const srcPat = stemToPattern(src);
      if (!srcPat) continue;
      for (const sink of sinks) {
        const sinkPat = stemToPattern(sink);
        if (!sinkPat) continue;
        const fwdRes = buildDirectionalRegexes(srcPat, sinkPat);
        const revRes = buildDirectionalRegexes(sinkPat, srcPat);

        for (const clause of clauses) {
          for (const re of fwdRes) {
            re.lastIndex = 0;
            let m;
            while ((m = re.exec(clause)) !== null) {
              if (!isNegatedBefore(clause, m.index, negSet, negationWindow) && !hasNegationToken(m[0], negSet)) {
                forwardUnnegated = true;
                break;
              }
              if (m[0].length === 0) re.lastIndex++;
            }
            if (forwardUnnegated) break;
          }
          for (const re of revRes) {
            re.lastIndex = 0;
            let m;
            while ((m = re.exec(clause)) !== null) {
              if (!isNegatedBefore(clause, m.index, negSet, negationWindow) && !hasNegationToken(m[0], negSet)) {
                reversedUnnegated = true;
                break;
              }
              if (m[0].length === 0) re.lastIndex++;
            }
            if (reversedUnnegated) break;
          }
        }
      }
    }

    result.flowForwardHit = forwardUnnegated;
    if (reversedUnnegated && !forwardUnnegated) {
      result.vetoed = true;
      result.guardReason = 'flow-reversed';
      return result;
    }
  }

  // 3. Role-pairs guard
  if (Array.isArray(guards.rolePairs) && guards.rolePairs.length) {
    const sentences = splitIntoSentences(normalized);
    const compiledPairs = guards.rolePairs.map((pair) => ({
      entityRes: (pair.entity || []).map((s) => compileStemRegex(s, 'giu')).filter(Boolean),
      allowedRes: (pair.allowedRole || []).map((s) => compileStemRegex(s, 'giu')).filter(Boolean),
      forbiddenRes: (pair.forbiddenRole || []).map((s) => compileStemRegex(s, 'giu')).filter(Boolean),
      negSet: makeNegationSet(pair.negationWords),
      negationWindow: pair.negationWindow ?? 4,
    }));

    const matchesAny = (clause, res) => res.some((re) => {
      re.lastIndex = 0;
      return re.test(clause);
    });

    const pairConfirmed = new Array(compiledPairs.length).fill(false);
    const AND_INHERIT_RE = /^(?:it|they|this|that|not|never|no|cannot|can't|does|doesn't|do|don't|is|isn't|are|aren't|was|wasn't|were|weren't|also|always|only|still|yet)\b/i;

    for (const sentence of sentences) {
      const primaryClauses = splitClauses(sentence, CLAUSE_SPLIT_RE);
      let activePairIndices = [];

      for (const primary of primaryClauses) {
        const andParts = splitRoleAndClauses(primary);
        for (let ai = 0; ai < andParts.length; ai++) {
          const clause = andParts[ai];
          const mentionedHere = [];
          for (let pi = 0; pi < compiledPairs.length; pi++) {
            if (matchesAny(clause, compiledPairs[pi].entityRes)) {
              mentionedHere.push(pi);
            }
          }
          // When a clause explicitly introduces one or more entities, those become
          // the active subjects. Across a comma/contrast boundary, inherit the
          // most recent subject (e.g. "A deposit is a liability, not an asset");
          // across "and", reset unless the clause continues the same subject.
          if (mentionedHere.length) {
            activePairIndices = mentionedHere;
          } else if (ai > 0 && !AND_INHERIT_RE.test(clause)) {
            activePairIndices = [];
          }
          if (!activePairIndices.length) continue;

          for (const pi of activePairIndices) {
            const pair = compiledPairs[pi];
            for (const aRe of pair.allowedRes) {
              aRe.lastIndex = 0;
              let m;
              while ((m = aRe.exec(clause)) !== null) {
                if (!isNegatedBefore(clause, m.index, pair.negSet, pair.negationWindow)) {
                  result.roleAllowedHit = true;
                  pairConfirmed[pi] = true;
                  break;
                }
                if (m[0].length === 0) aRe.lastIndex++;
              }
            }
            for (const fRe of pair.forbiddenRes) {
              fRe.lastIndex = 0;
              let m;
              while ((m = fRe.exec(clause)) !== null) {
                if (!isNegatedBefore(clause, m.index, pair.negSet, pair.negationWindow)) {
                  result.vetoed = true;
                  result.guardReason = 'forbidden-role';
                  return result;
                }
                if (m[0].length === 0) fRe.lastIndex++;
              }
            }
          }
        }
      }
    }

    result.allRolesConfirmed = pairConfirmed.every(Boolean);
  }

  return result;
}

/**
 * Domain math preprocessor: folds data-supplied multi-character symbol aliases
 * (longest first) and alphanumeric subscripts before passing LaTeX to
 * ComputeEngine.
 */
export function normalizeSocraticMath(latex, symbolAliases = {}) {
  if (!latex) return latex;
  let out = latex;
  const keys = Object.keys(symbolAliases).sort((a, b) => b.length - a.length);
  for (const k of keys) {
    const escaped = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const boundary = /^[a-zA-Z]+$/.test(k) ? `\\b${escaped}\\b` : escaped;
    out = out.replace(new RegExp(boundary, 'g'), symbolAliases[k]);
  }
  out = out
    .replace(/([a-zA-Z])_\{([a-zA-Z0-9]+)\}/g, '\\mathrm{$1$2}')
    .replace(/([a-zA-Z])_([a-zA-Z0-9]+)/g, '\\mathrm{$1$2}');
  return normalizeLatexSubscripts(out);
}

function countWordTokens(text) {
  return (String(text || '').match(/[\p{L}\p{N}]+/gu) || []).length;
}

function splitCoordinatingClauses(chunk) {
  const re = new RegExp(COORD_CLAUSE_SPLIT_RE.source, 'gi');
  let m;
  while ((m = re.exec(chunk)) !== null) {
    const left = chunk.slice(0, m.index).trim();
    const right = chunk.slice(m.index + m[0].length).trim();
    const isBareAnd = m[0].toLowerCase() === 'and';
    const minWords = isBareAnd ? 5 : 4;
    if (
      countWordTokens(left) >= minWords
      && countWordTokens(right) >= minWords
      && (!isBareAnd || !PREP_BEFORE_AND_RE.test(left))
    ) {
      return [
        ...splitCoordinatingClauses(left),
        ...splitCoordinatingClauses(right),
      ];
    }
    if (m[0].length === 0) re.lastIndex++;
  }
  return [chunk];
}

function splitRoleAndClauses(chunk) {
  const re = /\band\b/gi;
  let m;
  while ((m = re.exec(chunk)) !== null) {
    const left = chunk.slice(0, m.index).trim();
    const right = chunk.slice(m.index + m[0].length).trim();
    if (
      countWordTokens(left) >= 3
      && countWordTokens(right) >= 3
      && !PREP_BEFORE_AND_RE.test(left)
    ) {
      return [
        ...splitRoleAndClauses(left),
        ...splitRoleAndClauses(right),
      ];
    }
    if (m[0].length === 0) re.lastIndex++;
  }
  return [chunk];
}

function hasAuthoredCues(r) {
  return Boolean(
    r?.guards?.polarity?.mustMatchAny?.length
    || r?.guards?.flowOrder
    || r?.guards?.rolePairs?.length
  );
}

function isCueConfirmed(g, r) {
  if (!g || g.vetoed) return false;
  const guards = r?.guards;
  if (!guards) return false;
  const hasRole = Boolean(guards.rolePairs?.length);
  const hasFlow = Boolean(guards.flowOrder);
  const hasPol = Boolean(guards.polarity?.mustMatchAny?.length);
  if (hasRole) {
    if (hasPol && g.affirmativeHit) return true;
    if (hasFlow && g.flowForwardHit) return true;
    return g.allRolesConfirmed === true;
  }
  if (hasFlow && hasPol) return Boolean(g.flowForwardHit || g.affirmativeHit);
  if (hasFlow) return Boolean(g.flowForwardHit);
  if (hasPol) return Boolean(g.affirmativeHit);
  return false;
}

/**
 * Builds candidate scoring windows from `sentences`: standard 1..3 sentence
 * windows plus individual sub-clauses for any multi-clause sentence so
 * multi-part causal answers (e.g. "X absorbs energy, while Y releases energy")
 * and single-sentence two-clause shotgun contradictions are scored cleanly
 * without cross-clause guard bleed.
 */
export function buildSocraticWindows(sentences) {
  const splitMap = sentences.map((s) => {
    const primary = splitClauses(s, CLAUSE_SPLIT_RE);
    const subClauses = [];
    for (const chunk of primary) {
      subClauses.push(...splitCoordinatingClauses(chunk));
    }
    return subClauses;
  });

  const baseWindows = buildWindows(sentences, 3).map((w, idx) => ({
    ...w,
    winIndex: idx,
    isClause: false,
    isAtomic: w.len === 1 && (splitMap[w.start]?.length ?? 1) <= 1,
  }));
  const out = [...baseWindows];
  let nextIdx = baseWindows.length;
  for (let i = 0; i < sentences.length; i++) {
    const subClauses = splitMap[i];
    if (subClauses.length > 1) {
      for (const c of subClauses) {
        out.push({ text: c, start: i, len: 1, winIndex: nextIdx++, isClause: true, isAtomic: true });
      }
    }
  }
  return out;
}

function formatDisplayText(bestWin, sentences) {
  if (!bestWin) return '';
  if (!bestWin.isClause && bestWin.len === 1 && Number.isInteger(bestWin.start) && bestWin.start > 0) {
    return `${sentences[bestWin.start - 1]} ${bestWin.text}`;
  }
  return bestWin.text;
}

function pickProbeForPoint(point) {
  if (!point) return null;
  if (point.probe != null) return point.probe;
  if (point.probes?.missing != null) return point.probes.missing;
  if (point.clue != null) return point.clue;
  if (point.level1 != null) return point.level1;
  return point.id ?? null;
}

/**
 * Main contrastive Socratic evaluator.
 *
 * @param {(text: string) => Promise<Float32Array|number[]>} embed
 * @param {string} answerText
 * @param {object} itemSpec
 * @param {object} [options]
 */
export async function evaluateSocraticAnswer(embed, answerText, itemSpec = {}, options = {}) {
  const thresholds = {
    ...DEFAULT_SOCRATIC_THRESHOLDS,
    ...(itemSpec?.thresholds || {}),
    ...(options.thresholds || {}),
  };
  const rubric = Array.isArray(itemSpec?.rubric) ? itemSpec.rubric : [];
  const misconceptionRubric = Array.isArray(itemSpec?.misconceptionRubric) ? itemSpec.misconceptionRubric : [];
  const promptText = typeof itemSpec?.prompt === 'string'
    ? itemSpec.prompt
    : (itemSpec?.prompt?.en ?? '');

  const trimmed = String(answerText || '').trim();
  const normalizedTrimmed = normalizeApostrophes(trimmed);

  // 1. Empty / explicit "don't know" check
  if (!trimmed || DONT_KNOW_RE.test(normalizedTrimmed)) {
    const emptyPoints = {};
    for (const r of rubric) {
      emptyPoints[r.id] = {
        id: r.id,
        status: 'missing',
        score: 0,
        rawScore: 0,
        displayText: '',
        guardFailed: false,
        guardReason: null,
        affirmativeHit: false,
        numericMismatch: false,
        winIndex: null,
        topMisconceptionId: null,
        topMisconceptionScore: -1,
        effectiveMargin: thresholds.margin,
      };
    }
    const missingIds = rubric.map((r) => r.id);
    return {
      routingSignal: 'DONT_KNOW',
      matchedMisconceptionId: null,
      matchedMisconceptions: [],
      contradictions: [],
      formalOverlayNeeded: false,
      attemptAction: null,
      conceptual: {
        passed: false,
        score: 0,
        addressedCount: 0,
        totalCount: rubric.length,
        points: emptyPoints,
        missingIds,
        nextMissingProbe: pickProbeForPoint(rubric[0]),
      },
      formal: null,
      misconceptions: {},
      chainWarnings: [],
      thresholds,
    };
  }

  // Math checker wrapper with domain-supplied symbolAliases
  const symbolAliases = itemSpec?.mathConfig?.symbolAliases || {};
  const checkMath = options.checkMathEquivalence
    ? (studentLatex, targetLatex) => options.checkMathEquivalence(
        normalizeSocraticMath(studentLatex, symbolAliases),
        normalizeSocraticMath(targetLatex, symbolAliases),
      )
    : null;

  const sentences = splitIntoSentences(trimmed);
  const windows = buildSocraticWindows(sentences);
  const atomicWindowCount = windows.filter((w) => w.isAtomic).length;
  const answerWords = countWordTokens(trimmed);
  for (const w of windows) await embed(w.text);

  const mathSpans = checkMath ? extractMathSpans(trimmed) : [];
  const { chainOk, warnings: chainWarnings } = computeChainConsistency(
    mathSpans,
    options.checkStepConsistency,
    options.classifySpan,
  );

  const thresholdForPoint = (r, cueConfirmed, tier) => {
    if (tier === 'math' || tier === 'fast' || cueConfirmed) return thresholds.highConfirmed;
    return hasAuthoredCues(r) ? thresholds.highUnconfirmed : thresholds.high;
  };

  const windowsOverlap = (w1, w2) => {
    if (!w1 || !w2) return false;
    if (w1.winIndex === -1 && w2.winIndex === -1) return w1.text === w2.text;
    if (w1.winIndex === -1) return w2.text.includes(w1.text);
    if (w2.winIndex === -1) return w1.text.includes(w2.text);
    if (w1.winIndex === w2.winIndex) return true;
    if (w1.text.includes(w2.text) || w2.text.includes(w1.text)) return true;
    if (w1.isClause && w2.isClause) return false;
    const e1 = w1.start + w1.len;
    const e2 = w2.start + w2.len;
    return !(e1 <= w2.start || e2 <= w1.start);
  };

  // 2. Score itemSpec.rubric[] (Conceptual Truth Points)
  const rubricResults = {};
  for (const r of rubric) {
    const accepted = acceptedList(r?.accepted, 'evaluateSocraticAnswer');
    const authoredCues = hasAuthoredCues(r);
    let best = {
      score: -1,
      rawScore: -1,
      win: null,
      guardFailed: false,
      guardReason: null,
      affirmativeHit: false,
      cueConfirmed: false,
      numericMismatch: false,
      winIndex: null,
      tier: null,
    };
    let strongestVeto = null;
    const qualifyingAtomicMap = new Map();
    const nonVetoedHighUnconfirmedWins = new Map();

    const isBetterCandidate = (cand, cur) => {
      if (cur.score < 0) return true;
      const candThresh = thresholdForPoint(r, cand.cueConfirmed, cand.tier);
      const curThresh = thresholdForPoint(r, cur.cueConfirmed, cur.tier);
      const candPasses = !cand.guardFailed && !cand.numericMismatch
        && cand.score >= candThresh
        && (cand.tier !== 'embedding' || answerWords >= 4);
      const curPasses = !cur.guardFailed && !cur.numericMismatch
        && cur.score >= curThresh
        && (cur.tier !== 'embedding' || answerWords >= 4);
      if (candPasses !== curPasses) return candPasses;
      if (cand.score !== cur.score) return cand.score > cur.score;
      return Boolean(cand.cueConfirmed) && !cur.cueConfirmed;
    };

    const recordQualifying = (w, score, cueConfirmed, tier, vetoed, mismatch) => {
      if (vetoed || mismatch) return;
      if (score >= thresholds.highUnconfirmed && !nonVetoedHighUnconfirmedWins.has(w.winIndex)) {
        nonVetoedHighUnconfirmedWins.set(w.winIndex, w);
      }
      if (!w.isAtomic && w.winIndex !== -1) return;
      const ptThresh = thresholdForPoint(r, cueConfirmed, tier);
      if (score >= ptThresh && (tier !== 'embedding' || answerWords >= 4)) {
        const prev = qualifyingAtomicMap.get(w.winIndex);
        if (!prev || score > prev.score) {
          qualifyingAtomicMap.set(w.winIndex, { win: w, score, cueConfirmed, tier });
        }
      }
    };

    // 2a. Symbolic math tier
    const expectedMathList = Array.isArray(r.expectedMath)
      ? r.expectedMath
      : (r.expectedMath ? [r.expectedMath] : []);
    if (expectedMathList.length && checkMath && mathSpans.length) {
      let mathMatched = null;
      for (let i = 0; i < mathSpans.length; i++) {
        if (!chainOk[i]) continue;
        if (expectedMathList.some((em) => checkMath(mathSpans[i], em))) {
          mathMatched = mathSpans[i];
          break;
        }
      }
      if (mathMatched !== null) {
        const g = evaluateGuards(trimmed, r.guards);
        const hasCompetingFaultMath = misconceptionRubric
          .filter((m) => !m.competesWith?.length || m.competesWith.includes(r.id))
          .some((m) => (Array.isArray(m.faultMath) ? m.faultMath : (m.faultMath ? [m.faultMath] : []))
            .some((fm) => mathSpans.some((span) => checkMath(span, fm))));
        const vetoed = g.vetoed && !(g.guardReason === 'negated-truth' && !hasCompetingFaultMath);
        const score = vetoed ? 1.0 * GUARD_FAIL_SCORE_CAP : 1.0;
        const win = { text: `$${mathMatched}$`, start: 0, len: 1, winIndex: -1, isClause: false, isAtomic: true };
        best = {
          score,
          rawScore: 1.0,
          win,
          guardFailed: vetoed,
          guardReason: vetoed ? g.guardReason : null,
          affirmativeHit: vetoed ? false : true,
          cueConfirmed: !vetoed,
          numericMismatch: false,
          winIndex: -1,
          tier: 'math',
        };
        recordQualifying(win, score, !vetoed, 'math', vetoed, false);
        if (vetoed) {
          strongestVeto = { guardReason: g.guardReason, rawScore: 1.0, winIndex: -1, win };
        }
      }
    }

    // Precompute window guards once per rubric point (independent of accepted phrase)
    const guardByWin = new Map();
    for (const w of windows) {
      guardByWin.set(w.winIndex, evaluateGuards(w.text, r.guards));
    }

    // 2b. Safe literal fast-match tier
    if (best.score < 1) {
      for (const w of windows) {
        const matchedPhrase = findSocraticFastMatch(w.text, accepted, promptText);
        if (!matchedPhrase) continue;
        const phraseNumbers = extractNumbers(matchedPhrase);
        const mismatch = !numbersConsistent(phraseNumbers, w.text);
        const g = guardByWin.get(w.winIndex);
        const cueConfirmed = isCueConfirmed(g, r);
        let s = 1.0;
        if (mismatch) s *= NUMERIC_MISMATCH_SCORE_CAP;
        if (g.vetoed) s *= GUARD_FAIL_SCORE_CAP;
        if (g.vetoed && w.isAtomic) {
          if (!strongestVeto || 1.0 > strongestVeto.rawScore) {
            strongestVeto = { guardReason: g.guardReason, rawScore: 1.0, winIndex: w.winIndex, win: w };
          }
        }
        recordQualifying(w, s, cueConfirmed, 'fast', g.vetoed, mismatch);
        const cand = {
          score: s,
          rawScore: 1.0,
          win: w,
          guardFailed: g.vetoed,
          guardReason: g.guardReason,
          affirmativeHit: g.affirmativeHit,
          cueConfirmed,
          numericMismatch: mismatch,
          winIndex: w.winIndex,
          tier: 'fast',
        };
        if (isBetterCandidate(cand, best)) {
          best = cand;
        }
      }
    }

    // 2c. Embedding tier
    if (best.score < 1) {
      for (const phrase of accepted) {
        const phraseNumbers = extractNumbers(phrase);
        const hasTemplate = Boolean(r.level2Template && r.level2Template.includes('___'));
        const target = hasTemplate
          ? r.level2Template.replace('___', phrase)
          : phrase;
        const pvTemplate = await embed(target);
        const pvBare = (hasTemplate && countWordTokens(phrase) >= 3)
          ? await embed(phrase)
          : null;
        for (const w of windows) {
          const wv = await embed(w.text);
          const rawScore = pvBare
            ? Math.max(cosineSim(pvTemplate, wv), cosineSim(pvBare, wv))
            : cosineSim(pvTemplate, wv);
          const mismatch = !numbersConsistent(phraseNumbers, w.text);
          const g = guardByWin.get(w.winIndex);
          const cueConfirmed = isCueConfirmed(g, r);
          let s = rawScore;
          if (mismatch) s *= NUMERIC_MISMATCH_SCORE_CAP;
          if (g.vetoed) s *= GUARD_FAIL_SCORE_CAP;
          if (g.vetoed && w.isAtomic) {
            if (!strongestVeto || rawScore > strongestVeto.rawScore) {
              strongestVeto = { guardReason: g.guardReason, rawScore, winIndex: w.winIndex, win: w };
            }
          }
          recordQualifying(w, s, cueConfirmed, 'embedding', g.vetoed, mismatch);
          const cand = {
            score: s,
            rawScore,
            win: w,
            guardFailed: g.vetoed,
            guardReason: g.guardReason,
            affirmativeHit: g.affirmativeHit,
            cueConfirmed,
            numericMismatch: mismatch,
            winIndex: w.winIndex,
            tier: 'embedding',
          };
          if (isBetterCandidate(cand, best)) {
            best = cand;
          }
        }
      }
    }

    // If no window legitimately passed or showed affirmative truth polarity,
    // but an atomic clause triggered a guard veto, preserve the guard failure
    // diagnostic so downstream misconception mapping stays accurate.
    let finalGuardFailed = best.guardFailed;
    let finalGuardReason = best.guardReason;
    let finalScore = best.score < 0 ? 0 : best.score;
    let finalRawScore = best.rawScore < 0 ? 0 : best.rawScore;
    let vetoedWin = best.guardFailed ? best.win : null;
    const bestThresh = thresholdForPoint(r, best.cueConfirmed, best.tier);
    if (
      !finalGuardFailed
      && !best.affirmativeHit
      && !best.cueConfirmed
      && strongestVeto
      && strongestVeto.rawScore >= thresholds.low
    ) {
      finalGuardFailed = true;
      finalGuardReason = strongestVeto.guardReason;
      finalScore = Math.min(finalScore, strongestVeto.rawScore * GUARD_FAIL_SCORE_CAP);
      finalRawScore = Math.max(finalRawScore, strongestVeto.rawScore);
      vetoedWin = strongestVeto.win;
    }

    rubricResults[r.id] = {
      id: r.id,
      score: finalScore,
      rawScore: finalRawScore,
      displayText: formatDisplayText(best.win, sentences),
      guardFailed: finalGuardFailed,
      guardReason: finalGuardReason,
      affirmativeHit: best.affirmativeHit,
      cueConfirmed: best.cueConfirmed,
      numericMismatch: best.numericMismatch,
      winIndex: best.winIndex,
      tier: best.tier,
      _win: best.win,
      _vetoedWin: vetoedWin,
      _qualifyingAtomicWins: Array.from(qualifyingAtomicMap.values()),
      _nonVetoedHighUnconfirmedWins: Array.from(nonVetoedHighUnconfirmedWins.values()),
      _authoredCues: authoredCues,
      status: 'missing',
      topMisconceptionId: null,
      topMisconceptionScore: -1,
      effectiveMargin: thresholds.margin,
    };
  }

  // 3. Score itemSpec.misconceptionRubric[] (Competing Misconceptions)
  const misconceptionResults = {};
  for (const m of misconceptionRubric) {
    let best = {
      score: -1,
      rawScore: -1,
      win: null,
      guardFailed: false,
      guardVetoed: false,
      guardReason: null,
      tier: 'embedding',
      winIndex: null,
    };
    const qualifyingAtomicMap = new Map();

    // 3a. Symbolic faultMath tier
    const faultMathList = Array.isArray(m.faultMath) ? m.faultMath : (m.faultMath ? [m.faultMath] : []);
    if (faultMathList.length && checkMath && mathSpans.length) {
      let fmIdx = 0;
      for (const span of mathSpans) {
        if (faultMathList.some((fm) => checkMath(span, fm))) {
          const win = { text: `$${span}$`, start: 0, len: 1, winIndex: -1, isClause: false, isAtomic: true };
          qualifyingAtomicMap.set(`fm-${fmIdx++}`, { win, score: 1.0, tier: 'fault-math' });
          if (best.score < 1) {
            best = {
              score: 1.0,
              rawScore: 1.0,
              win,
              guardFailed: false,
              guardReason: null,
              tier: 'fault-math',
              winIndex: -1,
            };
          }
        }
      }
    }

    // 3b. Embedding tier with rebuttal & guard protection
    const anchors = acceptedList(m.anchors, 'evaluateSocraticAnswer:misconception');
    const requiresPolarityCue = Boolean(m.guards?.polarity?.mustMatchAny?.length);
    const requiresRoleCue = Boolean(
      Array.isArray(m.guards?.rolePairs) && m.guards.rolePairs.some((p) => p?.allowedRole?.length)
    );
    const requiresFlowCue = Boolean(m.guards?.flowOrder?.sources?.length && m.guards?.flowOrder?.sinks?.length);
    const requiresAnyCue = requiresPolarityCue || requiresRoleCue || requiresFlowCue;
    const mcGuardByWin = new Map();
    for (const w of windows) {
      mcGuardByWin.set(w.winIndex, {
        isRebuttal: REBUTTAL_PREFIX_RE.test(w.text.trim()),
        g: evaluateGuards(w.text, m.guards),
      });
    }

    for (const anchor of anchors) {
      const av = await embed(anchor);
      for (const w of windows) {
        const rawScore = cosineSim(av, await embed(w.text));
        const { isRebuttal, g } = mcGuardByWin.get(w.winIndex);
        // When an answer has >= 2 atomic windows, require affirmative misconception
        // cues to pass on an atomic window so a composite window cannot borrow
        // cues from an adjacent clause.
        const nonAtomicCueBlock = atomicWindowCount >= 2 && requiresAnyCue && !w.isAtomic;
        const anyCueHit = (requiresPolarityCue && g.affirmativeHit)
          || (requiresRoleCue && g.roleAllowedHit)
          || (requiresFlowCue && g.flowForwardHit);
        const missingCue = nonAtomicCueBlock || (requiresAnyCue && !anyCueHit);
        const vetoed = isRebuttal || g.vetoed;
        const capped = vetoed || missingCue;
        const s = capped ? rawScore * GUARD_FAIL_SCORE_CAP : rawScore;
        if (!capped && w.isAtomic && s >= thresholds.misconceptionHigh) {
          const prev = qualifyingAtomicMap.get(w.winIndex);
          if (!prev || s > prev.score) {
            qualifyingAtomicMap.set(w.winIndex, { win: w, score: s, tier: 'embedding' });
          }
        }
        if (s > best.score) {
          best = {
            score: s,
            rawScore,
            win: w,
            guardFailed: capped,
            guardVetoed: vetoed,
            guardReason: isRebuttal
              ? 'rebuttal-framed'
              : (g.vetoed ? g.guardReason : (missingCue ? 'missing-misconception-cue' : null)),
            tier: 'embedding',
            winIndex: w.winIndex,
          };
        }
      }
    }

    misconceptionResults[m.misconceptionId] = {
      misconceptionId: m.misconceptionId,
      competesWith: Array.isArray(m.competesWith) ? m.competesWith : [],
      score: best.score < 0 ? 0 : best.score,
      rawScore: best.rawScore < 0 ? 0 : best.rawScore,
      guardFailed: best.guardFailed,
      guardVetoed: best.guardVetoed,
      guardReason: best.guardReason,
      tier: best.tier,
      winIndex: best.winIndex,
      _win: best.win,
      _qualifyingAtomicWins: Array.from(qualifyingAtomicMap.values()),
      displayText: formatDisplayText(best.win, sentences),
    };
  }

  // 4. Contrastive Comparison & Atomic-Window Shotgun-Contradiction Detection
  const contradictions = [];
  for (const r of rubric) {
    const rr = rubricResults[r.id];
    const relevantMcs = misconceptionRubric
      .filter((m) => !m.competesWith?.length || m.competesWith.includes(r.id))
      .map((m) => misconceptionResults[m.misconceptionId]);

    let topMc = null;
    for (const mc of relevantMcs) {
      if (!topMc || mc.score > topMc.score) topMc = mc;
    }

    const hasMustMatch = Boolean(r.guards?.polarity?.mustMatchAny?.length);
    const effectiveMargin = thresholds.margin
      + (hasMustMatch && !rr.affirmativeHit ? thresholds.strictMarginBonus : 0);

    rr.topMisconceptionId = topMc?.misconceptionId ?? null;
    rr.topMisconceptionScore = topMc?.score ?? -1;
    rr.effectiveMargin = effectiveMargin;

    const pointThreshold = thresholdForPoint(r, rr.cueConfirmed, rr.tier);
    const passesWordFloor = rr.tier !== 'embedding' || answerWords >= 4;

    if (
      passesWordFloor
      && rr.score >= pointThreshold
      && !rr.guardFailed
      && !rr.numericMismatch
      && (!topMc || rr.score - topMc.score >= effectiveMargin)
    ) {
      rr.status = 'addressed';
    } else if (rr.score >= thresholds.low && !rr.guardFailed) {
      rr.status = 'partial';
    } else {
      rr.status = 'missing';
    }

    // Atomic-window SHOTGUN_CONTRADICTION check
    let foundContradiction = null;
    for (const mc of relevantMcs) {
      for (const tEntry of rr._qualifyingAtomicWins) {
        const eligibleTruth = !rr._authoredCues
          || tEntry.cueConfirmed
          || tEntry.tier === 'math'
          || tEntry.tier === 'fast'
          || (rr.status === 'addressed' && tEntry.score >= thresholds.highUnconfirmed);
        if (!eligibleTruth) continue;
        for (const mEntry of mc._qualifyingAtomicWins) {
          const wT = tEntry.win;
          const wM = mEntry.win;
          if (!wT.text.includes(wM.text) && !wM.text.includes(wT.text)) {
            foundContradiction = {
              rubricId: r.id,
              misconceptionId: mc.misconceptionId,
              truthScore: tEntry.score,
              misconceptionScore: mEntry.score,
            };
            break;
          }
        }
        if (foundContradiction) break;
      }
      if (foundContradiction) break;
    }
    if (foundContradiction) {
      contradictions.push(foundContradiction);
    }
  }

  // Sibling-clause exclusivity for unconfirmed matches
  for (const r of rubric) {
    const rr = rubricResults[r.id];
    if (rr.status !== 'addressed') continue;
    if (!rr._authoredCues || rr.cueConfirmed || rr.tier === 'math' || rr.tier === 'fast') continue;
    const blockedBySibling = rubric.some((rOther) => {
      if (rOther.id === r.id) return false;
      const rrOther = rubricResults[rOther.id];
      if (!rrOther.cueConfirmed || rrOther.score < rr.score + 0.08) return false;
      if (!rr._win || !rrOther._win) return false;
      const sameWindow = rr._win.winIndex === rrOther._win.winIndex;
      if (!sameWindow && atomicWindowCount > 1) return false;
      const hasDisjointUnconfirmed = rr._nonVetoedHighUnconfirmedWins.some(
        (w) => !windowsOverlap(w, rrOther._win)
      );
      return !hasDisjointUnconfirmed;
    });
    if (blockedBySibling) {
      rr.status = 'partial';
    }
  }

  // Determine triggered misconceptions (anchor/faultMath beats competing truth, or safe guard-fail mapping)
  const matchedMisconceptions = [];
  const seenMcIds = new Set();

  for (const m of misconceptionRubric) {
    const mr = misconceptionResults[m.misconceptionId];
    if (mr.score < thresholds.misconceptionHigh || mr.guardFailed) continue;
    const competing = m.competesWith?.length
      ? rubric.filter((r) => m.competesWith.includes(r.id))
      : rubric;
    const anyCompetingAddressed = competing.some((r) => rubricResults[r.id]?.status === 'addressed');
    if (!anyCompetingAddressed || mr.tier === 'fault-math') {
      seenMcIds.add(m.misconceptionId);
      matchedMisconceptions.push({
        misconceptionId: m.misconceptionId,
        score: mr.score,
        source: mr.tier,
        winIndex: mr.winIndex,
      });
    }
  }

  for (const r of rubric) {
    const rr = rubricResults[r.id];
    const mcId = r.onGuardFailMisconceptionId;
    if (
      !mcId
      || seenMcIds.has(mcId)
      || !rr.guardFailed
      || rr.status === 'addressed'
      || rr.rawScore < thresholds.low
    ) {
      continue;
    }
    if (misconceptionResults[mcId]?.guardVetoed) continue;
    const vetoedWin = rr._vetoedWin || rr._win;
    const isOtherAddressedWin = vetoedWin && rubric.some((rOther) => {
      if (rOther.id === r.id) return false;
      const rrOther = rubricResults[rOther.id];
      return rrOther.status === 'addressed'
        && rrOther._win
        && rrOther.score >= rr.rawScore
        && windowsOverlap(vetoedWin, rrOther._win);
    });
    if (isOtherAddressedWin) continue;

    seenMcIds.add(mcId);
    matchedMisconceptions.push({
      misconceptionId: mcId,
      score: Math.max(misconceptionResults[mcId]?.score ?? 0, thresholds.misconceptionHigh),
      source: `guard:${rr.guardReason}`,
      winIndex: rr.winIndex,
    });
  }
  matchedMisconceptions.sort((a, b) => b.score - a.score);

  // Strip internal references before returning
  for (const rr of Object.values(rubricResults)) {
    delete rr._win;
    delete rr._vetoedWin;
    delete rr._qualifyingAtomicWins;
    delete rr._nonVetoedHighUnconfirmedWins;
    delete rr._authoredCues;
  }
  for (const mr of Object.values(misconceptionResults)) {
    delete mr._win;
    delete mr._qualifyingAtomicWins;
  }

  // 5. Two-Axis Output (conceptual + optional formal) & Routing Signal
  const addressedCount = rubric.filter((r) => rubricResults[r.id].status === 'addressed').length;
  const requiredPoints = rubric.filter((r) => r.required !== false);
  const allRequiredAddressed = requiredPoints.length > 0
    && requiredPoints.every((r) => rubricResults[r.id].status === 'addressed');
  const missingPoints = rubric.filter((r) => rubricResults[r.id].status !== 'addressed');
  const missingIds = missingPoints.map((r) => r.id);

  const conceptualPassed = allRequiredAddressed
    && matchedMisconceptions.length === 0
    && contradictions.length === 0;

  let formal = null;
  if (itemSpec?.formalOverlay) {
    const { formatChecks, wordLimit, minFormatScore = 1.0, minWordLimitScore = 1.0 } = itemSpec.formalOverlay;
    const checks = formatChecks?.length ? evaluateFormatChecks(trimmed, formatChecks) : [];
    const formatScore = formatChecks?.length ? scoreFormatChecks(trimmed, formatChecks) : null;
    const wordLimitScore = wordLimit ? scoreWordLimit(trimmed, wordLimit) : null;
    const formatOk = formatScore === null || formatScore >= minFormatScore;
    const wordOk = wordLimitScore === null || wordLimitScore >= minWordLimitScore;
    formal = {
      passed: formatOk && wordOk,
      formatScore,
      wordLimitScore,
      checks,
    };
  }

  let routingSignal;
  let matchedMisconceptionId = null;
  let attemptAction = null;

  if (contradictions.length > 0) {
    routingSignal = 'SHOTGUN_CONTRADICTION';
    matchedMisconceptionId = contradictions[0].misconceptionId;
  } else if (matchedMisconceptions.length > 0) {
    routingSignal = 'MISCONCEPTION_MATCH';
    matchedMisconceptionId = matchedMisconceptions[0].misconceptionId;
  } else if (conceptualPassed) {
    routingSignal = 'CONCEPTUAL_PASS';
  } else if (addressedCount >= 1) {
    routingSignal = 'PARTIAL_MISSING_LINK';
  } else {
    routingSignal = 'AMBIGUOUS_CLARIFY_OR_FALLBACK';
    attemptAction = (options.attempt ?? 1) === 1 ? 'SHOW_CLARIFY_PROMPT' : 'SHOW_FALLBACK_CHOICES';
  }

  const formalOverlayNeeded = routingSignal === 'CONCEPTUAL_PASS'
    && Boolean(itemSpec?.formalOverlay && formal && !formal.passed);

  return {
    routingSignal,
    matchedMisconceptionId,
    matchedMisconceptions,
    contradictions,
    formalOverlayNeeded,
    attemptAction,
    conceptual: {
      passed: conceptualPassed,
      score: rubric.length ? addressedCount / rubric.length : 0,
      addressedCount,
      totalCount: rubric.length,
      points: rubricResults,
      missingIds,
      nextMissingProbe: pickProbeForPoint(missingPoints[0]),
    },
    formal,
    misconceptions: misconceptionResults,
    chainWarnings,
    thresholds,
  };
}
