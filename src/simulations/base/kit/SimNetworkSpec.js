/**
 * SimNetworkSpec - Unified pure topology, packet-routing & communication-network
 * specification for CS/IP (Star, Bus, Ring, Tree, Mesh; Hub vs Switch vs Firewall)
 * and Business Studies (Formal Wheel/Chain vs Informal Grapevine Cluster).
 *
 * Computes exact cable count, BFS shortest surviving path under node/link failure,
 * single-point-of-failure (SPOF) detection, broadcast collision audit, and rumour
 * distortion per hop. Zero DOM/Canvas, Node-testable, ASCII-only.
 */

const TAU = Math.PI * 2;

function ringCoords(n, cx = 0.5, cy = 0.5, rx = 0.34, ry = 0.34) {
  return Array.from({ length: n }, (_, i) => {
    const a = -Math.PI / 2 + (i / n) * TAU;
    return { x: +(cx + Math.cos(a) * rx).toFixed(3), y: +(cy + Math.sin(a) * ry).toFixed(3) };
  });
}

function buildPresetGraph(domain, preset) {
  if (preset === 'star' || preset === 'wheel') {
    const isBusSt = domain === 'busst-formal' || preset === 'wheel';
    const center = { id: 'H', label: isBusSt ? 'CEO' : 'Hub/Switch', role: 'hub', x: 0.5, y: 0.5 };
    const pts = ringCoords(5, 0.5, 0.5, 0.34, 0.34);
    const leaves = pts.map((p, i) => ({
      id: `N${i + 1}`,
      label: isBusSt ? `Mgr-${i + 1}` : `PC-${i + 1}`,
      role: 'host',
      x: p.x,
      y: p.y,
    }));
    const links = leaves.map((nd) => ({ id: `H-${nd.id}`, from: 'H', to: nd.id }));
    return { nodes: [center, ...leaves], links, src: 'N1', dst: 'N4', cableFormula: 'n - 1' };
  }

  if (preset === 'mesh') {
    const pts = ringCoords(5, 0.5, 0.5, 0.34, 0.35);
    const nodes = pts.map((p, i) => ({ id: `N${i + 1}`, label: `Node-${i + 1}`, role: 'host', x: p.x, y: p.y }));
    const links = [];
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        links.push({ id: `${nodes[i].id}-${nodes[j].id}`, from: nodes[i].id, to: nodes[j].id });
      }
    }
    return { nodes, links, src: 'N1', dst: 'N4', cableFormula: 'n(n-1)/2' };
  }

  if (preset === 'ring' || preset === 'circular') {
    const pts = ringCoords(5, 0.5, 0.5, 0.34, 0.35);
    const nodes = pts.map((p, i) => ({ id: `N${i + 1}`, label: `Node-${i + 1}`, role: 'host', x: p.x, y: p.y }));
    const links = nodes.map((nd, i) => {
      const nxt = nodes[(i + 1) % nodes.length];
      return { id: `${nd.id}-${nxt.id}`, from: nd.id, to: nxt.id };
    });
    return { nodes, links, src: 'N1', dst: 'N4', cableFormula: 'n' };
  }

  if (preset === 'bus') {
    const nodes = [
      { id: 'T1', label: 'Term-L', role: 'backbone', x: 0.1, y: 0.52 },
      { id: 'N1', label: 'PC-1', role: 'host', x: 0.25, y: 0.24 },
      { id: 'N2', label: 'PC-2', role: 'host', x: 0.42, y: 0.78 },
      { id: 'N3', label: 'PC-3', role: 'host', x: 0.58, y: 0.24 },
      { id: 'N4', label: 'PC-4', role: 'host', x: 0.75, y: 0.78 },
      { id: 'T2', label: 'Term-R', role: 'backbone', x: 0.9, y: 0.52 },
    ];
    const links = [
      { id: 'B1', from: 'T1', to: 'N1', backbone: true },
      { id: 'B2', from: 'N1', to: 'N2', backbone: true },
      { id: 'B3', from: 'N2', to: 'N3', backbone: true },
      { id: 'B4', from: 'N3', to: 'N4', backbone: true },
      { id: 'B5', from: 'N4', to: 'T2', backbone: true },
    ];
    return { nodes, links, src: 'N1', dst: 'N4', cableFormula: '1 backbone' };
  }

  if (preset === 'tree') {
    const nodes = [
      { id: 'R', label: 'Root', role: 'hub', x: 0.5, y: 0.18 },
      { id: 'B1', label: 'Sw-A', role: 'hub', x: 0.28, y: 0.48 },
      { id: 'B2', label: 'Sw-B', role: 'hub', x: 0.72, y: 0.48 },
      { id: 'N1', label: 'PC-1', role: 'host', x: 0.16, y: 0.8 },
      { id: 'N2', label: 'PC-2', role: 'host', x: 0.38, y: 0.8 },
      { id: 'N3', label: 'PC-3', role: 'host', x: 0.62, y: 0.8 },
      { id: 'N4', label: 'PC-4', role: 'host', x: 0.84, y: 0.8 },
    ];
    const links = [
      { id: 'R-B1', from: 'R', to: 'B1' },
      { id: 'R-B2', from: 'R', to: 'B2' },
      { id: 'B1-N1', from: 'B1', to: 'N1' },
      { id: 'B1-N2', from: 'B1', to: 'N2' },
      { id: 'B2-N3', from: 'B2', to: 'N3' },
      { id: 'B2-N4', from: 'B2', to: 'N4' },
    ];
    return { nodes, links, src: 'N1', dst: 'N4', cableFormula: 'n - 1' };
  }

  if (preset === 'hub' || preset === 'switch' || preset === 'router-firewall') {
    const devLabel = preset === 'hub' ? 'HUB (L1)' : preset === 'switch' ? 'SWITCH (MAC)' : 'FIREWALL';
    const nodes = [
      { id: 'D', label: devLabel, role: preset === 'router-firewall' ? 'firewall' : 'hub', x: 0.5, y: 0.5 },
      { id: 'N1', label: 'PC-1 (Src)', role: 'host', x: 0.18, y: 0.28 },
      { id: 'N2', label: 'PC-2', role: 'host', x: 0.18, y: 0.74 },
      { id: 'N3', label: 'PC-3', role: 'host', x: 0.82, y: 0.28 },
      { id: 'N4', label: 'PC-4 (Dst)', role: 'host', x: 0.82, y: 0.74 },
    ];
    const links = [
      { id: 'D-N1', from: 'D', to: 'N1' },
      { id: 'D-N2', from: 'D', to: 'N2' },
      { id: 'D-N3', from: 'D', to: 'N3' },
      { id: 'D-N4', from: 'D', to: 'N4' },
    ];
    return { nodes, links, src: 'N1', dst: 'N4', cableFormula: 'n - 1' };
  }

  // Grapevine Cluster (Business Studies informal network: fast multi-hop, rumour distorts!)
  const nodes = [
    { id: 'G0', label: 'Origin', role: 'hub', x: 0.14, y: 0.5 },
    { id: 'G1', label: 'Peer-A', role: 'host', x: 0.36, y: 0.26 },
    { id: 'G2', label: 'Peer-B', role: 'host', x: 0.38, y: 0.74 },
    { id: 'G3', label: 'Peer-C', role: 'host', x: 0.64, y: 0.2 },
    { id: 'G4', label: 'Peer-D', role: 'host', x: 0.64, y: 0.52 },
    { id: 'G5', label: 'Peer-E', role: 'host', x: 0.66, y: 0.82 },
    { id: 'G6', label: 'Team-Z', role: 'host', x: 0.88, y: 0.48 },
  ];
  const links = [
    { id: 'G0-G1', from: 'G0', to: 'G1' },
    { id: 'G0-G2', from: 'G0', to: 'G2' },
    { id: 'G1-G3', from: 'G1', to: 'G3' },
    { id: 'G1-G4', from: 'G1', to: 'G4' },
    { id: 'G2-G4', from: 'G2', to: 'G4' },
    { id: 'G2-G5', from: 'G2', to: 'G5' },
    { id: 'G4-G6', from: 'G4', to: 'G6' },
    { id: 'G3-G6', from: 'G3', to: 'G6' },
  ];
  return { nodes, links, src: 'G0', dst: 'G6', cableFormula: 'Cluster' };
}

