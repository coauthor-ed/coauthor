/**
 * SimNetwork - Full-stage Canvas2D animated packet-routing & communication
 * topology renderer for CS/IP (Star, Bus, Ring, Tree, Mesh; Hub vs Switch vs
 * Firewall) and Business Studies (Formal Wheel vs Informal Grapevine).
 *
 * Tap any node or link to inject a fault and watch BFS rerouting live!
 * Zero hardcoded hex/rgb; strictly SimLook/SimAtom tokens; ASCII-only.
 */
import { alpha, darken, font, inkOn, pill } from './SimLook.js';
import { lookOf } from './lookProfile.js';
import { drawBall } from './SimAtom.js';

const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;

/** Crisp paper-haloed label so text never blurs into graph grid lines. */
function haloText(ctx, c, text, x, y, o = {}) {
  const L = lookOf();
  const px = o.size ?? 15;
  const weight = o.weight ?? (L.textWeight ?? 700);
  ctx.save();
  ctx.font = font(c, weight, px, o.display ?? true);
  ctx.textAlign = o.align ?? 'center';
  ctx.textBaseline = o.baseline ?? 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 5;
  ctx.strokeStyle = c.bgDeep;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = o.col ?? c.label;
  ctx.fillText(text, x, y);
  ctx.restore();
}

