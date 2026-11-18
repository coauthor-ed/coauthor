// Generated from the approved Q-94 prototype CSS (chai.css). Plain CSS text; no backticks inside.
export default String.raw`
/* Chai rig: poses by data-pose, idle life by CSS. Transform and opacity only. */
.chai { display: block; width: 100%; height: auto; overflow: visible; --al: 14deg; --ar: -36deg; }
.chai * { transform-box: view-box; }
.chai .c-all { transform-origin: 120px 276px; }
.chai .c-tail { transform-origin: 96px 246px; transition: transform .5s var(--ease-spring); animation: c-tail 3.6s ease-in-out var(--idle-n, 3); }
.chai .c-torso { transform-origin: 120px 266px; animation: c-breathe 3.2s ease-in-out var(--idle-n, 3); }
.chai .c-head { transform-origin: 120px 168px; transition: transform .45s var(--ease-spring); }
.chai .c-ear { transition: transform .4s var(--ease-spring); }
.chai .c-ear-l { transform-origin: 82px 66px; animation: c-ear 6.4s ease-in-out 2; }
.chai .c-ear-r { transform-origin: 158px 66px; }
.chai .c-arm { transition: transform .5s var(--ease-spring); }
.chai .c-arm-l { transform-origin: 85px 187px; transform: rotate(var(--al)); }
.chai .c-arm-r { transform-origin: 155px 187px; transform: rotate(var(--ar)); }
.chai .c-brow { transition: transform .35s var(--ease-spring); }
.chai .c-brow-l { transform-origin: 92px 87px; }
.chai .c-brow-r { transform-origin: 148px 87px; }
.chai .c-eyes-open { transition: transform .3s var(--ease-settle); }
.chai .c-eye { transform-box: fill-box; transform-origin: center; animation: c-blink 4.8s var(--idle-n, 3); }
.chai .c-lantern, .chai .c-cup { transform-box: view-box; transform-origin: 0 0; transition: transform .5s var(--ease-spring); }
.chai .c-lantern { transform: rotate(calc(var(--ar) * -1)); }
.chai .c-cup { transform: rotate(calc(var(--al) * -1)); }
.chai .c-lantern-glow { transform-box: fill-box; transform-origin: center; animation: c-glow 2.6s ease-in-out var(--idle-n, 3); }
.chai .c-lantern-hot { transform-box: fill-box; transform-origin: center bottom; animation: c-flick 1.3s ease-in-out var(--idle-n, 3); }
.chai .c-steam { animation: c-steam 2.4s ease-in-out var(--idle-n, 3) both; }

/* what shows per pose */

.chai .c-eyes-joy, .chai .c-m-open, .chai .c-m-soft, .chai .c-m-hmm, .chai .c-cup, .chai .c-dots { opacity: 0; transition: opacity .18s; }
.chai .c-eyes-open, .chai .c-m-smile { transition: opacity .18s, transform .3s var(--ease-settle); }

/* wave: left paw up, small wave */
.chai[data-pose="wave"] { --al: 142deg; }
.chai[data-pose="wave"] .c-arm-l { animation: c-wave 1.1s ease-in-out var(--idle-n, 3); }
.chai[data-pose="wave"] .c-m-smile { opacity: 0; }
.chai[data-pose="wave"] .c-m-open { opacity: 1; }
.chai[data-pose="wave"] .c-head { transform: rotate(-3deg); }

/* cheer: both paws up, lantern high, eyes closed with joy */
.chai[data-pose="cheer"] { --al: 132deg; --ar: -128deg; }
.chai[data-pose="cheer"] .c-eyes-open, .chai[data-pose="cheer"] .c-m-smile { opacity: 0; }
.chai[data-pose="cheer"] .c-eyes-joy, .chai[data-pose="cheer"] .c-m-open { opacity: 1; }
.chai[data-pose="cheer"] .c-tail { transform: rotate(14deg); }
.chai[data-pose="cheer"] .c-brow-l { transform: translateY(-5px) rotate(-8deg); }
.chai[data-pose="cheer"] .c-brow-r { transform: translateY(-5px) rotate(8deg); }
.chai[data-pose="cheer"] .c-head { transform: translateY(-3px); }

/* proud: lantern held up, calm smile (end of a run, a badge) */
.chai[data-pose="proud"] { --ar: -128deg; }
.chai[data-pose="proud"] .c-eyes-open, .chai[data-pose="proud"] .c-m-smile { opacity: 0; }
.chai[data-pose="proud"] .c-eyes-joy, .chai[data-pose="proud"] .c-m-soft { opacity: 1; }
.chai[data-pose="proud"] .c-tail { transform: rotate(8deg); }

/* think: paw to chin, eyes up and aside, three thought dots */
.chai[data-pose="think"] { --al: -165deg; }
.chai[data-pose="think"] .c-head { transform: rotate(5deg); }
.chai[data-pose="think"] .c-eyes-open { transform: translate(3.5px, -3.5px); }
.chai[data-pose="think"] .c-brow-l { transform: translateY(-5px) rotate(-10deg); }
.chai[data-pose="think"] .c-brow-r { transform: translateY(1px) rotate(6deg); }
.chai[data-pose="think"] .c-m-smile { opacity: 0; }
.chai[data-pose="think"] .c-m-hmm { opacity: 1; }
.chai[data-pose="think"] .c-dots { opacity: 1; }
.chai[data-pose="think"] .c-dots circle { transform-box: fill-box; transform-origin: center; animation: c-dot 1.8s ease-in-out var(--idle-n, 3); }
.chai[data-pose="think"] .c-dots circle:nth-child(2) { animation-delay: .2s; }
.chai[data-pose="think"] .c-dots circle:nth-child(3) { animation-delay: .4s; }
.chai[data-pose="think"] .c-tail { transform: rotate(-6deg); }
.chai[data-pose="think"] .c-ear-r { transform: rotate(8deg); }

/* comfort: head to one side, soft eyes, a warm cup held out. Never sad. */
.chai[data-pose="comfort"] .c-head { transform: rotate(-7deg) translateY(1px); }
.chai[data-pose="comfort"] { --al: -70deg; --ar: -28deg; }
.chai[data-pose="comfort"] .c-cup { opacity: 1; }
.chai[data-pose="comfort"] .c-eye circle:first-of-type { r: 3.9px; }
.chai[data-pose="comfort"] .c-m-smile { opacity: 0; }
.chai[data-pose="comfort"] .c-m-soft { opacity: 1; }
.chai[data-pose="comfort"] .c-brow-l { transform: translateY(-3px) rotate(14deg); }
.chai[data-pose="comfort"] .c-brow-r { transform: translateY(-3px) rotate(-14deg); }
.chai[data-pose="comfort"] .c-ear-l { transform: rotate(-9deg); animation: none; }
.chai[data-pose="comfort"] .c-ear-r { transform: rotate(9deg); }
.chai[data-pose="comfort"] .c-tail { transform: rotate(-4deg); }

/* light: the lantern held out to light a lamp */
.chai[data-pose="light"] { --ar: -84deg; }
.chai[data-pose="light"] .c-head { transform: rotate(4deg); }
.chai[data-pose="light"] .c-eyes-open { transform: translate(3px, 0); }

/* walk: a small swing, used while Chai moves along the trail */
.chai[data-pose="walk"] .c-arm-l { animation: c-swing-l .46s ease-in-out infinite; }
.chai[data-pose="walk"] { --ar: -42deg; }
.chai[data-pose="walk"] .c-head { transform: rotate(3deg); }

@keyframes c-tail { 0%, 100% { rotate: 0deg; } 50% { rotate: 4deg; } }
@keyframes c-breathe { 0%, 100% { transform: scale(1, 1); } 50% { transform: scale(1.012, 1.022); } }
@keyframes c-ear { 0%, 88%, 100% { rotate: 0deg; } 91% { rotate: -9deg; } 94% { rotate: 3deg; } }
@keyframes c-blink { 0%, 94%, 100% { transform: scaleY(1); } 97% { transform: scaleY(0.08); } }
@keyframes c-glow { 0%, 100% { transform: scale(1); opacity: 1; } 50% { transform: scale(1.12); opacity: .82; } }
@keyframes c-flick { 0%, 100% { transform: scale(1, 1); } 40% { transform: scale(0.9, 1.12); } 70% { transform: scale(1.06, 0.94); } }
@keyframes c-steam { 0%, 100% { translate: 0 0; opacity: .9; } 50% { translate: 0 -4px; opacity: .45; } }
@keyframes c-wave { 0%, 100% { rotate: 0deg; } 50% { rotate: 22deg; } }
@keyframes c-swing-l { 0%, 100% { rotate: 18deg; } 50% { rotate: -18deg; } }
@keyframes c-dot { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.18); } }

@media (prefers-reduced-motion: reduce) {
  .chai *, .chai { animation: none !important; transition: none !important; }
}
`;