/** BFS shortest surviving path between src and dst avoiding failed nodes/links. */
export function shortestSurvivingPath(nodes, links, src, dst, failedNodes = new Set(), failedLinks = new Set()) {
  if (failedNodes.has(src) || failedNodes.has(dst)) return null;
  const adj = new Map();
  for (const n of nodes) if (!failedNodes.has(n.id)) adj.set(n.id, []);
  for (const l of links) {
    if (failedLinks.has(l.id)) continue;
    if (failedNodes.has(l.from) || failedNodes.has(l.to)) continue;
    adj.get(l.from)?.push(l.to);
    adj.get(l.to)?.push(l.from);
  }
  const q = [[src]];
  const vis = new Set([src]);
  while (q.length) {
    const path = q.shift();
    const cur = path[path.length - 1];
    if (cur === dst) return path;
    for (const nxt of adj.get(cur) || []) {
      if (!vis.has(nxt)) {
        vis.add(nxt);
        q.push([...path, nxt]);
      }
    }
  }
  return null;
}

/** Detect Single Points of Failure (nodes whose removal disconnects src from dst). */
export function detectSpof(nodes, links, src, dst) {
  const spofs = [];
  for (const n of nodes) {
    if (n.id === src || n.id === dst) continue;
    const p = shortestSurvivingPath(nodes, links, src, dst, new Set([n.id]));
    if (!p) spofs.push(n.id);
  }
  return spofs;
}

