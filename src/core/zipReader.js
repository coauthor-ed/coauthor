/**
 * zipReader.js — pure-browser ZIP reader and CoAuthor course bundle extractor.
 * Zero external dependencies: uses native DecompressionStream('deflate-raw')
 * for DEFLATE (method 8) and direct slices for STORE (method 0).
 */

export const MAX_FILES = 2000;
export const MAX_TOTAL_BYTES = 150 * 1024 * 1024; // 150 MB uncompressed cap
const WRITE_CHUNK_BYTES = 32 * 1024;
const ALLOWED_EXT = /\.(json|m?js|md|css|svg|png|jpe?g|webp|gif|mp3|ogg|wav|woff2?|ttf|txt|csv)$/i;
const SKIP_DIR = /(^|\/)(__MACOSX|source|_work|build|steer|gates-last|\.git|old-artifacts|node_modules)(\/|$)/i;
const SKIP_FILE = /(^|\/)(COURSE-BRIEF|FIGURES|GENERATION-LOG|OUTLINE|README|NOTES)\.md$|(^|\/)(review-notes\.json|\.DS_Store)$/i;

const td = new TextDecoder('utf-8');
const te = new TextEncoder();

export function base64ToBytes(b64) {
  const clean = String(b64 || '').replace(/\s+/g, '');
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function bytesToBase64(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function sizeLimitMessage(maxTotalBytes) {
  return maxTotalBytes === MAX_TOTAL_BYTES
    ? 'ZIP uncompressed size exceeds the 150 MB preview limit.'
    : `ZIP uncompressed size exceeds the ${maxTotalBytes} byte preview limit.`;
}

async function inflateRaw(compressed, maxBytes = MAX_TOTAL_BYTES, limitMsg = sizeLimitMessage(maxBytes)) {
  if (typeof DecompressionStream !== 'function') {
    throw new Error('This browser does not support native ZIP decompression (DecompressionStream).');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const reader = ds.readable.getReader();
  let aborted = false;

  // Feed compressed input in bounded chunks so backpressure + early cancel stop
  // a DEFLATE bomb immediately without buffering unbounded decompressed output.
  const writeP = (async () => {
    for (let off = 0; off < compressed.byteLength; off += WRITE_CHUNK_BYTES) {
      if (aborted) return;
      // eslint-disable-next-line no-await-in-loop
      await writer.write(compressed.subarray(off, Math.min(off + WRITE_CHUNK_BYTES, compressed.byteLength)));
    }
    if (!aborted) await writer.close();
  })();
  writeP.catch(() => {});

  const chunks = [];
  let total = 0;
  try {
    // eslint-disable-next-line no-constant-condition
    while (true) {
      // eslint-disable-next-line no-await-in-loop
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        aborted = true;
        await reader.cancel().catch(() => {});
        writer.abort().catch(() => {});
        throw new Error(limitMsg);
      }
      chunks.push(value);
    }
    await writeP;
  } catch (err) {
    aborted = true;
    await reader.cancel().catch(() => {});
    writer.abort().catch(() => {});
    throw err;
  }

  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.byteLength;
  }
  return out;
}

function findEocd(view) {
  const len = view.byteLength;
  const minPos = Math.max(0, len - 65557);
  for (let i = len - 22; i >= minPos; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      const commentLen = view.getUint16(i + 20, true);
      if (i + 22 + commentLen === len) return i;
    }
  }
  return -1;
}

