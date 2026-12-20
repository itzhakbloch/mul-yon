// Realm-aware transit graph for portal hops between worlds.
// Pure and platform-neutral: no DOM, WebGL, storage, or network access.
// Real-world, era, and fiction spaces never blur without an explicit portal
// hop flag carried by both the edge and the traversal request.

export const TRANSIT_GRAPH_VERSION = 1;
export const TRANSIT_REALMS = Object.freeze(["real-world", "era", "fiction"]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normalizeEdge(edge) {
  const input = isPlainObject(edge) ? edge : {};
  return {
    from: typeof input.from === "string" ? input.from : "",
    to: typeof input.to === "string" ? input.to : "",
    portalId: typeof input.portalId === "string" ? input.portalId : null,
    bidirectional: input.bidirectional !== false,
    requiresPortalHop: input.requiresPortalHop === true,
    fuelCost: isFinite(input.fuelCost) && input.fuelCost >= 0 ? input.fuelCost : 1,
    travelSeconds: isFinite(input.travelSeconds) && input.travelSeconds > 0 ? input.travelSeconds : 60
  };
}

function isFinite(value) {
  return typeof value === "number" && Number.isFinite(value);
}

export function createTransitGraph(spec = {}) {
  const input = isPlainObject(spec) ? spec : {};
  return {
    version: TRANSIT_GRAPH_VERSION,
    nodes: (Array.isArray(input.nodes) ? input.nodes : [])
      .filter(isPlainObject)
      .map(node => ({
        id: typeof node.id === "string" ? node.id : "",
        realm: typeof node.realm === "string" ? node.realm : "",
        worldId: typeof node.worldId === "string" ? node.worldId : null,
        label: typeof node.label === "string" ? node.label : null
      })),
    edges: (Array.isArray(input.edges) ? input.edges : []).filter(isPlainObject).map(normalizeEdge)
  };
}

function nodeById(graph, id) {
  return graph.nodes.find(node => node.id === id) ?? null;
}

function edgePairKey(from, to) {
  return [from, to].sort().join("::");
}

export function validateTransitGraph(graph) {
  const errors = [];
  if (!isPlainObject(graph) || graph.version !== TRANSIT_GRAPH_VERSION) {
    return { ok: false, errors: ["graph: unsupported version"] };
  }
  const nodes = Array.isArray(graph.nodes) ? graph.nodes : [];
  const edges = Array.isArray(graph.edges) ? graph.edges : [];
  if (nodes.length < 2) errors.push("graph.nodes: at least two nodes are required");
  const ids = new Set();
  const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  for (const [index, node] of nodes.entries()) {
    if (!isPlainObject(node) || typeof node.id !== "string" || !idPattern.test(node.id)) {
      errors.push(`graph.nodes[${index}].id: invalid`);
      continue;
    }
    if (ids.has(node.id)) errors.push(`graph.nodes[${index}].id: duplicate "${node.id}"`);
    ids.add(node.id);
    if (!TRANSIT_REALMS.includes(node.realm)) errors.push(`graph.nodes[${index}].realm: must be real-world, era, or fiction`);
    if (node.worldId !== null && node.worldId !== undefined && (typeof node.worldId !== "string" || node.worldId.length > 120)) {
      errors.push(`graph.nodes[${index}].worldId: invalid`);
    }
  }
  if (edges.length === 0) errors.push("graph.edges: at least one edge is required");
  const pairs = new Set();
  const portalIds = new Set();
  for (const [index, edge] of edges.entries()) {
    if (!isPlainObject(edge)) {
      errors.push(`graph.edges[${index}]: not an object`);
      continue;
    }
    const from = nodeById(graph, edge.from);
    const to = nodeById(graph, edge.to);
    if (!from) errors.push(`graph.edges[${index}].from: unknown node "${edge.from}"`);
    if (!to) errors.push(`graph.edges[${index}].to: unknown node "${edge.to}"`);
    if (edge.from === edge.to) errors.push(`graph.edges[${index}]: self loop`);
    const pair = edgePairKey(edge.from, edge.to);
    if (pairs.has(pair)) errors.push(`graph.edges[${index}]: duplicate connection ${edge.from} <-> ${edge.to}`);
    pairs.add(pair);
    if (typeof edge.bidirectional !== "boolean") errors.push(`graph.edges[${index}].bidirectional: boolean required`);
    if (typeof edge.requiresPortalHop !== "boolean") errors.push(`graph.edges[${index}].requiresPortalHop: boolean required`);
    if (!isFinite(edge.fuelCost) || edge.fuelCost < 0) errors.push(`graph.edges[${index}].fuelCost: non-negative number required`);
    if (!isFinite(edge.travelSeconds) || edge.travelSeconds <= 0) errors.push(`graph.edges[${index}].travelSeconds: positive number required`);
    if (edge.portalId !== null) {
      if (typeof edge.portalId !== "string" || !idPattern.test(edge.portalId)) errors.push(`graph.edges[${index}].portalId: invalid`);
      else if (portalIds.has(edge.portalId)) errors.push(`graph.edges[${index}].portalId: duplicate "${edge.portalId}"`);
      portalIds.add(edge.portalId);
    }
    if (from && to && from.realm !== to.realm && edge.requiresPortalHop !== true) {
      errors.push(`graph.edges[${index}]: realm boundary ${from.realm} -> ${to.realm} must be an explicit portal hop`);
    }
  }
  return { ok: errors.length === 0, errors };
}

function findEdge(graph, fromId, toId) {
  for (const edge of graph.edges) {
    if (edge.from === fromId && edge.to === toId) return { edge, reversed: false };
    if (edge.bidirectional && edge.from === toId && edge.to === fromId) return { edge, reversed: true };
  }
  return null;
}

/** Check one hop, enforcing realm boundaries unless the caller opts in. */
export function canTraverse(graph, fromId, toId, options = {}) {
  const from = nodeById(graph, fromId);
  const to = nodeById(graph, toId);
  if (!from || !to) return { ok: false, reason: "unknown-node", edge: null, crossesRealm: false };
  if (fromId === toId) return { ok: true, reason: null, edge: null, crossesRealm: false };
  const found = findEdge(graph, fromId, toId);
  if (!found) return { ok: false, reason: "no-route", edge: null, crossesRealm: from.realm !== to.realm };
  const crossesRealm = from.realm !== to.realm;
  if (crossesRealm) {
    if (!found.edge.requiresPortalHop) {
      return { ok: false, reason: "realm-boundary", edge: found.edge, crossesRealm };
    }
    if (options.explicitPortalHop !== true) {
      return { ok: false, reason: "realm-boundary", edge: found.edge, crossesRealm };
    }
  }
  return { ok: true, reason: null, edge: found.edge, crossesRealm };
}

function neighbors(graph, id) {
  const list = [];
  for (const edge of graph.edges) {
    if (edge.from === id) list.push({ id: edge.to, edge });
    else if (edge.bidirectional && edge.to === id) list.push({ id: edge.from, edge });
  }
  return list.sort((a, b) => a.id.localeCompare(b.id) || (a.edge.portalId ?? "").localeCompare(b.edge.portalId ?? ""));
}

/**
 * Deterministic BFS route. Cross-realm hops are only allowed when
 * `options.explicitPortalHop === true`.
 */
export function resolveTransitRoute(graph, fromId, toId, options = {}) {
  const from = nodeById(graph, fromId);
  const to = nodeById(graph, toId);
  if (!from || !to) return { ok: false, reason: "unknown-node", from: fromId, to: toId, hops: [], realms: [] };
  if (fromId === toId) return { ok: true, reason: null, from: fromId, to: toId, hops: [], realms: [from.realm], crossesRealm: false };
  const queue = [{ id: fromId, hops: [] }];
  const visited = new Set([fromId]);
  let blockedReason = null;
  let blockedAt = null;
  while (queue.length > 0) {
    const cursor = queue.shift();
    for (const neighbor of neighbors(graph, cursor.id)) {
      if (visited.has(neighbor.id)) continue;
      const check = canTraverse(graph, cursor.id, neighbor.id, options);
      if (!check.ok) {
        if (blockedReason === null) {
          blockedReason = check.reason;
          blockedAt = cursor.id;
        }
        continue;
      }
      const hop = {
        from: cursor.id,
        to: neighbor.id,
        portalId: neighbor.edge.portalId,
        requiresPortalHop: neighbor.edge.requiresPortalHop,
        crossesRealm: check.crossesRealm,
        fuelCost: neighbor.edge.fuelCost,
        travelSeconds: neighbor.edge.travelSeconds
      };
      if (neighbor.id === toId) {
        const hops = [...cursor.hops, hop];
        const realms = [from.realm];
        for (const step of hops) realms.push(nodeById(graph, step.to).realm);
        return {
          ok: true,
          reason: null,
          from: fromId,
          to: toId,
          hops,
          realms,
          crossesRealm: hops.some(step => step.crossesRealm)
        };
      }
      visited.add(neighbor.id);
      queue.push({ id: neighbor.id, hops: [...cursor.hops, hop] });
    }
  }
  return {
    ok: false,
    reason: blockedReason ?? "no-route",
    blockedAt,
    from: fromId,
    to: toId,
    hops: [],
    realms: []
  };
}

/**
 * Shortest-hop path (BFS) plus fuel/time estimates. Cross-realm hops still
 * require `options.explicitPortalHop === true`.
 */
export function findTransitPath(graph, fromId, toId, options = {}) {
  const route = resolveTransitRoute(graph, fromId, toId, options);
  if (!route.ok) {
    return {
      ok: false,
      reason: route.reason,
      path: [],
      hops: [],
      realms: [],
      crossesRealm: false,
      fuelCost: 0,
      travelSeconds: 0
    };
  }
  const hops = route.hops.map(hop => ({ ...hop }));
  return {
    ok: true,
    reason: null,
    path: [route.from, ...hops.map(hop => hop.to)],
    hops,
    realms: [...route.realms],
    crossesRealm: route.crossesRealm,
    fuelCost: hops.reduce((sum, hop) => sum + hop.fuelCost, 0),
    travelSeconds: hops.reduce((sum, hop) => sum + hop.travelSeconds, 0)
  };
}

export function estimateTransitFuel(graph, fromId, toId, options = {}) {
  const path = findTransitPath(graph, fromId, toId, options);
  return {
    ok: path.ok,
    reason: path.reason,
    hops: path.hops.length,
    fuelCost: path.fuelCost,
    travelSeconds: path.travelSeconds
  };
}

export function describeTransitGraph(graph) {
  if (!isPlainObject(graph)) return "No transit graph.";
  const realms = [...new Set(graph.nodes.map(node => node.realm))].sort();
  return `Transit graph · ${graph.nodes.length} worlds · ${graph.edges.length} portals · realms ${realms.join(", ")}.`;
}
