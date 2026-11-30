/**
 * The comic look's LookProfile (packs/look/comic/SPEC.md). Same numbers as quill for now: the
 * comic look is carried by its token css (src/looks/comic/look.css), never the profile. Exporting
 * only the keys that differ from quill.js; none yet. The file exists so a harness or a content repo
 * (no engine, no --look-profile-comic) finds a profile for ?look=comic / --look comic instead of a 404.
 */
export default {
  id: 'comic',
};
