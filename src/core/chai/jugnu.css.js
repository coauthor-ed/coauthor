// Generated from the approved Q-94 prototype CSS (jugnu.css). Plain CSS text; no backticks inside.
export default String.raw`
/* Jugnu rig: poses by data-pose, idle life by CSS. Transform and opacity only. */
.jugnu { display: block; width: 100%; height: auto; overflow: visible; --al: 38deg; --ar: -38deg; }
.jugnu * { transform-box: view-box; }
.jugnu .j-all { transform-origin: 120px 200px; }
.jugnu .j-float { animation: j-bob 2.6s ease-in-out var(--idle-n, 3); }
.jugnu .j-shadow { transform-origin: 120px 286px; animation: j-shadow 2.6s ease-in-out var(--idle-n, 3); }
.jugnu .j-halo { transform-origin: 120px 214px; animation: j-halo 2.8s ease-in-out var(--idle-n, 3); transition: opacity .4s; }
.jugnu .j-hot { transform-origin: 120px 228px; animation: j-hot 1.9s ease-in-out var(--idle-n, 3); }
.jugnu .j-wing-l { transform-origin: 100px 160px; animation: j-flap-l .5s ease-in-out 6 alternate both; }
.jugnu .j-wing-r { transform-origin: 140px 160px; animation: j-flap-r .5s ease-in-out 6 alternate both; }
.jugnu .j-head { transform-origin: 120px 150px; transition: transform .45s var(--ease-spring); }
.jugnu .j-ant { transition: transform .45s var(--ease-spring); }
.jugnu .j-ant-l { transform-origin: 100px 62px; }
.jugnu .j-ant-r { transform-origin: 140px 62px; }
.jugnu .j-tip { transform-box: fill-box; transform-origin: center; animation: j-tip 2.2s ease-in-out var(--idle-n, 3); }
.jugnu .j-ant-r .j-tip { animation-delay: 1.1s; }
.jugnu .j-arm { transition: transform .5s var(--ease-spring); }
.jugnu .j-arm-l { transform-origin: 95px 168px; transform: rotate(var(--al)); }
.jugnu .j-arm-r { transform-origin: 145px 168px; transform: rotate(var(--ar)); }
.jugnu .j-eye { transform-box: fill-box; transform-origin: center; animation: j-blink 5.2s 2; }
.jugnu .j-eyes-open { transition: transform .3s var(--ease-settle), opacity .18s; }

/* what shows per pose */
.jugnu .j-eyes-joy, .jugnu .j-m-open, .jugnu .j-m-o, .jugnu .j-m-soft, .jugnu .j-orb, .jugnu .j-dots, .jugnu .j-rays { opacity: 0; transition: opacity .18s; }
.jugnu .j-m-smile { transition: opacity .18s; }

/* wave: right arm up, small wave */
.jugnu[data-pose="wave"] { --ar: -140deg; }
.jugnu[data-pose="wave"] .j-arm-r { animation: j-wave 1.1s ease-in-out var(--idle-n, 3); }
.jugnu[data-pose="wave"] .j-m-smile { opacity: 0; }
.jugnu[data-pose="wave"] .j-m-open { opacity: 1; }

/* cheer: both arms up, eyes closed with joy, the light bright, short rays */
.jugnu[data-pose="cheer"] { --al: 140deg; --ar: -140deg; }
.jugnu[data-pose="cheer"] .j-eyes-open, .jugnu[data-pose="cheer"] .j-m-smile { opacity: 0; }
.jugnu[data-pose="cheer"] .j-eyes-joy, .jugnu[data-pose="cheer"] .j-m-open, .jugnu[data-pose="cheer"] .j-rays { opacity: 1; }
.jugnu[data-pose="cheer"] .j-ant-l { transform: rotate(-10deg); }
.jugnu[data-pose="cheer"] .j-ant-r { transform: rotate(10deg); }

/* proud: one arm up, calm smile, eyes closed */
.jugnu[data-pose="proud"] { --ar: -150deg; }
.jugnu[data-pose="proud"] .j-eyes-open, .jugnu[data-pose="proud"] .j-m-smile { opacity: 0; }
.jugnu[data-pose="proud"] .j-eyes-joy, .jugnu[data-pose="proud"] .j-m-soft { opacity: 1; }

/* think: arm to chin, eyes up and aside, one antenna bent, three thought dots */
.jugnu[data-pose="think"] { --al: -158deg; --ar: -24deg; }
.jugnu[data-pose="think"] .j-head { transform: rotate(5deg); }
.jugnu[data-pose="think"] .j-eyes-open { transform: translate(3px, -4px); }
.jugnu[data-pose="think"] .j-ant-r { transform: rotate(34deg); }
.jugnu[data-pose="think"] .j-m-smile { opacity: 0; }
.jugnu[data-pose="think"] .j-m-o, .jugnu[data-pose="think"] .j-dots { opacity: 1; }
.jugnu[data-pose="think"] .j-dots circle { transform-box: fill-box; transform-origin: center; animation: j-dot 1.8s ease-in-out var(--idle-n, 3); }
.jugnu[data-pose="think"] .j-dots circle:nth-child(2) { animation-delay: .2s; }
.jugnu[data-pose="think"] .j-dots circle:nth-child(3) { animation-delay: .4s; }

/* comfort: head to one side, a small warm light held out in both hands. Never sad. */
.jugnu[data-pose="comfort"] { --al: -40deg; --ar: 40deg; }
.jugnu[data-pose="comfort"] .j-head { transform: rotate(-7deg) translateY(2px); }
.jugnu[data-pose="comfort"] .j-orb { opacity: 1; }
.jugnu[data-pose="comfort"] .j-m-smile { opacity: 0; }
.jugnu[data-pose="comfort"] .j-m-soft { opacity: 1; }
.jugnu[data-pose="comfort"] .j-ant-l { transform: rotate(-12deg); }
.jugnu[data-pose="comfort"] .j-ant-r { transform: rotate(12deg); }

/* light: one arm forward, the tail light turned up to show the path */
.jugnu[data-pose="light"] { --ar: -96deg; }
.jugnu[data-pose="light"] .j-head { transform: rotate(4deg); }
.jugnu[data-pose="light"] .j-eyes-open { transform: translate(3px, 0); }
.jugnu[data-pose="light"] .j-halo { animation-duration: 1.4s; }

/* breathe: used on the rest screen. The light grows for 4 s and fades for 4 s. */
.jugnu.is-breathing .j-halo { animation: j-breathe 8s ease-in-out infinite; }
.jugnu.is-breathing .j-float { animation-duration: 8s; }

@keyframes j-bob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-7px); } }
@keyframes j-shadow { 0%, 100% { transform: scale(1); opacity: 1; } 50% { transform: scale(.86); opacity: .7; } }
@keyframes j-halo { 0%, 100% { transform: scale(1); opacity: 1; } 50% { transform: scale(1.1); opacity: .78; } }
@keyframes j-breathe { 0%, 100% { transform: scale(.82); opacity: .55; } 50% { transform: scale(1.28); opacity: 1; } }
@keyframes j-hot { 0%, 100% { opacity: 1; } 50% { opacity: .72; } }
@keyframes j-flap-l { from { transform: rotate(6deg); } to { transform: rotate(-8deg); } }
@keyframes j-flap-r { from { transform: rotate(-6deg); } to { transform: rotate(8deg); } }
@keyframes j-tip { 0%, 100% { transform: scale(1); opacity: 1; } 50% { transform: scale(1.25); opacity: .8; } }
@keyframes j-blink { 0%, 94%, 100% { transform: scaleY(1); } 97% { transform: scaleY(.08); } }
@keyframes j-wave { 0%, 100% { rotate: 0deg; } 50% { rotate: -22deg; } }
@keyframes j-dot { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.18); } }

@media (prefers-reduced-motion: reduce) {
  .jugnu *, .jugnu { animation: none !important; transition: none !important; }
}
`;
