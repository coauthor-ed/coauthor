import { SimScene } from 'simulations/base/kit/SimScene.js';
import {
  W, H, drawBackdrop, drawShadow, drawVignette, drawFace, pill,
  mix, alpha, lighten, darken, rr, font,
} from 'simulations/base/kit/SimLook.js';
import { drawEnergyBars } from 'simulations/base/kit/SimEnergy.js';
import { figureFor, drawFigure } from 'simulations/base/kit/SimFigure.js';
import { reducedMotion } from 'simulations/base/kit/SimAnim.js';
import { stateKey, emitState } from 'simulations/base/SceneWorlds.js';
import {
  GROUND_Y, PPM, X_DECK, X_TOP, X_BOT, RAMP0, CREST0, CREST1, X_END,
  yPx, trackOf, heightAt, slopeAt, accountAt, drawRail, drawHeroBody,
} from './skateTrack.js';

// SkateProblemScene - q-l05-p01, the skate-park trial (P-125 decision-problem pilot).
// A trolley starts from rest at the top of a smooth curved slide, crosses a rough patch,
// then climbs a second smooth ramp. The decision-problem@1 plugin drives it by a plain
// state (DESIGN.md 2.2): applyState({ params, upTo, run, compare, play }).
//   main trolley   plays run.method's own account (the learner's method), else the true account, up to upTo
//   really trolley (outlined) the true run beside it, when the method's claim differs from the truth
//   what-if lane   compare: a ringed trolley on a back lane, with its own bar row
// The motion is the outcome: speed at every x comes from the energy account at x
// (skateTrack.accountAt, the same rules as outcome()), never from a hand-typed number.
// No controls in the canvas: the plugin owns every choice. The scene never celebrates (heroPoint() tells the plugin where).

const DT = 1 / 240;        // s, ride integration step (precomputed once per state)
const SPD = 24;            // px per second per m/s of speed: sets the pace of every ride
const VMIN = 1.2;          // m/s, the slowest a ride is drawn (a start from rest, a stop)
const T_MAX = 4.6;         // s, the longest a state may play (busy() ends well under 6 s)
const LANE = { dx: 7, dy: -15 };   // the what-if lane sits behind the real track
const CARD_X = 482;
const CARD2_X = 286;   // the what-if row's card, when compare is set: beside the main card, clear of the scale
const RULER_X = X_BOT + 10;   // the height scale stands at the foot of the slide, clear of ramp 2 where the trolley climbs
const STEPS = ['start', 's1', 's2', 's3', 'end'];
const SEG = { s1: [X_TOP, X_BOT], s2: [X_BOT, RAMP0], s3: [RAMP0, X_END] };
const PREV = { s2: 's1', s3: 's2' };

// The rule set each method plays by (skateTrack.accountAt).
const TRUE_RULES = {};
const RULES = {
  energy: TRUE_RULES, heat: TRUE_RULES, after: TRUE_RULES, fma: TRUE_RULES,
  freefall: { slide: false },
  conserved: { patch: 'none' },
  forcesub: { patch: 'force' },
  before: { ramp: 'before' },
  force: { ramp: 'force' },
};

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

// a speed for a pill: up to 1 decimal
const fmt1 = (x) => String(Math.round(x * 10) / 10);

export class SkateProblemScene extends SimScene {
  static WIDTH = W;
  static HEIGHT = H;
  static CONTINUOUS = false;
  static BEAT_STEP_MAP = [[{ idx: 0, dwellMs: null }]];
  static DRAGGABLE = false;
  static NOTE_STAGE = -1;
  static CONTROLS = [];
  static ARIA_LABEL = 'A skate park seen from the side. Riya stands on the start deck at the top left. A trolley with a face waits at the lip of a smooth curved slide; at the foot of the slide is a hatched rough patch, then a second smooth ramp with its top marked and a height scale beside it. A card on the right shows the trolley\'s energy as bars: motion K, stored U and heat, with a dashed line for the total it started with. When a method is tried, the solid trolley and its bars follow that method; if the method is wrong, an outlined trolley and a second row of bars marked really show what truly happens. A what-if choice adds a ringed trolley on a lane behind with its own row of bars.';

  static METHODS = {
    energy: { step: 's1' }, freefall: { step: 's1' }, fma: { step: 's1' },
    heat: { step: 's2' }, conserved: { step: 's2' }, forcesub: { step: 's2' },
    after: { step: 's3' }, before: { step: 's3' }, force: { step: 's3' },
  };

  static PARAMS = { m: 2, h: 5, f: 8, d: 8, g: 10, top2: 3, fs: 0, Ls: 10 };

  static UNITS = { U0: 'J', heat: 'J', kAfter: 'J', total: 'J', weight: 'N', vBottom: 'm/s', vAfter: 'm/s', vTop: 'm/s', h2: 'm', stopsAt: 'm' };

  static LABELS = {
    U0: 'energy at the start', vBottom: 'speed at bottom', heat: 'heat made', kAfter: 'K after patch',
    vAfter: 'speed after patch', h2: 'height on ramp 2', total: 'total energy', weight: 'weight',
    stopsAt: 'stops on patch at', vTop: 'speed over the top',
  };

