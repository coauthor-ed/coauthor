/**
 * rewriteCourseModule.js — Acorn AST rewriter for course-bundle ES modules
 * (`simulations/**`, `renderers/**`) running inside the opaque-origin VFS.
 *
 * Rewrites:
 *   - Static relative `import` / `export ... from './x.js'` -> virtual URL
 *     `https://coauthor-vfs.invalid/_course/<bundleId>/<resolvedRelPath>`
 *   - Dynamic `import(expr)` -> `globalThis.__coauthorVfsImport("<selfUrl>", expr)`
 *   - `import.meta` -> `({url:"<selfUrl>"})`
 *
 * Bare engine specifiers (`lit`, `core/...`, `simulations/base/...`, `vendor/...`)
 * are preserved untouched so the sandbox's single `<script type="importmap">`
 * resolves them to `<APP_ROOT>/...`. Comments, JSDoc examples, and string
 * literals are never modified because Acorn parses real JS AST nodes only.
 */
import * as acorn from '../../vendor/acorn.js';

export const VFS_ORIGIN = 'https://coauthor-vfs.invalid';

/**
 * @param {{
 *   source: string,
 *   relPath: string,
 *   bundleId: string,
 *   vfsOrigin?: string,
 *   parse?: Function,
 * }} opts
 * @returns {{ code: string, selfUrl: string, deps: Set<string>, parsed: boolean }}
 */
export function rewriteCourseModule({
  source,
  relPath,
  bundleId,
  vfsOrigin = VFS_ORIGIN,
  parse = acorn.parse,
}) {
  const cleanRel = String(relPath || '').replace(/^\/+/, '');
  const selfUrl = `${vfsOrigin}/_course/${bundleId}/${cleanRel}`;
  const deps = new Set();

  let ast;
  try {
    ast = parse(source, { ecmaVersion: 'latest', sourceType: 'module', allowHashBang: true });
  } catch {
    try {
      ast = parse(source, { ecmaVersion: 'latest', sourceType: 'script', allowHashBang: true });
    } catch {
      return { code: source, selfUrl, deps, parsed: false };
    }
  }

  const selfLit = JSON.stringify(selfUrl);
  const edits = [];

  const rewriteStatic = (node) => {
    const src = node?.source;
    if (!src || src.type !== 'Literal' || typeof src.value !== 'string') return;
    if (/^\.\.?\//.test(src.value)) {
      const resolved = new URL(src.value, selfUrl).href;
      deps.add(resolved);
      edits.push({ start: src.start, end: src.end, text: JSON.stringify(resolved) });
    }
  };

  const seen = new Set();
  const walk = (node) => {
    if (!node || typeof node.type !== 'string' || seen.has(node)) return;
    seen.add(node);

    switch (node.type) {
      case 'ImportDeclaration':
      case 'ExportAllDeclaration':
        rewriteStatic(node);
        break;
      case 'ExportNamedDeclaration':
        if (node.source) rewriteStatic(node);
        break;
      case 'ImportExpression':
        if (node.source) {
          if (node.source.type === 'Literal' && typeof node.source.value === 'string' && /^\.\.?\//.test(node.source.value)) {
            deps.add(new URL(node.source.value, selfUrl).href);
          }
          edits.push({
            start: node.start,
            end: node.source.start,
            text: `globalThis.__coauthorVfsImport(${selfLit},`,
          });
        }
        break;
      case 'MetaProperty':
        if (node.meta?.name === 'import') {
          edits.push({ start: node.start, end: node.end, text: `({url:${selfLit}})` });
        }
        break;
      default:
        break;
    }

    for (const key of Object.keys(node)) {
      if (key === 'type' || key === 'start' || key === 'end') continue;
      const v = node[key];
      if (Array.isArray(v)) {
        for (const c of v) if (c && typeof c.type === 'string') walk(c);
      } else if (v && typeof v.type === 'string') {
        walk(v);
      }
    }
  };

  walk(ast);

  edits.sort((a, b) => b.start - a.start);
  let code = source;
  for (const e of edits) {
    code = code.slice(0, e.start) + e.text + code.slice(e.end);
  }
  return { code, selfUrl, deps, parsed: true };
}