export function sanitizeRelPath(raw) {
  const s = String(raw || '').replace(/\\/g, '/').replace(/^\.\//, '');
  if (!s || s.startsWith('/') || s.includes('\0') || s.length > 260) return null;
  const parts = s.split('/').filter(Boolean);
  if (!parts.length || parts.some((p) => p === '..' || p === '.')) return null;
  return parts.join('/');
}

/**
 * Unzips a standard ZIP Uint8Array into [{ path, bytes }].
 * Uses the Central Directory so data descriptors (bit 3) work cleanly.
 * Enforces both declared and actual decompressed byte budgets so spoofed
 * Central Directory sizes cannot bypass MAX_TOTAL_BYTES (ZIP bomb defense).
 */
export async function unzipBytes(bytes, opts = {}) {
  const maxFiles = Number.isFinite(opts.maxFiles) && opts.maxFiles > 0 ? opts.maxFiles : MAX_FILES;
  const maxTotalBytes = Number.isFinite(opts.maxTotalBytes) && opts.maxTotalBytes >= 0 ? opts.maxTotalBytes : MAX_TOTAL_BYTES;
  const limitMsg = sizeLimitMessage(maxTotalBytes);

  const buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const eocd = findEocd(view);
  if (eocd < 0) throw new Error('Not a valid ZIP archive (missing end-of-central-directory record).');

  const cdCount = view.getUint16(eocd + 10, true);
  const cdOffset = view.getUint32(eocd + 16, true);
  if (cdCount > maxFiles) throw new Error(`ZIP has too many files (${cdCount}, max ${maxFiles}).`);

  const entries = [];
  let pos = cdOffset;
  let declaredTotal = 0;
  let actualTotal = 0;

  for (let i = 0; i < cdCount; i++) {
    if (pos + 46 > buf.byteLength || view.getUint32(pos, true) !== 0x02014b50) {
      throw new Error('Corrupt ZIP central directory.');
    }
    const method = view.getUint16(pos + 10, true);
    const compSize = view.getUint32(pos + 20, true);
    const uncompSize = view.getUint32(pos + 24, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localOffset = view.getUint32(pos + 42, true);
    if (pos + 46 + nameLen + extraLen + commentLen > buf.byteLength) {
      throw new Error('Corrupt ZIP central directory.');
    }
    const rawName = td.decode(buf.subarray(pos + 46, pos + 46 + nameLen));
    pos += 46 + nameLen + extraLen + commentLen;

    if (rawName.endsWith('/')) continue;
    const clean = sanitizeRelPath(rawName);
    if (!clean) continue;

    declaredTotal += uncompSize;
    if (declaredTotal > maxTotalBytes) {
      throw new Error(limitMsg);
    }

    if (localOffset + 30 > buf.byteLength || view.getUint32(localOffset, true) !== 0x04034b50) {
      throw new Error(`Corrupt local header for ${clean}.`);
    }
    const lNameLen = view.getUint16(localOffset + 26, true);
    const lExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    if (dataStart > buf.byteLength || dataStart + compSize > buf.byteLength) {
      throw new Error(`Corrupt entry bounds for ${clean}.`);
    }
    const compSlice = buf.subarray(dataStart, dataStart + compSize);
    const remaining = maxTotalBytes - actualTotal;

    let data;
    if (method === 0) {
      if (compSlice.byteLength > remaining) {
        throw new Error(limitMsg);
      }
      data = compSlice.slice();
    } else if (method === 8) {
      // eslint-disable-next-line no-await-in-loop
      data = await inflateRaw(compSlice, remaining, limitMsg);
    } else {
      throw new Error(`Unsupported ZIP compression method (${method}) for ${clean}.`);
    }
    actualTotal += data.byteLength;
    if (actualTotal > maxTotalBytes) {
      throw new Error(limitMsg);
    }
    entries.push({ path: clean, bytes: data });
  }
  return entries;
}

function strOf(v, fallback = '') {
  if (typeof v === 'string') return v;
  if (v && typeof v.en === 'string') return v.en;
  return fallback;
}

function parseJsonSafe(bytes) {
  try { return JSON.parse(td.decode(bytes)); } catch { return null; }
}

function slugifyId(raw) {
  const s = String(raw || 'draft-course').toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
  return s.slice(0, 64) || 'draft-course';
}

function detectBundleRoot(entries) {
  const paths = entries.map((e) => e.path);
  // 1. Prefer manifest.json (shallowest)
  const manifests = paths.filter((p) => p === 'manifest.json' || p.endsWith('/manifest.json'))
    .sort((a, b) => a.split('/').length - b.split('/').length);
  if (manifests.length) {
    const m = manifests[0];
    const prefix = m === 'manifest.json' ? '' : m.slice(0, m.length - 'manifest.json'.length);
    const folderName = prefix ? prefix.replace(/\/$/, '').split('/').pop() : '';
    return { prefix, folderName };
  }
  // 2. Fallback: find lessons/ directory (mid-build zip before Stage 4)
  const lessonFile = paths.find((p) => /(^|\/)lessons\/[^/]+\.json$/i.test(p));
  if (lessonFile) {
    const idx = lessonFile.indexOf('lessons/');
    const prefix = idx > 0 ? lessonFile.slice(0, idx) : '';
    const folderName = prefix ? prefix.replace(/\/$/, '').split('/').pop() : '';
    return { prefix, folderName };
  }
  throw new Error('Could not find manifest.json or a lessons/ folder in this archive.');
}

function simSrcOf(block) {
  if (!block || typeof block !== 'object') return '';
  if (block.simulation && typeof block.simulation.src === 'string') return block.simulation.src;
  if (typeof block.src === 'string' && /\.m?js$/i.test(block.src)) return block.src;
  if (block.data && typeof block.data === 'object') return simSrcOf(block.data);
  return '';
}

function markdownRefOf(block) {
  if (!block || typeof block !== 'object') return '';
  if (typeof block.markdownRef === 'string') return block.markdownRef;
  if (typeof block.promptRef === 'string') return block.promptRef;
  if (block.data && typeof block.data === 'object') return markdownRefOf(block.data);
  return '';
}

function blockTitleOf(block, fallback) {
  if (!block || typeof block !== 'object') return fallback;
  return strOf(block.title) || strOf(block.data?.title) || strOf(block.heading) || fallback;
}

/**
 * Turns raw [{ path, bytes }] (from a ZIP or folder upload) into a normalized
 * CoAuthor preview bundle ready for ReviewView's opaque-origin sandbox VFS.
 */
export function extractCourseBundle(rawEntries, opts = {}) {
  const { prefix, folderName } = detectBundleRoot(rawEntries);
  const files = new Map();
  let skippedCount = 0;

  for (const e of rawEntries) {
    if (prefix && !e.path.startsWith(prefix)) continue;
    const rel = prefix ? e.path.slice(prefix.length) : e.path;
    if (!rel || SKIP_DIR.test(rel) || SKIP_FILE.test(rel) || !ALLOWED_EXT.test(rel)) {
      skippedCount++;
      continue;
    }
    files.set(rel, e.bytes);
  }

  if (!files.size) throw new Error('No playable CoAuthor course files found in this archive.');

  // Parse or synthesize manifest.json
  let manifest = files.has('manifest.json') ? parseJsonSafe(files.get('manifest.json')) : null;
  const moduleRefs = [...files.keys()].filter((p) => /^modules\/[^/]+\.json$/i.test(p)).sort();
  const lessonRefsAll = [...files.keys()].filter((p) => /^lessons\/[^/]+\.json$/i.test(p)).sort();
  const testRefs = [...files.keys()].filter((p) => /^tests\/[^/]+\.json$/i.test(p)).sort();
  const bankRefs = [...files.keys()].filter((p) => /^banks\/[^/]+\.json$/i.test(p)).sort();
  const simFiles = [...files.keys()].filter((p) => /^simulations\/.+\.m?js$/i.test(p)).sort();

  const originalBundleId = slugifyId(manifest?.bundleId || folderName || opts.fallbackName || 'draft-course');
  const previewBundleId = `_preview-${originalBundleId}`;

  if (!manifest || typeof manifest !== 'object') {
    manifest = {
      schemaVersion: 1,
      bundleId: previewBundleId,
      title: { en: originalBundleId.replace(/[-_]+/g, ' ') },
      subject: 'science',
      audience: 'school',
      look: 'quill',
      languages: ['en'],
      modules: moduleRefs,
      tests: testRefs,
      banks: bankRefs,
    };
  } else {
    manifest = {
      ...manifest,
      bundleId: previewBundleId,
      modules: Array.isArray(manifest.modules) && manifest.modules.length ? manifest.modules : moduleRefs,
      tests: Array.isArray(manifest.tests) && manifest.tests.length ? manifest.tests : testRefs,
      banks: Array.isArray(manifest.banks) && manifest.banks.length ? manifest.banks : bankRefs,
    };
  }
  files.set('manifest.json', te.encode(JSON.stringify(manifest, null, 2)));

  // Determine ordered lesson refs from modules first, then any standalone lessons
  const orderedLessons = [];
  const seenLesson = new Set();
  const modules = [];
  for (const mRef of manifest.modules || []) {
    const mJson = files.has(mRef) ? parseJsonSafe(files.get(mRef)) : null;
    if (!mJson) continue;
    modules.push({ ref: mRef, id: mJson.id || mRef, title: strOf(mJson.title, mRef) });
    for (const l of Array.isArray(mJson.lessons) ? mJson.lessons : []) {
      const lRef = typeof l === 'string' ? l : (l?.lessonRef || l?.ref || '');
      if (lRef && files.has(lRef) && !seenLesson.has(lRef)) {
        seenLesson.add(lRef);
        orderedLessons.push({ ref: lRef, moduleRef: mRef });
      }
    }
  }
  for (const lRef of lessonRefsAll) {
    if (!seenLesson.has(lRef)) {
      seenLesson.add(lRef);
      orderedLessons.push({ ref: lRef, moduleRef: modules[0]?.ref || '' });
    }
  }

  // Build rich slide metadata index for Review Bar note-pinning
  const lessons = orderedLessons.map(({ ref, moduleRef }, idx) => {
    const lJson = parseJsonSafe(files.get(ref)) || {};
    const rawBlocks = Array.isArray(lJson.blocks) ? lJson.blocks : [];
    const slides = rawBlocks.map((entry, sIdx) => {
      const blockRef = typeof entry === 'string' ? entry : (entry?.blockRef || entry?.ref || '');
      const bJson = blockRef && files.has(blockRef) ? parseJsonSafe(files.get(blockRef)) : (typeof entry === 'object' ? entry : null);
      return {
        index: sIdx,
        blockRef,
        type: bJson?.type || entry?.type || '',
        title: blockTitleOf(bJson, `Slide ${sIdx + 1}`),
        markdownRef: markdownRefOf(bJson),
        simSrc: simSrcOf(bJson),
      };
    });
    const codeMatch = /les-?(\d+)/i.exec(ref) || /L(\d+)/i.exec(lJson.id || '');
    const code = codeMatch ? `L${String(codeMatch[1]).padStart(2, '0')}` : `L${String(idx + 1).padStart(2, '0')}`;
    return {
      code,
      id: lJson.id || ref,
      ref,
      moduleRef,
      title: strOf(lJson.title, `${code} (${ref})`),
      slides,
    };
  });

  const tests = [...new Set([...(manifest.tests || []), ...(manifest.banks || [])])]
    .filter((ref) => files.has(ref))
    .map((ref) => {
      const tJson = parseJsonSafe(files.get(ref)) || {};
      return {
        ref,
        id: tJson.id || ref,
        title: strOf(tJson.title, ref.split('/').pop()),
        kind: ref.startsWith('banks/') ? 'bank' : 'test',
      };
    });

  return {
    bundleId: previewBundleId,
    originalBundleId,
    title: strOf(manifest.title, originalBundleId),
    look: manifest.look || 'quill',
    manifest,
    files,
    lessons,
    modules,
    tests,
    stats: {
      fileCount: files.size,
      lessonCount: lessons.length,
      simCount: simFiles.length,
      testCount: tests.length,
      skippedCount,
    },
  };
}