  // Ported AS IS from coauthor/test/unit/fixtures/skateOutcome.mjs (DESIGN.md 2.1 + 10).
  static outcome(params = {}) {
    const p = { ...SkateProblemScene.PARAMS, ...(params || {}) };
    const method = typeof p.method === 'string' ? p.method : null;
    const from = p.from && typeof p.from === 'object' ? p.from : {};
    const n = (k) => {
      const v = Number(p[k]);
      if (!Number.isFinite(v)) throw new Error(`skate outcome: param ${k} is not a number`);
      return v;
    };
    const m = n('m'); const h = n('h'); const f = n('f'); const d = n('d'); const g = n('g');
    const top2 = n('top2'); const fs = n('fs'); const Ls = n('Ls');
    if (m <= 0 || g <= 0) throw new Error('skate outcome: m and g must be > 0');
    if (h < 0 || f < 0 || d < 0 || top2 < 0 || fs < 0 || Ls < 0) throw new Error('skate outcome: lengths and forces must be >= 0');
    if (method && !SkateProblemScene.METHODS[method]) throw new Error(`skate outcome: unknown method ${method}`);
    if (method === 'fma') return { dead: 'no-angle' };
    const speed = (K) => Math.sqrt((2 * Math.max(0, K)) / m);
    const kin = (v) => 0.5 * m * v * v;
    const ecf = (k) => (Number.isFinite(Number(from[k])) && from[k] !== null && from[k] !== '' ? Math.abs(Number(from[k])) : null);

    const U0 = m * g * h;
    const weight = m * g;
    const total = U0;

    // step 1: the slide
    // free fall assumes nothing acts on the slide: its claim makes no slide heat (keeps heat <= total)
    const slideHeat = method === 'freefall' ? 0 : Math.min(fs * Ls, U0);
    let eBottom = U0 - slideHeat;
    let vBottom = speed(eBottom);
    if (method === 'freefall') { vBottom = Math.sqrt(2 * g * h); eBottom = kin(vBottom); }   // free fall ignores the slide's own heat (slideHeat 0 below)
    const fromB = ecf('vBottom');
    if (fromB != null) { vBottom = fromB; eBottom = kin(fromB); }

    // step 2: the rough patch
    const fd = f * d;                       // work done by friction across the patch (J)
    let patchHeat = Math.min(fd, eBottom);
    let stopsAt = null;
    if (eBottom <= 0) stopsAt = 0;
    else if (f > 0 && fd >= eBottom) stopsAt = eBottom / f;
    if (method === 'conserved') { patchHeat = 0; stopsAt = null; }
    if (method === 'forcesub') { patchHeat = Math.min(f, eBottom); stopsAt = null; }   // takes the force (N) away as if it were energy (J)
    const heat = slideHeat + patchHeat;
    let kAfter = eBottom - patchHeat;
    let vAfter = speed(kAfter);
    const fromA = ecf('vAfter');
    if (fromA != null) { vAfter = fromA; kAfter = kin(fromA); }

    // step 3: the second ramp
    let H = kAfter / weight;
    if (method === 'before') H = eBottom / weight;
    if (method === 'force') {
      if (!(f > 0)) return { dead: 'no-force' };
      H = kAfter / f;
    }
    const claim = !!method && method !== 'energy' && method !== 'heat' && method !== 'after';
    const over = H > top2 + 1e-12;
    let h2 = H;
    let vTop = null;
    if (over) {
      vTop = speed(H * weight - weight * top2);
      if (!claim) h2 = top2;
    }
    // the working lines read these: KB = 1/2 m vBottom^2, v2B = vBottom^2, v2A = vAfter^2, kUsed = the energy step 3 uses
    const KB = eBottom, v2B = vBottom * vBottom, v2A = vAfter * vAfter;
    const kUsed = method === 'before' ? eBottom : kAfter;
    const mgTop = weight * top2;
    return { U0, slideHeat, KB, v2B, vBottom, fd, heat, kAfter, v2A, vAfter, kUsed, H, h2, total, weight, mgTop, stopsAt, over, vTop };
  }

  constructor(container, config) {
    super(container, config);
    this._spCancels = [];      // every cancel this.after() returns (none today; kept for the contract)
    this._spView = buildView(null);
    this._ride = this._spView.real;
    this._ghostRide = this._spView.ghost;
    this._cmpRide = this._spView.cmp;
    this._spT = this._spView.T;
    this._spKey = null;
    this._spSent = true;
  }

  /** Deterministic: the frame after applyState(S) depends on S only (DESIGN.md 2.2). */
  applyState(state) {
    for (const cancel of this._spCancels) { try { cancel(); } catch { /* already gone */ } }
    this._spCancels = [];
    const v = buildView(state);
    this._spView = v;
    this._ride = v.real;
    this._ghostRide = v.ghost;
    this._cmpRide = v.cmp;
    const play = !!state?.play && !reducedMotion() && v.T > 0;
    this._spT = play ? 0 : v.T;
    this._spKey = stateKey(state || {});
    this._spSent = false;
    if (!play) this._spSettle();
    this.animateFor?.(play ? v.T * 1000 + 600 : 400);
  }

  busy() { return !!this._spView && this._spT < this._spView.T; }

  /** The real trolley's body centre in scene units, for the plugin's celebrate(x, y) at a find. */
  heroPoint() {
    const v = this._spView;
    if (!v) return null;
    const at = posOf(v.real, this._spT, v.TS);
    return { x: at.x, y: yPx(heightAt(v.T0, at.x)) - 31 };
  }