/** Full-stage animated network canvas renderer returning interactive node hits. */
export function drawNetwork(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const t = o.t ?? 0;
  const hits = [];

  const failedNodes = new Set(spec.failedNodeIds || []);
  const failedLinks = new Set(spec.failedLinkIds || []);
  const pathPairs = new Set();
  if (spec.path && spec.path.length >= 2) {
    for (let i = 0; i < spec.path.length - 1; i++) {
      pathPairs.add(`${spec.path[i]}|${spec.path[i + 1]}`);
      pathPairs.add(`${spec.path[i + 1]}|${spec.path[i]}`);
    }
  }

  // Draw directly onto the scene's flat graph paper (no inner double-box)
  ctx.save();

  const posOf = new Map();
  const padX = 72, padTop = 76, padBot = 52;
  for (const nd of spec.nodes) {
    posOf.set(nd.id, {
      px: x + padX + nd.x * (w - padX * 2),
      py: y + padTop + nd.y * (h - padTop - padBot),
    });
  }

  // Draw links
  for (const ln of spec.links) {
    const p1 = posOf.get(ln.from);
    const p2 = posOf.get(ln.to);
    if (!p1 || !p2) continue;
    const broken = failedLinks.has(ln.id) || failedNodes.has(ln.from) || failedNodes.has(ln.to);
    const onPath = !broken && pathPairs.has(`${ln.from}|${ln.to}`);
    const isHubFlood = !broken && spec.packetMode === 'broadcast';

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(p1.px, p1.py);
    ctx.lineTo(p2.px, p2.py);
    if (broken) {
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = alpha(c.s6, 0.45);
      ctx.lineWidth = 2;
    } else if (onPath) {
      ctx.strokeStyle = spec.blockedByFirewall ? c.s6 : c.good;
      ctx.lineWidth = 4.4;
    } else if (isHubFlood) {
      ctx.strokeStyle = alpha(c.warning, 0.72);
      ctx.lineWidth = 3.2;
    } else {
      ctx.strokeStyle = alpha(c.stroke, 0.65);
      ctx.lineWidth = ln.backbone ? 4 : 2.2;
    }
    ctx.stroke();
    ctx.restore();
  }

  // Animated travelling data packets!
  if (spec.packetMode === 'broadcast' && !failedNodes.has('D')) {
    // HUB mode: packet arrives from N1 -> D, then FLOODS every port (collision warning!)
    const u = (t * 0.65) % 1;
    const pSrc = posOf.get(spec.src);
    const pHub = posOf.get('D');
    if (u < 0.42 && pSrc && pHub) {
      const f = u / 0.42;
      drawBall(ctx, c, lerp(pSrc.px, pHub.px, f), lerp(pSrc.py, pHub.py, f), 7.5, c.warning, { sheen: true });
    } else if (pHub) {
      const f = (u - 0.42) / 0.58;
      for (const nd of spec.nodes) {
        if (nd.id === 'D' || nd.id === spec.src || failedNodes.has(nd.id)) continue;
        const pt = posOf.get(nd.id);
        drawBall(ctx, c, lerp(pHub.px, pt.px, f), lerp(pHub.py, pt.py, f), 7, nd.id === spec.dst ? c.good : c.s6, { sheen: true });
      }
    }
  } else if (spec.blockedByFirewall && spec.path && spec.path.length === 2) {
    // Firewall blocks port 23 packet & bounces it back!
    const u = (t * 0.75) % 1;
    const p0 = posOf.get(spec.path[0]);
    const p1 = posOf.get(spec.path[1]);
    const f = u < 0.5 ? u * 1.7 : (1 - u) * 1.7;
    if (p0 && p1) {
      drawBall(ctx, c, lerp(p0.px, p1.px, Math.min(0.82, f)), lerp(p0.py, p1.py, Math.min(0.82, f)), 8, c.s6, { sheen: true });
    }
  } else if (spec.path && spec.path.length >= 2) {
    // Unicast or Grapevine packet moving cleanly hop-by-hop along shortest surviving path
    const segs = spec.path.length - 1;
    const uTotal = (t * 0.55) % 1;
    const scaled = uTotal * segs;
    const segIdx = Math.min(segs - 1, Math.floor(scaled));
    const localU = scaled - segIdx;
    const p0 = posOf.get(spec.path[segIdx]);
    const p1 = posOf.get(spec.path[segIdx + 1]);
    if (p0 && p1) {
      const pktCol = spec.packetMode === 'grapevine' && segIdx >= 1 ? c.warning : c.good;
      drawBall(ctx, c, lerp(p0.px, p1.px, localU), lerp(p0.py, p1.py, localU), 8.5, pktCol, { sheen: true });
    }
  }

  // Draw 4-layer network nodes
  for (const nd of spec.nodes) {
    const p = posOf.get(nd.id);
    if (!p) continue;
    const isFailed = failedNodes.has(nd.id);
    const isSrc = nd.id === spec.src;
    const isDst = nd.id === spec.dst;
    const isHub = nd.role === 'hub' || nd.role === 'firewall';
    const r = isHub ? 30 : nd.role === 'backbone' ? 22 : 25;

    const col = isFailed ? c.s6
      : nd.role === 'firewall' ? c.s6
        : isSrc ? c.accent
          : isDst ? c.good
            : isHub ? c.warning
              : c.s1;

    // Halo ring for source / destination / SPOF
    if (isSrc || isDst) {
      ctx.beginPath(); ctx.arc(p.px, p.py, r + 6, 0, TAU);
      ctx.strokeStyle = alpha(col, 0.55);
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }

    drawBall(ctx, c, p.px, p.py, r, isFailed ? darken(c.bgSurface, 0.2) : col, { sheen: !isFailed });

    if (isFailed) {
      // Red failure cross over downed node
      ctx.strokeStyle = c.s6;
      ctx.lineWidth = 3.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p.px - 10, p.py - 10); ctx.lineTo(p.px + 10, p.py + 10);
      ctx.moveTo(p.px + 10, p.py - 10); ctx.lineTo(p.px - 10, p.py + 10);
      ctx.stroke();
    } else {
      ctx.font = font(c, 800, 14, true);
      ctx.fillStyle = inkOn(c, col);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const inner = nd.role === 'firewall' ? 'FW' : isSrc ? 'SRC' : isDst ? 'DST' : isHub ? (nd.label.slice(0, 3).toUpperCase()) : nd.id;
      ctx.fillText(inner, p.px, p.py + 1);
    }

    // Node caption cleanly below circle (paper-haloed >= 15px)
    haloText(ctx, c, isFailed ? `${nd.label} (DOWN)` : nd.label, p.px, p.py + r + 16, {
      size: 15,
      col: isFailed ? c.s6ink : c.label,
      display: true,
    });

    hits.push({ kind: 'node', id: nd.id, x: p.px, y: p.py, r: r + 8 });
  }

  // Concise outlined hint pill top-left inside stage
  const hintText = spec.domain === 'cs-topology'
    ? 'Tap any node to inject or clear a fault'
    : spec.domain === 'cs-protocol'
      ? (spec.packetMode === 'broadcast' ? 'Hub floods ALL ports (collisions!)' : spec.blockedByFirewall ? 'Firewall dropped port 23!' : 'Switch MAC table unicasts to PC-4')
      : (spec.packetMode === 'grapevine' ? `Grapevine spreads fast (~${spec.distortionPct}% distortion)` : 'Formal Wheel: messages pass through CEO');
  const hintTone = spec.blockedByFirewall || !spec.delivered ? c.s6
    : spec.packetMode === 'broadcast' || spec.packetMode === 'grapevine' ? c.warning : c.accent;
  pill(ctx, c, hintText, x + 12, y + 22, {
    align: 'left',
    variant: 'outline',
    tone: hintTone,
    size: 15,
    display: false,
  });

  ctx.restore();
  return { hits };
}
