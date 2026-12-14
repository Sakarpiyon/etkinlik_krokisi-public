
import { Node, Edge, NodeType, RoadStroke } from '../types';

export interface PathResult {
  path: string[];
  distance: number;
}

export const findShortestPath = (
  nodes: Node[],
  edges: Edge[],
  startNodeId: string,
  endNodeId: string
): PathResult | null => {
  const distances: Record<string, number> = {};
  const previous: Record<string, string | null> = {};
  const queue: string[] = [];

  nodes.forEach(node => {
    distances[node.id] = Infinity;
    previous[node.id] = null;
    queue.push(node.id);
  });

  distances[startNodeId] = 0;

  while (queue.length > 0) {
    // Sort queue to get node with smallest distance
    queue.sort((a, b) => distances[a] - distances[b]);
    const u = queue.shift();

    if (!u || distances[u] === Infinity) break;
    if (u === endNodeId) {
      const path: string[] = [];
      let curr: string | null = u;
      while (curr) {
        path.unshift(curr);
        curr = previous[curr];
      }
      return { path, distance: distances[u] };
    }

    // Find neighbors
    const neighbors = edges.filter(e => e.from === u || e.to === u);
    for (const edge of neighbors) {
      const v = edge.from === u ? edge.to : edge.from;
      if (!queue.includes(v)) continue;

      const alt = distances[u] + edge.distance;
      if (alt < distances[v]) {
        distances[v] = alt;
        previous[v] = u;
      }
    }
  }

  return null;
};

export const calculateDistance = (n1: Node, n2: Node): number => {
  // Simple Euclidean distance for the graph weight
  return Math.sqrt(Math.pow(n2.x - n1.x, 2) + Math.pow(n2.y - n1.y, 2));
};

type Point = { x: number; y: number };

const EPS = 0.8;
const SNAP_DIST = 0.9;

const pointsClose = (a: Point, b: Point, eps = EPS) => {
  return Math.hypot(a.x - b.x, a.y - b.y) <= eps;
};

const pointToSegmentDistance = (p: Point, a: Point, b: Point) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (dx === 0 && dy === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy);
  const clamped = Math.max(0, Math.min(1, t));
  const proj = { x: a.x + clamped * dx, y: a.y + clamped * dy };
  return Math.hypot(p.x - proj.x, p.y - proj.y);
};

const projectPointOnSegment = (p: Point, a: Point, b: Point) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (dx === 0 && dy === 0) return a;
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy);
  const clamped = Math.max(0, Math.min(1, t));
  return { x: a.x + clamped * dx, y: a.y + clamped * dy };
};

const segmentIntersection = (p1: Point, p2: Point, p3: Point, p4: Point): Point | null => {
  const d1x = p2.x - p1.x;
  const d1y = p2.y - p1.y;
  const d2x = p4.x - p3.x;
  const d2y = p4.y - p3.y;
  const denom = d1x * d2y - d1y * d2x;
  if (Math.abs(denom) < 1e-6) return null;
  const s = ((p3.x - p1.x) * d2y - (p3.y - p1.y) * d2x) / denom;
  const t = ((p3.x - p1.x) * d1y - (p3.y - p1.y) * d1x) / denom;
  if (s < 0 || s > 1 || t < 0 || t > 1) return null;
  return { x: p1.x + s * d1x, y: p1.y + s * d1y };
};

const paramOnSegment = (a: Point, b: Point, p: Point) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx === 0 ? 0 : (p.x - a.x) / dx;
  }
  return dy === 0 ? 0 : (p.y - a.y) / dy;
};

export const buildRoadGraphFromStrokes = (strokes: RoadStroke[]) => {
  const segments: Array<{ a: Point; b: Point }> = [];
  strokes.forEach((stroke) => {
    for (let i = 0; i < stroke.points.length - 1; i += 1) {
      const a = stroke.points[i];
      const b = stroke.points[i + 1];
      if (pointsClose(a, b)) continue;
      segments.push({ a, b });
    }
  });

  const segmentPoints: Point[][] = segments.map((segment) => [segment.a, segment.b]);

  const endpoints = segments.flatMap((segment) => [segment.a, segment.b]);

  segments.forEach((segment, index) => {
    endpoints.forEach((point) => {
      const dist = pointToSegmentDistance(point, segment.a, segment.b);
      if (dist <= SNAP_DIST) {
        const projected = projectPointOnSegment(point, segment.a, segment.b);
        segmentPoints[index].push(projected);
      }
    });
  });

  for (let i = 0; i < segments.length; i += 1) {
    for (let j = i + 1; j < segments.length; j += 1) {
      const inter = segmentIntersection(segments[i].a, segments[i].b, segments[j].a, segments[j].b);
      if (!inter) continue;
      segmentPoints[i].push(inter);
      segmentPoints[j].push(inter);
    }
  }

  const nodes: Node[] = [];
  const edges: Edge[] = [];
  const edgeKey = new Set<string>();

  const getNodeId = (point: Point) => {
    const existing = nodes.find((node) => pointsClose(node, point));
    if (existing) return existing.id;
    const id = `road-node-${nodes.length + 1}`;
    nodes.push({ id, type: NodeType.CORRIDOR, label: 'YOL', x: point.x, y: point.y });
    return id;
  };

  segmentPoints.forEach((points, index) => {
    const segment = segments[index];
    const unique: Point[] = [];
    points.forEach((pt) => {
      if (!unique.some((u) => pointsClose(u, pt))) unique.push(pt);
    });
    unique.sort((p1, p2) => paramOnSegment(segment.a, segment.b, p1) - paramOnSegment(segment.a, segment.b, p2));
    for (let i = 0; i < unique.length - 1; i += 1) {
      const fromId = getNodeId(unique[i]);
      const toId = getNodeId(unique[i + 1]);
      if (fromId === toId) continue;
      const key = [fromId, toId].sort().join('--');
      if (edgeKey.has(key)) continue;
      edgeKey.add(key);
      const fromNode = nodes.find((n) => n.id === fromId);
      const toNode = nodes.find((n) => n.id === toId);
      if (!fromNode || !toNode) continue;
      edges.push({ from: fromId, to: toId, distance: calculateDistance(fromNode, toNode) });
    }
  });

  return { nodes, edges };
};