  update(d) {
    if (!this._spView || this._spT >= this._spView.T) return;
    this._spT = Math.min(this._spView.T, this._spT + d);
    if (this._spT >= this._spView.T) this._spSettle();
  }

  _spSettle() {
    if (this._spSent || this._spKey == null) return;
    this._spSent = true;
    emitState(this, this._spKey);   // sim:state on EventBus + a DOM event on the container
  }

  // -- drawing -------------------------------------------------------------------------

  draw(ctx, c) {
    const v = this._spView;
    const t = this._spT;
    const real = posOf(v.real, t, v.TS);
    const ghost = v.ghost ? posOf(v.ghost, t, v.TS) : null;
    const cmp = v.cmp && !v.cmp.dead ? posOf(v.cmp, t, v.TS) : null;
    drawBackdrop(ctx, c, 'dots', { setting: 'field' });
    this._spPark(ctx, c);
    this._spRuler(ctx, c, v);
    if (v.cmpWorld) this._spLane(ctx, c, v);
    this._spTrack(ctx, c, v, ghost || real);
    this._spMarks(ctx, c, v, ghost);
    this._spRiya(ctx, c, v);
    if (cmp) this._spTrolley(ctx, c, v.cmpWorld.T, v.cmpWorld.P, cmp, { lane: true, rules: v.cmp.rules });
    // the outlined true run is drawn over the learner's trolley when the two meet, so its shorter
    // dashed speed arrow stays visible on top of the solid one
    const meet = ghost && Math.abs(ghost.x - real.x) < 60;
    if (ghost && !meet) this._spTrolley(ctx, c, v.T0, v.P, ghost, { ghost: true, rules: v.ghost.rules });
    this._spTrolley(ctx, c, v.T0, v.P, real, { rules: v.real.rules || TRUE_RULES, ride: v.real, ghostAt: ghost });
    if (meet) this._spTrolley(ctx, c, v.T0, v.P, ghost, { ghost: true, rules: v.ghost.rules });
    drawVignette(ctx, c, 0.6);
    this._spChips(ctx, c, v, real, ghost, cmp);
    this._spCard(ctx, c, v, real, ghost, cmp);
  }

  _spPark(ctx, c) {
    // the far edge of the park: a clipped hedge and two round trees, quiet behind the ramps
    const leaf = mix(c.s3, c.setGroundFar, 0.5);
    const top = GROUND_Y - 40;
    ctx.save();
    for (const [x, r, k] of [[250, 34, 0.0], [300, 26, 0.1], [452, 30, 0.05]]) {
      ctx.fillStyle = darken(c.stroke, 0.25);
      rr(ctx, x - 4, top - r - 4, 8, r + 10, 3); ctx.fill();
      ctx.beginPath(); ctx.arc(x, top - r - 14, r, 0, Math.PI * 2);
      ctx.fillStyle = mix(darken(leaf, 0.08 + k), c.setGroundFar, 0.25); ctx.fill();
      ctx.beginPath(); ctx.arc(x - r * 0.3, top - r - 20, r * 0.45, 0, Math.PI * 2);
      ctx.fillStyle = alpha(lighten(leaf, 0.2), 0.6); ctx.fill();
    }
    ctx.beginPath();
    ctx.moveTo(0, GROUND_Y + 10);
    for (let x = 0; x <= W; x += 20) ctx.quadraticCurveTo(x + 10, top - 8 - 5 * Math.sin(x * 0.07), x + 20, top);
    ctx.lineTo(W, GROUND_Y + 10); ctx.closePath();
    ctx.fillStyle = leaf; ctx.fill();
    // the grass in front, with one cushion shade
    const grass = mix(c.setGround, c.s3, 0.3);
    ctx.fillStyle = grass;
    ctx.fillRect(0, GROUND_Y + 8, W, H - GROUND_Y - 8);
    ctx.fillStyle = darken(grass, 0.1);
    ctx.fillRect(0, GROUND_Y + 40, W, H - GROUND_Y - 40);
    ctx.restore();
  }

  // The height scale at the foot of the slide: one tick per metre, on the track's own height scale.
  // It stands left of the valley so the trolley never climbs over it; the dashed lines carry its readings to ramp 2.
  _spRuler(ctx, c, v) {
    const x = RULER_X;
    const top = Math.max(5, Math.ceil(v.P.top2 + 1), Math.ceil(v.P.h));
    ctx.save();
    ctx.fillStyle = mix(c.stroke, c.label, 0.35);
    rr(ctx, x - 3, yPx(top) - 6, 6, top * PPM + 8, 3); ctx.fill();
    ctx.font = font(c, 700, 20, true);
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (let m = 1; m <= top; m += 1) {
      const y = yPx(m);
      ctx.fillStyle = mix(c.stroke, c.label, 0.5);
      rr(ctx, x - 9, y - 1.5, 12, 3, 1.5); ctx.fill();
      ctx.fillStyle = c.labelMuted;
      ctx.fillText(m === top ? `${m} m` : String(m), x - 13, y + 1);
    }
    ctx.restore();
  }

