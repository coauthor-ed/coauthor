// Practice view: pieces that exist only in the app (not in the prototype): the real
// question host, loading, empty and plain (Daily review) screens.
export default String.raw`
:host { margin: 0 calc(-1 * var(--space-4, 16px)); }
.run-loading { flex: 1; display: grid; place-items: center; min-height: 200px; padding: 24px; color: var(--text-muted); }
.qhost { min-height: 120px; }
.qhost > * { display: block; }
.q-fail { padding: 16px; border-radius: 14px; background: var(--bg-panel); color: var(--text-soft); font-weight: 600; }
.pick-first { margin: 0 0 8px; text-align: center; color: var(--text-soft); font-weight: 600; font-size: .92rem; }
.run-empty { justify-content: center; padding: 24px 16px; }
.empty-in { max-width: 520px; padding: 24px 20px; display: grid; gap: 12px; text-align: center; }
.empty-in h1 { font-size: 1.5rem; }
.empty-in p { color: var(--text-soft); }

/* ---- plain: the calm Daily review. Same records; no companion, no lamps art. ---- */
.run.is-plain .qscroll { width: 100%; max-width: 760px; margin: 0 auto; }
.run.is-plain .qfoot { width: 100%; max-width: 760px; margin: 0 auto; }
.run.is-plain .run-layout { background: var(--bg-base); }
.review-bar { height: 6px; margin: 0 12px; border-radius: 3px; background: var(--bg-panel); overflow: hidden; }
.review-bar i { display: block; height: 100%; width: 100%; transform-origin: left; transform: scaleX(var(--v, 0)); background: var(--primary-color); transition: transform .4s var(--ease-settle); }
.run.is-plain .fb-ico .ico { color: var(--text-muted); }
.review { padding: 24px 16px 32px; }
.review-in { width: 100%; max-width: 640px; margin: 0 auto; display: grid; gap: 16px; }
.review-card { padding: 20px; display: grid; gap: 12px; }
.review-card h1 { font-size: 1.6rem; }
.review-card h2 { font-size: 1.15rem; }
.review-meta { color: var(--text-soft); }
.review-facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px; }
.review-fact { padding: 14px; border-radius: 14px; background: var(--bg-panel); display: grid; gap: 2px; }
.review-fact b { font-family: var(--font-heading); font-size: 1.5rem; font-weight: 600; }
.review-fact span { color: var(--text-soft); font-size: .9rem; }
.review-list { margin: 0; padding: 0; list-style: none; display: grid; gap: 10px; }
.review-list li { padding: 12px 14px; border-radius: 12px; border: 1px solid var(--border-color); display: grid; gap: 4px; }
.review-list .mix-a { color: var(--success-text); font-weight: 600; }

/* ---- C2: the surprise jar (practice home, end screens) ---- */
.pjar-card { display: block; }
.pjar-card surprise-jar, .pjar-end surprise-jar, .pjar-sheet surprise-jar { margin: 0; }
.pjar-empty { margin: 0; color: var(--text-soft); font-weight: 600; line-height: 1.45; }
.pjar-end { padding: 16px; display: grid; gap: 8px; }
.pjar-end-h { margin: 0; font-size: 1.15rem; line-height: 1.3; }
.pjar-end-p { margin: 0; color: var(--text-soft); font-weight: 600; line-height: 1.45; }
.pjar-end surprise-jar { margin-top: 6px; }
.pjar-chip.is-ready { border-color: var(--accent-gold); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent-gold) 40%, transparent); animation: pjar-glow 2.4s ease-in-out 3; }
@keyframes pjar-glow { 50% { box-shadow: 0 0 0 6px color-mix(in srgb, var(--accent-gold) 22%, transparent); } }
@media (prefers-reduced-motion: reduce) { .pjar-chip.is-ready { animation: none; } }
`;
