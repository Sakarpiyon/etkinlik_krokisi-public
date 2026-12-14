import { Firm, Node, NodeType, Zone } from '../types';

export const createZoneFromDraw = (
  drawStart: { x: number; y: number },
  drawEnd: { x: number; y: number },
  existingCount: number
): Zone | null => {
  const width = Math.abs(drawEnd.x - drawStart.x);
  const height = Math.abs(drawEnd.y - drawStart.y);
  if (width <= 0.2 || height <= 0.2) return null;
  return {
    id: `z-${Date.now()}`,
    name: `ALAN ${existingCount + 1}`,
    x: Math.min(drawStart.x, drawEnd.x),
    y: Math.min(drawStart.y, drawEnd.y),
    width,
    height,
    type: 'hall'
  };
};

export const createCorridorNode = (x: number, y: number): Node => ({
  id: `n-${Date.now()}`,
  type: NodeType.CORRIDOR,
  label: 'Nokta',
  x,
  y,
  isLocked: false
});

export const createFirmNode = (x: number, y: number, firm: Firm): Node => ({
  id: `n-f-${Date.now()}`,
  type: NodeType.BOOTH,
  label: firm.name,
  linkedFirmId: firm.id,
  x,
  y,
  isLocked: false,
  hall: firm.hall
});

export const findNearbyNode = (nodes: Node[], x: number, y: number, threshold = 0.35): Node | undefined => {
  return nodes.find((n) => Math.sqrt(Math.pow(n.x - x, 2) + Math.pow(n.y - y, 2)) < threshold);
};