  // The what-if lane: the compare world's track, thin, behind the real one.
  _spLane(ctx, c, v) {
    const T = v.cmpWorld.T;
    const pts = T.pts.map((q) => ({ x: q.x + LANE.dx, y: q.y - LANE.dy / PPM }));
    drawRail(ctx, c, pts, 5, { band: alpha(mix(c.s5, c.bgSurface, 0.5), 0.55), edge: alpha(c.s5, 0.85), lw: 2.5 });
    // its patch, so a longer or rougher one shows
    const y = yPx(-LANE.dy / PPM);
    if (v.cmpWorld.P.f > 0) {
      ctx.save();
      ctx.strokeStyle = alpha(c.s8, 0.7); ctx.lineWidth = 2;
      for (let x = T.p0; x < T.p1; x += 7) { ctx.beginPath(); ctx.moveTo(x + LANE.dx, y + 4); ctx.lineTo(x + LANE.dx + 5, y - 2); ctx.stroke(); }
      ctx.restore();
    }
  }

  _spTrack(ctx, c, v, real) {
    const T = v.T0, P = v.P, pts = T.pts;
    const concrete = mix(c.bgSurface, c.stroke, 0.32);
    ctx.save();
    // the concrete body of the park: the start deck, the slide, the flat and ramp 2
    ctx.beginPath();
    ctx.moveTo(pts[0].x, yPx(pts[0].y));
    for (const q of pts) ctx.lineTo(q.x, yPx(q.y));
    ctx.lineTo(X_END, GROUND_Y + 12); ctx.lineTo(X_DECK, GROUND_Y + 12); ctx.closePath();
    ctx.fillStyle = concrete; ctx.fill();
    ctx.save(); ctx.clip();
    ctx.fillStyle = darken(concrete, 0.12);                     // shade side, away from the light
    ctx.fillRect(X_DECK, GROUND_Y - 6, X_END - X_DECK, 20);
    ctx.fillStyle = alpha(lighten(concrete, 0.4), 0.5);          // the deck's lit face
    ctx.fillRect(X_DECK, yPx(P.h), 12, P.h * PPM);
    ctx.restore();
    // the deck's ladder at the back
    ctx.strokeStyle = darken(c.stroke, 0.2); ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(X_DECK - 12, GROUND_Y + 8); ctx.lineTo(X_DECK - 12, yPx(P.h) + 4);
    ctx.moveTo(X_DECK - 2, GROUND_Y + 8); ctx.lineTo(X_DECK - 2, yPx(P.h) + 4); ctx.stroke();
    ctx.lineWidth = 2.5;
    for (let y = GROUND_Y - 10; y > yPx(P.h) + 8; y -= 18) { ctx.beginPath(); ctx.moveTo(X_DECK - 12, y); ctx.lineTo(X_DECK - 2, y); ctx.stroke(); }
    ctx.restore();

    drawRail(ctx, c, pts, 9);

    // the rough patch: hatched, and warm where the trolley has already crossed it (heat made)
    if (T.p1 > T.p0) {
      const y = GROUND_Y;
      ctx.save();
      rr(ctx, T.p0, y - 4, T.p1 - T.p0, 12, 4);
      ctx.fillStyle = P.f > 0 ? mix(c.bgSurface, c.s8, 0.28) : mix(c.bgSurface, c.stroke, 0.2); ctx.fill();
      const crossed = Math.max(T.p0, Math.min(T.p1, real.x));
      if (P.f > 0 && crossed > T.p0) {
        rr(ctx, T.p0, y - 4, crossed - T.p0, 12, 4);
        ctx.fillStyle = alpha(c.s8, 0.75); ctx.fill();
      }
      ctx.save(); rr(ctx, T.p0, y - 4, T.p1 - T.p0, 12, 4); ctx.clip();
      ctx.strokeStyle = P.f > 0 ? darken(c.s8, 0.3) : alpha(c.labelMuted, 0.5); ctx.lineWidth = 2;
      if (P.f > 0) for (let x = T.p0 - 12; x < T.p1 + 12; x += 7) { ctx.beginPath(); ctx.moveTo(x, y + 9); ctx.lineTo(x + 10, y - 5); ctx.stroke(); }
      ctx.restore();
      rr(ctx, T.p0, y - 4, T.p1 - T.p0, 12, 4);
      ctx.strokeStyle = darken(P.f > 0 ? c.s8 : c.stroke, 0.35); ctx.lineWidth = 2; ctx.stroke();
      ctx.restore();
    }
    // a rough slide (a proveWith world): the slide's surface hatched in the same heat colour
    if (P.fs > 0) {
      ctx.save();
      ctx.strokeStyle = c.s8; ctx.lineWidth = 3; ctx.lineCap = 'round';
      for (let x = X_TOP + 6; x < X_BOT - 4; x += 8) {
        const y = yPx(heightAt(T, x)), a = Math.atan(slopeAt(T, x));
        const nx = -Math.sin(a), ny = Math.cos(a);
        ctx.beginPath(); ctx.moveTo(x + nx * 2, y + ny * 2); ctx.lineTo(x + nx * 8 + 3, y + ny * 8 - 2); ctx.stroke();
      }
      ctx.restore();
    }
  }

