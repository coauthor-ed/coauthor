/**
 * importMapDef.js — canonical engine import-map table shared by:
 *   1. `index.html`'s `<script type="importmap">` (enforced by `test/unit/importMapSync.test.mjs`)
 *   2. `src/sandbox/sandboxBoot.js` (resolved against `<APP_ROOT>/` before first module import)
 */

export const ENGINE_IMPORT_MAP = Object.freeze({
  lit: './vendor/lit.js',
  idb: './vendor/idb.js',
  'core/': './src/core/',
  'registry/': './src/registry/',
  'blocks/': './src/plugins/blocks/',
  'questions/': './src/plugins/questions/',
  'simulations/base/': './src/simulations/base/',
  'vendor/': './vendor/',
});