/** Unified pure spec builder matching batch-4c API. */
export function networkSpec(cfg = {}) {
  const domain = cfg.domain || 'cs-topology';
  const preset = cfg.preset || 'star';
  const built = buildPresetGraph(domain, preset);
  const nodes = cfg.nodes || built.nodes;
  const links = cfg.links || built.links;
  const src = cfg.src || built.src;
  const dst = cfg.dst || built.dst;
  const failedNodeSet = new Set(cfg.failedNodeIds || []);
  const failedLinkSet = new Set(cfg.failedLinkIds || []);

  const spofIds = detectSpof(nodes, links, src, dst);
  let path = shortestSurvivingPath(nodes, links, src, dst, failedNodeSet, failedLinkSet);

  // Protocol-specific delivery audit
  let packetMode = 'unicast';
  let blockedByFirewall = false;
  let broadcastNodes = [];
  if (preset === 'hub') {
    packetMode = 'broadcast';
    broadcastNodes = nodes.filter((n) => n.id !== src && !failedNodeSet.has(n.id)).map((n) => n.id);
  } else if (preset === 'router-firewall') {
    packetMode = 'firewall';
    blockedByFirewall = cfg.port === 23 || cfg.firewallBlock !== false;
    if (blockedByFirewall) path = [src, 'D']; // stops at firewall shield!
  } else if (domain === 'busst-grapevine' || preset === 'cluster') {
    packetMode = 'grapevine';
  }

  const hops = path ? Math.max(0, path.length - 1) : 0;
  const delivered = !blockedByFirewall && Array.isArray(path) && path[path.length - 1] === dst;
  const distortionPct = packetMode === 'grapevine' ? Math.min(85, hops * 22) : 0;

  return {
    kind: 'network',
    domain,
    preset,
    nodes,
    links,
    src,
    dst,
    failedNodeIds: Array.from(failedNodeSet),
    failedLinkIds: Array.from(failedLinkSet),
    cableCount: links.length,
    cableFormula: built.cableFormula,
    spofIds,
    hasSpof: spofIds.length > 0,
    path,
    hops,
    delivered,
    packetMode,
    blockedByFirewall,
    broadcastNodes,
    distortionPct,
  };
}