  // The ramp's top mark, and (when a claim climbs past it) the height that claim says it reaches.
  _spMarks(ctx, c, v, ghost) {
    const P = v.P;
    const yT = yPx(P.top2);
    ctx.save();
    ctx.setLineDash([7, 6]); ctx.lineCap = 'round';
    ctx.strokeStyle = alpha(c.label, 0.75); ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(RULER_X + 8, yT); ctx.lineTo(CREST1 + 6, yT); ctx.stroke();
    if (ghost && v.claimH != null && v.claimH > P.top2 + 1e-9) {
      const yc = yPx(v.claimH);
      ctx.strokeStyle = alpha(c.label, 0.55);
      ctx.beginPath(); ctx.moveTo(RULER_X + 8, yc); ctx.lineTo(X_END, yc); ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(CREST0 + 30, yT - 6); ctx.lineTo(CREST0 + 30, yc + 6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(CREST0 + 24, yc + 12); ctx.lineTo(CREST0 + 30, yc + 4); ctx.lineTo(CREST0 + 36, yc + 12); ctx.stroke();
    }
    ctx.restore();
    // the real height reached: a solid tick on the scale once the trolley has stopped on ramp 2
    const tr = v.truthRide;
    const rx = tr.end;
    if (tr.stopped && rx > RAMP0 && this._spT >= v.T) {
      const y = yPx(heightAt(v.T0, rx));
      ctx.save();
      // a dotted reading line from the stopped trolley back to the scale
      ctx.setLineDash([3, 6]); ctx.lineCap = 'round';
      ctx.strokeStyle = alpha(c.s3, 0.9); ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(RULER_X + 8, y); ctx.lineTo(rx - 34, y); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = c.s3;
      rr(ctx, RULER_X - 8, y - 3, 22, 6, 3); ctx.fill();
      ctx.strokeStyle = darken(c.s3, 0.35); ctx.lineWidth = 2; ctx.stroke();
      ctx.restore();
    }
  }

  _spRiya(ctx, c, v) {
    const y = yPx(v.P.h);
    const done = this._spT >= v.T && v.real.end > X_TOP + 4;
    const spec = figureFor(this, {
      role: 'student', pose: 'point', x: 50, y, height: 92, facing: 1, i: 1,
      look: { hairStyle: 'ponytail' }, mood: done ? 'happy' : 'smile',
    });
    drawShadow(ctx, c, 50, y + 1, 20, 4, 0.7);
    drawFigure(ctx, c, spec, spec.look);
  }

  // One trolley at a ride position. o: { ghost, lane, rules, ride, ghostAt }
  _spTrolley(ctx, c, T, P, at, o = {}) {
    const dx = o.lane ? LANE.dx : 0, dy = o.lane ? LANE.dy : 0;
    const x = at.x + dx;
    const y = yPx(heightAt(T, at.x)) + dy;
    const a = Math.atan(slopeAt(T, at.x));
    const acc = accountAt(T, P, at.x, o.rules);
    const v = Math.sqrt(2 * Math.max(0, acc.K) / P.m);
    const s = o.lane ? 1 : 1.25;
    const col = o.lane ? mix(c.gold, c.s5, 0.35) : c.gold;
    const moving = at.t < at.T;
    let mood = 'smile';
    if (!o.ghost && !o.lane) {
      const r = o.ride;
      if (r && !moving && r.stopped && r.end > X_BOT && r.end < RAMP0) mood = 'sad';
      else if (r && !moving && r.stopped && r.end >= RAMP0) mood = 'happy';
      else if (moving && v > 7) mood = 'oops';
    }
    if (!o.ghost) drawShadow(ctx, c, x, y + 2, 26 * s, 4, 0.8);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.scale(s, s);
    if (o.ghost) ctx.globalAlpha *= 0.6;
    // wheels
    for (const wx of [-15, 15]) {
      ctx.beginPath(); ctx.arc(wx, -7, 7, 0, Math.PI * 2);
      if (o.ghost) {
        ctx.setLineDash([4, 3]); ctx.strokeStyle = c.label; ctx.lineWidth = 2.5; ctx.stroke(); ctx.setLineDash([]);
      } else {
        ctx.fillStyle = mix(c.label, c.stroke, 0.3); ctx.fill();
        ctx.strokeStyle = darken(c.stroke, 0.5); ctx.lineWidth = 2; ctx.stroke();
        ctx.beginPath(); ctx.arc(wx, -7, 2.5, 0, Math.PI * 2); ctx.fillStyle = c.bgSurface; ctx.fill();
      }
    }
    // the handle at the back
    ctx.strokeStyle = o.ghost ? c.label : darken(col, 0.45); ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-22, -30); ctx.lineTo(-30, -46); ctx.lineTo(-24, -48); ctx.stroke();
    if (o.ghost) {
      rr(ctx, -26, -38, 52, 26, 9);
      ctx.fillStyle = alpha(mix(c.bgSurface, c.gold, 0.3), 0.55); ctx.fill();
      ctx.setLineDash([6, 4]); ctx.strokeStyle = c.label; ctx.lineWidth = 2.5; ctx.stroke(); ctx.setLineDash([]);
    } else {
      drawHeroBody(ctx, c, 0, -25, 52, 26, col, { halo: !o.lane });
    }
    drawFace(ctx, 9, -25, 10, { c, col: o.ghost ? mix(c.bgSurface, c.gold, 0.3) : col, mood, t: 0.2, blush: !o.ghost, look: { x: 1, y: 0 } });
    ctx.restore();
    if (o.lane) {
      ctx.save();
      ctx.beginPath(); ctx.arc(x, y - 24, 38, 0, Math.PI * 2);
      ctx.strokeStyle = c.s5; ctx.lineWidth = 3.5; ctx.stroke();
      ctx.restore();
    }
    // the speed arrow: its length is the speed (no number), dashed for the ghost
    if (v > 0.15 && at.x < X_END - 1) {
      const L = v * 5.2 * s;
      const ca = Math.cos(a), sa = Math.sin(a);
      const ox = x + ca * 30 * s - sa * -22 * s, oy = y + sa * 30 * s + ca * -22 * s;
      const ex = ox + ca * L, ey = oy + sa * L;
      ctx.save();
      ctx.strokeStyle = o.ghost ? alpha(c.label, 0.7) : o.lane ? c.s5 : c.s1;
      ctx.fillStyle = ctx.strokeStyle;
      ctx.lineWidth = 4; ctx.lineCap = 'round';
      if (o.ghost) ctx.setLineDash([6, 5]);
      ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(ex - ca * 6, ey - sa * 6); ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(ex, ey);
      ctx.lineTo(ex - ca * 12 - sa * 7, ey - sa * 12 + ca * 7);
      ctx.lineTo(ex - ca * 12 + sa * 7, ey - sa * 12 - ca * 7); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  }

  _spChips(ctx, c, v, real, ghost, cmp) {
    const T = v.T0, P = v.P;
    const quiet = { bg: c.raised, ink: c.label, size: 21 };
    if (T.p1 > T.p0) pill(ctx, c, P.f > 0 ? 'rough patch' : 'smooth patch', (T.p0 + T.p1) / 2, GROUND_Y + 40, quiet);
    pill(ctx, c, 'top', CREST0 + 6, yPx(P.top2) - 30, quiet);   // over the crest: the dashed line carries 3 m from the scale
    if (P.fs > 0) pill(ctx, c, 'rough slide', 118, GROUND_Y + 40, { ...quiet, bg: mix(c.raised, c.s8, 0.25) });
    const settled = this._spT >= v.T;
    const ry = yPx(heightAt(T, real.x));
    const tr = v.truthRide, tp = ghost || real;
    if (settled && tr.stopped && tr.end > X_BOT && tr.end < RAMP0) pill(ctx, c, 'stops', tp.x + 4, yPx(heightAt(T, tp.x)) - 76, quiet);
    const overTop = settled && v.real.end > CREST1 + 2;
    if (overTop && !ghost) pill(ctx, c, 'over the top', CREST1 - 40, GROUND_Y + 40, { bg: c.s3, size: 21 });
    if (ghost) {
      // the main trolley is the learner's method; the outlined one is what really happens
      const gy = yPx(heightAt(T, ghost.x));
      const near = Math.abs(ghost.x - real.x) < 60;
      // once both stop, each pill carries that run's speed there: the difference the method makes
      const sp = (rules, at) => {
        const k = accountAt(T, P, at.x, rules).K;
        return `${fmt1(Math.sqrt(2 * Math.max(0, k) / P.m))} m/s`;
      };
      const show = settled && ghost.x < X_END - 1;
      const onRamp = show && ghost.x > RAMP0 && heightAt(T, ghost.x) > 0.05;   // stopped on ramp 2: its height is the reading, not a speed
      if (onRamp) pill(ctx, c, `really: stops at ${fmt1(heightAt(T, ghost.x))} m`, ghost.x - 92, gy - 6, { bg: c.label, size: 21 });
      else pill(ctx, c, show ? `really: ${sp(v.ghost.rules, ghost)}` : 'really', ghost.x, gy - (near ? 126 : 92), { bg: c.label, size: 21 });
      const mine = overTop ? 'your method: over the top' : show && !onRamp ? `your method: ${sp(v.real.rules || TRUE_RULES, real)}` : 'your method';
      // over the top, the learner's trolley sits on the far ground: its pill goes under it, clear of the ramp
      if (overTop) pill(ctx, c, mine, X_END + 32, GROUND_Y + 40, { bg: c.gold, size: 21 });
      else pill(ctx, c, mine, real.x, ry - 92, { bg: c.gold, size: 21 });
    }
    if (cmp) {
      const Tc = v.cmpWorld.T;
      const cy = yPx(heightAt(Tc, cmp.x)) + LANE.dy;
      // high on ramp 2 the chip would run into the what-if card: it moves to the ring's left side;
      // next to the real trolley it rises above that trolley instead of sitting on it
      const high = cy - 72 < 250 && cmp.x + LANE.dx > CARD2_X - 40;
      const near = Math.abs(cmp.x - real.x) < 80;
      const py = near ? Math.min(cy - 72, ry - 92) : cy - 72;
      pill(ctx, c, 'what if', cmp.x + LANE.dx - (high ? 86 : 0), high ? cy - 26 : py, { bg: c.s5, size: 21 });
    }
    if (v.dead) this._spDead(ctx, c, v);
  }

  // A dead end: no ghost run. fma: the slide's slope keeps changing, so there is no one angle.
  _spDead(ctx, c, v) {
    const T = v.T0;
    if (v.dead === 'no-angle') {
      ctx.save();
      ctx.lineCap = 'round';
      for (const u of [0.2, 0.5, 0.82]) {
        // the slope here: a tangent and its angle to the level, a different one at each point
        const x = X_TOP + (X_BOT - X_TOP) * u, y = yPx(heightAt(T, x)) - 8, a = Math.atan(slopeAt(T, x));
        const ca = Math.cos(a), sa = Math.sin(a);
        ctx.strokeStyle = c.label; ctx.lineWidth = 3; ctx.setLineDash([8, 6]);
        ctx.beginPath(); ctx.moveTo(x - ca * 34, y - sa * 34); ctx.lineTo(x + ca * 34, y + sa * 34); ctx.stroke();
        ctx.setLineDash([]); ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 30, y); ctx.stroke();
        ctx.strokeStyle = c.warning; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(x, y, 20, 0, a, false); ctx.stroke();
        ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fillStyle = c.label; ctx.fill();
      }
      ctx.restore();
      pill(ctx, c, 'which angle?', 230, yPx(v.P.h) - 44, { bg: c.label, size: 21 });
    } else {
      pill(ctx, c, 'no force to use here', 300, 60, { bg: c.label, size: 21 });
    }
  }

  // The energy card: K, U, heat with the dashed total. A wrong method gets two rows: "your method" (its own
  // account, the main trolley) and "really" (outlined, the true run); a what-if adds the ringed what-if row.
  _spCard(ctx, c, v, real, ghost, cmp) {
    const P = v.P, T = v.T0;
    const rules = v.real.rules || TRUE_RULES;
    const ra = clampAcc(accountAt(T, P, real.x, rules));
    const ga = ghost && !cmp ? clampAcc(accountAt(T, P, ghost.x, TRUE_RULES)) : null;
    const ca = cmp ? clampAcc(accountAt(v.cmpWorld.T, v.cmpWorld.P, cmp.x, v.cmp.rules)) : null;
    const sum = (a) => (a ? a.K + a.U + a.heat : 0);
    const max = Math.max(ra.total, sum(ra), ca ? Math.max(ca.total, sum(ca)) : 0, ga ? ga.total : 0, 1) * 1.02;
    const two = !!v.cmpWorld || !!ga;
    const bh = two ? 84 : 168;
    const bars = [
      { id: 'K', label: 'K', tone: 1 }, { id: 'U', label: 'U', tone: 3 }, { id: 'heat', label: 'heat', tone: 8 },
    ];
    drawEnergyBars(ctx, c, {
      x: CARD_X, y: 14, h: bh, barW: 38, gap: 14, max, total: ra.total, showValues: true, size: 21,
      title: ga ? 'your method, J' : 'energy, J', bars, values: { K: ra.K, U: ra.U, heat: ra.heat },
    });
    if (ga) {
      // the true run's row, outlined in the label ink (the outlined trolley)
      const r2 = drawEnergyBars(ctx, c, {
        x: CARD2_X, y: 14, h: bh, barW: 38, gap: 14, max, total: ga.total, showValues: true, size: 21,
        title: 'really', bars, values: { K: ga.K, U: ga.U, heat: ga.heat },
      });
      ctx.save();
      rr(ctx, r2.x0 - 4, r2.y0 - 4, r2.w + 8, r2.h + 8, 17);
      ctx.setLineDash([7, 5]); ctx.strokeStyle = c.label; ctx.lineWidth = 3; ctx.stroke();
      ctx.restore();
    } else if (v.cmpWorld) {
      // the what-if row sits in the open sky over the flat, clear of the lane's far end
      const r2 = drawEnergyBars(ctx, c, {
        x: CARD2_X, y: 14, h: bh, barW: 38, gap: 14, max, total: ca ? ca.total : v.cmpWorld.U0, showValues: !!ca, size: 21,
        title: 'what if', bars, values: ca ? { K: ca.K, U: ca.U, heat: ca.heat } : { K: 0, U: 0, heat: 0 },
      });
      ctx.save();
      rr(ctx, r2.x0 - 4, r2.y0 - 4, r2.w + 8, r2.h + 8, 17);
      ctx.strokeStyle = c.s5; ctx.lineWidth = 3.5; ctx.stroke();
      ctx.restore();
      if (v.cmp?.dead) pill(ctx, c, 'a dead end', r2.x0 + r2.w / 2, r2.y0 + r2.h / 2 + 10, { bg: c.s5, size: 21 });
    }
  }
}

// -- the state -> view model (pure: no DOM, no clock, no random) -------------------------

function worldOf(params) {
  const P = { ...SkateProblemScene.PARAMS };
  if (isObj(params)) for (const [k, val] of Object.entries(params)) if (k in P && Number.isFinite(Number(val))) P[k] = Number(val);
  if (!(P.m > 0)) P.m = SkateProblemScene.PARAMS.m;
  if (!(P.g > 0)) P.g = SkateProblemScene.PARAMS.g;
  for (const k of ['h', 'f', 'd', 'top2', 'fs', 'Ls']) P[k] = Math.max(0, P[k]);
  P.h = Math.min(P.h, 8.5);
  P.top2 = Math.min(P.top2, 6);
  P.d = Math.min(P.d, 13);
  return P;
}

const safeOutcome = (p) => { try { return SkateProblemScene.outcome(p); } catch { return null; } };
const clampAcc = (a) => ({ K: Math.max(0, a.K), U: Math.max(0, a.U), heat: Math.max(0, a.heat), total: Math.max(0, a.total) });

/** Integrate one ride on a fixed step: x from x0 toward x1 under a rule set, until it stops,
 *  reaches x1, or runs tMax seconds. The speed at each x is the account's K at x. */
function ride(T, P, rules, x0, x1, tMax = Infinity) {
  const xs = [x0];
  let x = x0, t = 0, stopped = false;
  const K = (q) => accountAt(T, P, q, rules).K;
  if (x1 > x0 + 0.01) {
    while (x < x1 - 1e-6 && t < tMax - 1e-9 && t < 20) {
      const v = Math.max(VMIN, Math.sqrt(2 * Math.max(0, K(x)) / P.m));
      const sl = slopeAt(T, x);
      let xn = Math.min(x1, x + (SPD * v * DT) / Math.sqrt(1 + sl * sl));
      if (K(xn) <= 0 && xn > x0 + 0.5) {
        let lo = x, hi = xn;
        for (let i = 0; i < 30; i += 1) { const mid = (lo + hi) / 2; if (K(mid) > 0) lo = mid; else hi = mid; }
        xn = lo; stopped = true;
      }
      x = xn; t += DT; xs.push(x);
      if (stopped) break;
    }
  }
  if (!stopped && x < x1 - 1e-6 && K(x) <= 1e-9 && x > x0) stopped = true;
  return { xs, T: (xs.length - 1) * DT, end: x, stopped, rules };
}

/** Where a ride is at view time t (TS: the view's time scale). */
function posOf(r, t, TS) {
  const rt = Math.min(r.T, t * TS);
  const f = rt / DT;
  const i = Math.min(r.xs.length - 1, Math.floor(f));
  const j = Math.min(r.xs.length - 1, i + 1);
  const x = r.xs[i] + (r.xs[j] - r.xs[i]) * (f - i);
  return { x: rt >= r.T ? r.end : x, t: rt, T: r.T };
}

function differs(a, b) {
  if (!a || !b) return false;
  for (const k of ['vBottom', 'vAfter', 'h2', 'heat', 'total', 'kAfter']) {
    if (Math.abs((a[k] ?? 0) - (b[k] ?? 0)) > 1e-6) return true;
  }
  return false;
}

/** The whole view for one state: worlds, tracks, the three rides and the view time scale. */
function buildView(S) {
  const st = isObj(S) ? S : {};
  const P = worldOf(st.params);
  const T0 = trackOf(P);
  const truth = safeOutcome(P);
  const upTo = STEPS.includes(st.upTo) ? st.upTo : 'start';
  const full = ride(T0, P, TRUE_RULES, X_TOP, X_END);
  const restOf = (full_, step) => (step === 'end' ? full_.end : Math.min(step === 'start' ? X_TOP : SEG[step][0], full_.end));
  const segEnd = (step) => SEG[step][1];

  const method = isObj(st.run) && SkateProblemScene.METHODS[st.run.method] ? st.run.method : null;
  let real, ghost = null, dead = null, claimH = null;
  if (method) {
    // The method the learner picked plays as the MAIN trolley and bars (its own energy account).
    // When its claim differs from the truth, the true run plays beside it as the outlined "really" trolley.
    const step = SkateProblemScene.METHODS[method].step;
    const claim = safeOutcome({ ...P, method });
    dead = claim && typeof claim.dead === 'string' ? claim.dead : null;
    const x0 = restOf(full, step);
    const to = Math.max(x0, step === 's3' ? X_END : segEnd(step));
    if (dead) real = ride(T0, P, TRUE_RULES, x0, x0);
    else if (differs(claim, truth)) {
      real = ride(T0, P, RULES[method], x0, to);
      ghost = ride(T0, P, TRUE_RULES, x0, to);
      if (step === 's3' && claim && Number.isFinite(claim.h2)) claimH = claim.h2;
    } else real = ride(T0, P, RULES[method] || TRUE_RULES, x0, Math.max(x0, segEnd(step)));
  } else if (upTo === 'end') {
    real = full;
  } else if (PREV[upTo]) {
    real = ride(T0, P, TRUE_RULES, restOf(full, PREV[upTo]), restOf(full, upTo));
  } else {
    real = ride(T0, P, TRUE_RULES, X_TOP, X_TOP);
  }

  // the what-if lane
  let cmp = null, cmpWorld = null;
  const cs = isObj(st.compare) ? st.compare : null;
  if (cs && SkateProblemScene.METHODS[cs.method]) {
    const cm = cs.method, step = SkateProblemScene.METHODS[cm].step;
    const cl = safeOutcome({ ...P, method: cm });
    cmpWorld = { P, T: T0, U0: P.m * P.g * P.h };
    const x0 = restOf(full, step);
    if (cl && typeof cl.dead === 'string') cmp = { dead: cl.dead };
    else cmp = ride(T0, P, RULES[cm], x0, Math.max(x0, step === 's3' ? X_END : segEnd(step)));
  } else if (cs && isObj(cs.params)) {
    const Pc = worldOf({ ...P, ...cs.params });
    const Tc = trackOf(Pc);
    const fullC = ride(Tc, Pc, TRUE_RULES, X_TOP, X_END);
    const step = method ? SkateProblemScene.METHODS[method].step : upTo;
    cmpWorld = { P: Pc, T: Tc, U0: Pc.m * Pc.g * Pc.h };
    if (step === 'end' || step === 'start') cmp = fullC;
    else { const x0 = restOf(fullC, step); cmp = ride(Tc, Pc, TRUE_RULES, x0, Math.max(x0, segEnd(step))); }
  }

  const longest = Math.max(real.T, ghost ? ghost.T : 0, cmp && !cmp.dead ? cmp.T : 0);
  const TS = Math.max(1, longest / T_MAX);
  return { P, T0, truth, upTo, real, ghost, truthRide: ghost || real, cmp, cmpWorld, dead, claimH, TS, T: longest / TS };
}
