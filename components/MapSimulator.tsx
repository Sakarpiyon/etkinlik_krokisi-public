import React, { useMemo, useRef, useEffect, useState, useCallback } from 'react';
import {
	MapPin,
	Navigation,
	Flag,
	Coffee,
	ChevronDown,
	ZoomIn,
	ZoomOut,
	Maximize,
	Building2,
	X,
	Search
} from 'lucide-react';
import { NodeType } from '../types';
import type { AppState, Node } from '../types';
import { findShortestPath, calculateDistance } from '../utils/graph';

interface MapSimulatorProps {
	state: AppState;
}

type LocationChoice = {
	id: string;
	label: string;
	sub?: string;
  kind: 'firm' | 'hall' | 'booth';
	hall?: string;
	firmId?: string;
  boothNodeId?: string;
};

const QUICK_ACCESS = ['WC', 'CAFE', 'EXIT', 'CARGO'] as const;
type QuickAccessType = typeof QUICK_ACCESS[number];

const MapSimulator: React.FC<MapSimulatorProps> = ({ state }) => {
	const [startNodeId, setStartNodeId] = useState<string>('');
	const [endNodeId, setEndNodeId] = useState<string>('');
  const [startChoiceId, setStartChoiceId] = useState<string>('');
  const [endChoiceId, setEndChoiceId] = useState<string>('');
	const [quickAccessEndId, setQuickAccessEndId] = useState<string | null>(null);
	const activeEndNodeId = quickAccessEndId || endNodeId;
  const [isPanelCollapsed, setIsPanelCollapsed] = useState(false);

	const [scale, setScale] = useState(1);
	const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isFitView, setIsFitView] = useState(true);
	const [isPanning, setIsPanning] = useState(false);
	const [panStart, setPanStart] = useState({ x: 0, y: 0 });
	const [imageSize, setImageSize] = useState<{ width: number; height: number } | null>(null);

	const [poiResults, setPoiResults] = useState<string[]>([]);
	const [nearbyFirmIds, setNearbyFirmIds] = useState<string[]>([]);
	const [selectedFirmId, setSelectedFirmId] = useState<string | null>(null);

	const [isLocationModalOpen, setIsLocationModalOpen] = useState(false);
	const [locationTarget, setLocationTarget] = useState<QuickAccessType | null>(null);
	const [locationSearch, setLocationSearch] = useState('');
	const [locationChoiceId, setLocationChoiceId] = useState<string>('');

	const [infoModal, setInfoModal] = useState<{ title: string; message: string } | null>(null);
  const [clearSignal, setClearSignal] = useState(0);
  const [openDropdown, setOpenDropdown] = useState<'start' | 'end' | null>(null);

  type Point = { x: number; y: number };

	const containerRef = useRef<HTMLDivElement>(null);
	const viewerRef = useRef<HTMLDivElement>(null);

	const fitToScreen = (imageSrc: string) => {
		if (!containerRef.current) return;
		const img = new Image();
		img.src = imageSrc;
		img.onload = () => {
			if (!containerRef.current) return;
			const cW = containerRef.current.offsetWidth - 10;
			const cH = containerRef.current.offsetHeight - 10;
			if (cW <= 0 || cH <= 0) return;
			setScale(Math.min(cW / img.width, cH / img.height, 1));
			setPosition({ x: 0, y: 0 });
      setIsFitView(true);
			setImageSize({ width: img.width, height: img.height });
		};
	};

  const clampPosition = (nextPos: { x: number; y: number }, nextScale: number) => {
    if (!containerRef.current || !imageSize) return nextPos;
    const containerW = containerRef.current.offsetWidth;
    const containerH = containerRef.current.offsetHeight;
    if (containerW <= 0 || containerH <= 0) return nextPos;
    const scaledW = imageSize.width * nextScale;
    const scaledH = imageSize.height * nextScale;
    const maxX = Math.max(0, (scaledW - containerW) / 2);
    const maxY = Math.max(0, (scaledH - containerH) / 2);
    return {
      x: Math.min(maxX, Math.max(-maxX, nextPos.x)),
      y: Math.min(maxY, Math.max(-maxY, nextPos.y))
    };
  };

	useEffect(() => {
		if (state.mapImage) {
			fitToScreen(state.mapImage);
		} else {
			setImageSize(null);
		}
	}, [state.mapImage]);

  useEffect(() => {
    if (!state.mapImage || !containerRef.current) return;
    const el = containerRef.current;
    const observer = new ResizeObserver(() => {
      if (isFitView) fitToScreen(state.mapImage);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [state.mapImage, isFitView]);

	const boothNodes = useMemo(() => state.mapData.nodes.filter(n => n.type === NodeType.BOOTH), [state.mapData.nodes]);
	const firmNodes = useMemo(() => boothNodes.filter(n => n.linkedFirmId), [boothNodes]);
  const manualBoothNodes = useMemo(() => boothNodes.filter(n => !n.linkedFirmId), [boothNodes]);

	const firmNodeMap = useMemo(() => {
		const map = new Map<string, string>();
		firmNodes.forEach((n) => {
			if (n.linkedFirmId && !map.has(n.linkedFirmId)) {
				map.set(n.linkedFirmId, n.id);
			}
		});
		return map;
	}, [firmNodes]);

	const hallOptions = useMemo(() => {
    const halls = Array.from(
      new Set(state.firms.map(f => f.hall).filter((hall): hall is string => Boolean(hall)))
    );
		return halls.sort((a, b) => a.localeCompare(b, 'tr'));
	}, [state.firms]);

  const normalizeBooth = useCallback((value: string | undefined) => (
    (value || '').toUpperCase().replace(/[–—]/g, '-').replace(/\s+/g, '')
  ), []);

  const extractRangeToken = useCallback((value: string | undefined) => {
    const match = normalizeBooth(value).match(/([A-Z0-9]+-\d+)([A-Z])-([A-Z])/);
    if (!match?.[1]) return null;
    return { base: match[1], start: match[2], end: match[3] };
  }, [normalizeBooth]);

  const extractSingleToken = useCallback((value: string | undefined) => {
    const match = normalizeBooth(value).match(/([A-Z0-9]+-\d+)([A-Z])?/);
    if (!match?.[1]) return null;
    return { base: match[1], letter: match[2] };
  }, [normalizeBooth]);

  const boothRangeMap = useMemo(() => {
    const map = new Map<string, string>();
    const letterBuckets = new Map<string, Set<string>>();
    const addRange = (value: string | undefined) => {
      const token = extractRangeToken(value);
      if (!token) return;
      const base = token.base.toLowerCase();
      map.set(base, `${base}${token.start.toLowerCase()}-${token.end.toLowerCase()}`);
    };
    const addSingle = (value: string | undefined) => {
      const token = extractSingleToken(value);
      if (!token?.base || !token.letter) return;
      const base = token.base.toLowerCase();
      if (!letterBuckets.has(base)) letterBuckets.set(base, new Set());
      letterBuckets.get(base)!.add(token.letter.toLowerCase());
    };
    state.firms.forEach((firm) => addRange(firm.boothNumber));
    boothNodes.forEach((node) => addRange(node.label));
    state.firms.forEach((firm) => addSingle(firm.boothNumber));
    boothNodes.forEach((node) => addSingle(node.label));
    letterBuckets.forEach((letters, base) => {
      if (map.has(base) || letters.size < 2) return;
      const sorted = Array.from(letters).sort((a, b) => a.charCodeAt(0) - b.charCodeAt(0));
      map.set(base, `${base}${sorted[0]}-${sorted[sorted.length - 1]}`);
    });
    return map;
  }, [state.firms, boothNodes, extractRangeToken, extractSingleToken]);

  const getBoothGroupKey = useCallback((value: string | undefined) => {
    const range = extractRangeToken(value);
    if (range) return `${range.base.toLowerCase()}${range.start.toLowerCase()}-${range.end.toLowerCase()}`;
    const single = extractSingleToken(value);
    if (!single?.base) return '';
    const base = single.base.toLowerCase();
    if (single.letter) return boothRangeMap.get(base) || `${base}${single.letter.toLowerCase()}`;
    return base;
  }, [extractRangeToken, extractSingleToken, boothRangeMap]);

  const getSharedFirmsForLabel = useCallback((value: string | undefined) => {
    let range = extractRangeToken(value);
    if (!range) {
      const grouped = getBoothGroupKey(value);
      range = extractRangeToken(grouped);
    }
    if (range) {
      const base = range.base.toLowerCase();
      const start = range.start.toLowerCase().charCodeAt(0);
      const end = range.end.toLowerCase().charCodeAt(0);
      return state.firms.filter((firm) => {
        const token = extractSingleToken(firm.boothNumber);
        if (!token?.base || !token.letter) return false;
        if (token.base.toLowerCase() !== base) return false;
        const code = token.letter.toLowerCase().charCodeAt(0);
        return code >= start && code <= end;
      });
    }

    // Also support shared stands represented by exact same booth number for multiple firms.
    const normalized = normalizeBooth(value).toLowerCase();
    if (!normalized) return [] as typeof state.firms;
    const exactMatches = state.firms.filter((firm) => normalizeBooth(firm.boothNumber).toLowerCase() === normalized);
    return exactMatches.length > 1 ? exactMatches : [];
  }, [state.firms, extractRangeToken, extractSingleToken, getBoothGroupKey]);

  const sharedFirmNodeMap = useMemo(() => {
    const map = new Map<string, string>();
    boothNodes.forEach((node) => {
      const sharedFirms = getSharedFirmsForLabel(node.label);
      sharedFirms.forEach((firm) => {
        if (!map.has(firm.id)) map.set(firm.id, node.id);
      });
    });
    return map;
  }, [boothNodes, getSharedFirmsForLabel]);

  const firmLookupNodeMap = useMemo(() => {
    const map = new Map<string, string>();
    firmNodeMap.forEach((nodeId, firmId) => map.set(firmId, nodeId));
    sharedFirmNodeMap.forEach((nodeId, firmId) => {
      if (!map.has(firmId)) map.set(firmId, nodeId);
    });
    return map;
  }, [firmNodeMap, sharedFirmNodeMap]);

	const locationOptions = useMemo<LocationChoice[]>(() => {
    const formatFirmNames = (names: string[]) => {
      if (names.length <= 3) return names.join(' / ');
      return `${names.slice(0, 3).join(' / ')} +${names.length - 3}`;
    };
    const getFirmNamesForBoothLabel = (label: string | undefined) => {
      const shared = getSharedFirmsForLabel(label);
      if (shared.length > 0) return shared.map((firm) => firm.name);
      const normalized = normalizeBooth(label).toLowerCase();
      const exact = state.firms.filter((firm) => normalizeBooth(firm.boothNumber).toLowerCase() === normalized);
      return exact.map((firm) => firm.name);
    };

    const firmOptions: LocationChoice[] = state.firms
      .filter((firm) => firmLookupNodeMap.has(firm.id))
      .map((firm) => ({
        id: `firm:${firm.id}`,
        label: `${firm.name}${firm.boothNumber ? ` (Stant ${firm.boothNumber})` : ''}`,
        sub: firm.hall || 'Salon yok',
        kind: 'firm',
        hall: firm.hall,
        firmId: firm.id
      }));

    const manualBoothOptions: LocationChoice[] = manualBoothNodes
      .filter((node) => (node.label || '').trim().length > 0)
      .map((node) => {
        const names = getFirmNamesForBoothLabel(node.label);
        const nameLabel = names.length > 0 ? formatFirmNames(names) : '';
        const boothLabel = node.label || '';
        return {
          id: `booth:${node.id}`,
          label: nameLabel ? `${nameLabel} (Stant ${boothLabel})` : boothLabel,
          sub: node.hall || 'Salon yok',
          kind: 'booth',
          hall: node.hall,
          boothNodeId: node.id
        };
      });

		const hallChoices: LocationChoice[] = hallOptions.map((hall) => ({
			id: `hall:${hall}`,
			label: `Salon: ${hall}`,
			sub: 'Tum firmalar',
			kind: 'hall',
			hall
		}));

    return [...firmOptions, ...manualBoothOptions, ...hallChoices];
  }, [state.firms, hallOptions, manualBoothNodes, firmLookupNodeMap, getSharedFirmsForLabel, normalizeBooth]);

	const startOptions = useMemo<LocationChoice[]>(() => locationOptions, [locationOptions]);
	const endOptions = useMemo<LocationChoice[]>(() => locationOptions, [locationOptions]);

	const resolveChoiceToNodeId = (choice: LocationChoice | undefined) => {
		if (!choice) return '';
		if (choice.kind === 'firm' && choice.firmId) {
			return firmLookupNodeMap.get(choice.firmId) || '';
		}
    if (choice.kind === 'booth' && choice.boothNodeId) {
      return choice.boothNodeId;
    }
		if (choice.kind === 'hall' && choice.hall) {
			const hallNode = state.mapData.nodes.find(n => n.hall === choice.hall && n.type === NodeType.BOOTH);
			if (hallNode) return hallNode.id;
			const fallback = state.mapData.nodes.find(n => n.hall === choice.hall);
			return fallback?.id || '';
		}
		return '';
	};

	const handleStartChange = (id: string) => {
		const choice = startOptions.find(opt => opt.id === id);
		const nodeId = resolveChoiceToNodeId(choice);
		if (!nodeId) {
			setInfoModal({ title: 'Konum bulunamadi', message: 'Secilen konum icin haritada isaret yok.' });
			return;
		}
		setStartNodeId(nodeId);
    setStartChoiceId(id);
    setPoiResults([]);
    setQuickAccessEndId(null);
    setNearbyFirmIds([]);
  };

  const clearStart = () => {
    setStartNodeId('');
    setStartChoiceId('');
		setPoiResults([]);
		setQuickAccessEndId(null);
		setNearbyFirmIds([]);
	};

	const handleEndChange = (id: string) => {
		const choice = endOptions.find(opt => opt.id === id);
		const nodeId = resolveChoiceToNodeId(choice);
		if (!nodeId) {
			setInfoModal({ title: 'Hedef bulunamadi', message: 'Secilen hedef icin haritada isaret yok.' });
			return;
		}
		setEndNodeId(nodeId);
    setEndChoiceId(id);
		setPoiResults([]);
		setQuickAccessEndId(null);
		setNearbyFirmIds([]);
	};

  const clearEnd = () => {
    setEndNodeId('');
    setEndChoiceId('');
    setQuickAccessEndId(null);
    setPoiResults([]);
    setNearbyFirmIds([]);
  };

  const clearAll = () => {
    setStartNodeId('');
    setEndNodeId('');
    setStartChoiceId('');
    setEndChoiceId('');
    setQuickAccessEndId(null);
    setPoiResults([]);
    setNearbyFirmIds([]);
    setIsPanelCollapsed(false);
    setClearSignal((s) => s + 1);
    if (state.mapImage) fitToScreen(state.mapImage);
  };

  const roadNodes = useMemo(() => state.roadData?.nodes || [], [state.roadData?.nodes]);
  const roadEdges = useMemo(() => state.roadData?.edges || [], [state.roadData?.edges]);

  const projectPointOnSegment = (p: Point, a: Point, b: Point) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if (dx === 0 && dy === 0) return a;
    const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy);
    const clamped = Math.max(0, Math.min(1, t));
    return { x: a.x + clamped * dx, y: a.y + clamped * dy };
  };

  const findClosestRoadPoint = useCallback((target: Point) => {
    if (roadNodes.length === 0 || roadEdges.length === 0) return null;
    const nodeById = new Map(roadNodes.map((node) => [node.id, node] as const));
    let best: { point: Point; fromId: string; toId: string; dist: number } | null = null;
    roadEdges.forEach((edge) => {
      const fromNode = nodeById.get(edge.from);
      const toNode = nodeById.get(edge.to);
      if (!fromNode || !toNode) return;
      const projected = projectPointOnSegment(target, fromNode, toNode);
      const dist = Math.hypot(projected.x - target.x, projected.y - target.y);
      if (!best || dist < best.dist) {
        best = { point: projected, fromId: edge.from, toId: edge.to, dist };
      }
    });
    return best;
  }, [roadEdges, roadNodes]);

  const routeGraph = useMemo(() => {
    if (!startNodeId || !activeEndNodeId) return null;
    if (roadNodes.length === 0 || roadEdges.length === 0) return null;
    const startNode = state.mapData.nodes.find((n) => n.id === startNodeId);
    const endNode = state.mapData.nodes.find((n) => n.id === activeEndNodeId);
    if (!startNode || !endNode) return null;
    const startSnap = findClosestRoadPoint({ x: startNode.x, y: startNode.y });
    const endSnap = findClosestRoadPoint({ x: endNode.x, y: endNode.y });
    if (!startSnap || !endSnap) return null;
    const startId = 'road-temp-start';
    const endId = 'road-temp-end';
    const tempStart = { id: startId, type: NodeType.CORRIDOR, label: 'YOL', x: startSnap.point.x, y: startSnap.point.y } as Node;
    const tempEnd = { id: endId, type: NodeType.CORRIDOR, label: 'YOL', x: endSnap.point.x, y: endSnap.point.y } as Node;
    const nodes = [...roadNodes, tempStart, tempEnd];
    const edges = [...roadEdges];
    const nodeById = new Map(nodes.map((node) => [node.id, node] as const));
    const linkTemp = (tempId: string, snap: { point: Point; fromId: string; toId: string }) => {
      const tempNode = nodeById.get(tempId);
      const fromNode = nodeById.get(snap.fromId);
      const toNode = nodeById.get(snap.toId);
      if (!tempNode || !fromNode || !toNode) return;
      edges.push({ from: tempId, to: snap.fromId, distance: calculateDistance(tempNode, fromNode) });
      edges.push({ from: tempId, to: snap.toId, distance: calculateDistance(tempNode, toNode) });
    };
    linkTemp(startId, startSnap);
    linkTemp(endId, endSnap);
    return { nodes, edges, startId, endId };
  }, [activeEndNodeId, findClosestRoadPoint, roadEdges, roadNodes, startNodeId, state.mapData.nodes]);

  const pathResult = useMemo(() => {
    if (!startNodeId || !activeEndNodeId) return null;
    if (routeGraph) {
      return findShortestPath(routeGraph.nodes, routeGraph.edges, routeGraph.startId, routeGraph.endId);
    }
    return findShortestPath(state.mapData.nodes, state.mapData.edges, startNodeId, activeEndNodeId);
  }, [activeEndNodeId, routeGraph, startNodeId, state.mapData]);

  const routePoints = useMemo(() => {
    if (pathResult) {
      const nodeSource = routeGraph?.nodes || state.mapData.nodes;
      return pathResult.path
        .map((id) => nodeSource.find(n => n.id === id))
        .filter(Boolean)
        .map((node) => ({ x: node!.x, y: node!.y }));
    }
    return [];
  }, [activeEndNodeId, pathResult, routeGraph, startNodeId, state.mapData.nodes]);

  const linePoints = useMemo(() => {
    if (!routePoints || routePoints.length === 0) return null;
    return routePoints.map((point) => `${point.x},${point.y}`).join(' ');
  }, [routePoints]);

  const routeHalls = useMemo(() => {
    const zones = state.mapData.zones || [];
    if (zones.length === 0 || routePoints.length === 0) return [] as string[];
    const unique = new Set<string>();
    const getZoneHalls = (zone: typeof zones[number]) => {
      const fromArray = Array.isArray(zone.linkedHalls) && zone.linkedHalls.length > 0 ? zone.linkedHalls : [];
      const legacy = zone.linkedHall ? [zone.linkedHall] : [];
      return Array.from(new Set([...fromArray, ...legacy].map((h) => (h || '').trim()).filter(Boolean)));
    };
    routePoints.forEach((point) => {
      const zone = zones.find((z) => (
        point.x >= z.x && point.x <= z.x + z.width && point.y >= z.y && point.y <= z.y + z.height
      ));
      if (!zone) return;
      const labels = getZoneHalls(zone);
      if (labels.length === 0) {
        if (zone.name) unique.add(zone.name);
        return;
      }
      labels.forEach((label) => unique.add(label));
    });
    return Array.from(unique);
  }, [routePoints, state.mapData.zones]);

  const baseMinutes = useMemo(() => (
    pathResult ? Math.ceil(pathResult.distance / 30) : null
  ), [pathResult]);
  const hallPenaltyMinutes = useMemo(() => routeHalls.length * 2, [routeHalls.length]);
  const totalMinutes = useMemo(() => (
    baseMinutes === null ? null : Math.ceil((baseMinutes + hallPenaltyMinutes) * 0.85)
  ), [baseMinutes, hallPenaltyMinutes]);

  const flowArrows = useMemo(() => {
    if (!routePoints || routePoints.length < 2) return [];
    const segments = routePoints.slice(0, -1).map((point, idx) => {
      const next = routePoints[idx + 1];
      const dx = next.x - point.x;
      const dy = next.y - point.y;
      return { start: point, end: next, length: Math.hypot(dx, dy), angle: (Math.atan2(dy, dx) * 180) / Math.PI };
    });
    const total = segments.reduce((sum, segment) => sum + segment.length, 0);
    if (total <= 1) return [];
    const count = Math.min(5, Math.max(1, Math.round(total / 3)));
    const targets = Array.from({ length: count }, (_, idx) => ((idx + 1) / (count + 1)) * total);
    const arrows: { x: number; y: number; angle: number }[] = [];
    let cursor = 0;
    let segIndex = 0;
    for (const dist of targets) {
      while (segIndex < segments.length && cursor + segments[segIndex].length < dist) {
        cursor += segments[segIndex].length;
        segIndex += 1;
      }
      if (segIndex >= segments.length) break;
      const seg = segments[segIndex];
      const offset = dist - cursor;
      const ratio = seg.length === 0 ? 0 : offset / seg.length;
      arrows.push({
        x: seg.start.x + (seg.end.x - seg.start.x) * ratio,
        y: seg.start.y + (seg.end.y - seg.start.y) * ratio,
        angle: seg.angle
      });
    }
    return arrows;
  }, [routePoints]);

  const flowArrowScale = 0.1 * Math.min(0.9, Math.max(0.25, 1 / Math.max(scale, 0.001)));
  const flowArrowTiming = useMemo(() => {
    const startDelay = 1;
    const step = 1;
    const hold = 2;
    const base = Math.max(0, (flowArrows.length - 1) * step + hold);
    const total = Math.max(1, startDelay + base);
    return { startDelay, step, hold, total };
  }, [flowArrows.length]);


	useEffect(() => {
		if (!containerRef.current || !imageSize) return;
		if (!startNodeId || !activeEndNodeId) return;

    const nodeSource = routeGraph?.nodes || state.mapData.nodes;
    const startNode = nodeSource.find(n => n.id === (routeGraph?.startId || startNodeId));
    const endNode = nodeSource.find(n => n.id === (routeGraph?.endId || activeEndNodeId));
		if (!startNode || !endNode) return;

    const containerW = containerRef.current.offsetWidth;
    const containerH = containerRef.current.offsetHeight;
    const padding = Math.min(240, Math.min(containerW, containerH) * 0.2);
    const cW = containerW - padding * 2;
    const cH = containerH - padding * 2;
    if (cW <= 0 || cH <= 0) return;
		const sx = (startNode.x / 100) * imageSize.width;
		const sy = (startNode.y / 100) * imageSize.height;
		const ex = (endNode.x / 100) * imageSize.width;
		const ey = (endNode.y / 100) * imageSize.height;

		const minX = Math.min(sx, ex);
		const minY = Math.min(sy, ey);
		const maxX = Math.max(sx, ex);
		const maxY = Math.max(sy, ey);
		const dx = Math.max(maxX - minX, 1);
		const dy = Math.max(maxY - minY, 1);

    const fitScale = Math.min(cW / dx, cH / dy, 2.52);
		const nextScale = Math.max(0.05, fitScale);

		const midX = (minX + maxX) / 2;
		const midY = (minY + maxY) / 2;
		const nextPos = {
      x: (imageSize.width / 2 - midX) * nextScale,
      y: (imageSize.height / 2 - midY) * nextScale
		};

    setIsFitView(false);
		setScale(nextScale);
    setPosition(clampPosition(nextPos, nextScale));
  }, [activeEndNodeId, imageSize, routeGraph, startNodeId, state.mapData.nodes]);

  const handleCreateRoute = () => {
    if (!startNodeId || !activeEndNodeId) {
      setInfoModal({ title: 'Eksik secim', message: 'Lutfen baslangic ve varis noktasi secin.' });
      return;
    }
    if (!pathResult) {
      setInfoModal({ title: 'Rota bulunamadi', message: 'Secilen noktalar arasinda gecerli yol bulunamadi.' });
      return;
    }
    setIsPanelCollapsed(true);
  };

	const openLocationModal = (target: QuickAccessType) => {
		setLocationTarget(target);
		setLocationSearch('');
		setLocationChoiceId('');
		setIsLocationModalOpen(true);
	};

	const getChoiceHall = (choice: LocationChoice | undefined) => {
		if (!choice) return '';
		if (choice.kind === 'hall') return choice.hall || '';
		if (choice.kind === 'firm' && choice.firmId) {
			const firm = state.firms.find(f => f.id === choice.firmId);
			return firm?.hall || '';
		}
    if (choice.kind === 'booth' && choice.boothNodeId) {
      const node = state.mapData.nodes.find(n => n.id === choice.boothNodeId);
      return node?.hall || '';
    }
		return '';
	};

	const runQuickAccess = (typeKey: QuickAccessType, choiceId: string) => {
		const choice = locationOptions.find(opt => opt.id === choiceId);
		const hall = getChoiceHall(choice);
		if (!hall && typeKey !== 'EXIT') {
			setInfoModal({ title: 'Salon bulunamadi', message: 'Secilen firma veya salon icin salon bilgisi yok.' });
			return;
		}
    const startNodeIdFromChoice = resolveChoiceToNodeId(choice);
    const startNode = state.mapData.nodes.find(n => n.id === startNodeIdFromChoice);
    if (!startNode) {
      setInfoModal({ title: 'Konum bulunamadi', message: 'Secilen konum icin haritada isaret yok.' });
      return;
    }

		const pois = state.mapData.nodes.filter(n => {
      if (typeKey === 'EXIT') {
        const isExit = n.type === NodeType.POI && n.label.toUpperCase() === 'EXIT';
        const isEntrance = n.type === NodeType.POI && n.label.toUpperCase() === 'ENTRANCE';
        const isGate = n.type === NodeType.GATE;
        return isExit || isEntrance || isGate;
      }
			if (n.type !== NodeType.POI) return false;
			if (n.label.toUpperCase() !== typeKey) return false;
      return !hall || n.hall === hall;
		});

		if (pois.length === 0) {
      const fallbackPois = state.mapData.nodes.filter(n => {
        if (typeKey === 'EXIT') {
          const isExit = n.type === NodeType.POI && n.label.toUpperCase() === 'EXIT';
          const isEntrance = n.type === NodeType.POI && n.label.toUpperCase() === 'ENTRANCE';
          const isGate = n.type === NodeType.GATE;
          return isExit || isEntrance || isGate;
        }
        if (n.type !== NodeType.POI) return false;
        return n.label.toUpperCase() === typeKey;
      });
      if (fallbackPois.length === 0) {
        setInfoModal({ title: 'Sonuc bulunamadi', message: 'Uygun POI konumu bulunamadi.' });
        return;
      }
      const nearestFallback = fallbackPois.reduce((best, current) => {
        const bestDist = Math.hypot(best.x - startNode.x, best.y - startNode.y);
        const currentDist = Math.hypot(current.x - startNode.x, current.y - startNode.y);
        return currentDist < bestDist ? current : best;
      });
      setPoiResults(fallbackPois.map(p => p.id));
      setQuickAccessEndId(nearestFallback.id);
      setStartNodeId(startNode.id);
      setStartChoiceId(choiceId);
      setEndNodeId('');
      setEndChoiceId('');
      setNearbyFirmIds([]);
      setInfoModal({
        title: 'Salon disi POI (Point of Interest) secildi',
        message: 'Secilen salonda uygun POI (Point of Interest) bulunamadi. En yakin POI diger alanlardan secildi.'
      });
      return;
    }

    const nearestPoi = pois.reduce((best, current) => {
      const bestDist = Math.hypot(best.x - startNode.x, best.y - startNode.y);
      const currentDist = Math.hypot(current.x - startNode.x, current.y - startNode.y);
      return currentDist < bestDist ? current : best;
    });

		setPoiResults(pois.map(p => p.id));
    setQuickAccessEndId(nearestPoi.id);
    setStartNodeId(startNode.id);
    setStartChoiceId(choiceId);
		setEndNodeId('');
    setEndChoiceId('');
		setNearbyFirmIds([]);
	};

	const handleLocationConfirm = () => {
		if (!locationTarget || !locationChoiceId) {
			setInfoModal({ title: 'Secim gerekli', message: 'Lutfen nerede oldugunuzu secin.' });
			return;
		}
		runQuickAccess(locationTarget, locationChoiceId);
		setIsLocationModalOpen(false);
	};

	const filteredLocationOptions = useMemo(() => {
		const q = locationSearch.trim().toLowerCase();
		if (!q) return locationOptions;
		return locationOptions.filter(opt => {
			return (opt.label || '').toLowerCase().includes(q) || (opt.sub || '').toLowerCase().includes(q);
		});
	}, [locationOptions, locationSearch]);

	const handleMapClick = (e: React.MouseEvent) => {
		if (!viewerRef.current || isPanning) return;
		const rect = viewerRef.current.getBoundingClientRect();
		const x = ((e.clientX - rect.left) / rect.width) * 100;
		const y = ((e.clientY - rect.top) / rect.height) * 100;
    const countWithin = (r: number) => boothNodes.filter(node => {
			const dx = node.x - x;
			const dy = node.y - y;
			return Math.sqrt(dx * dx + dy * dy) <= r;
		}).length;

		const densityProbe = countWithin(5);
		const radius = densityProbe > 12 ? 1 : densityProbe < 4 ? 3 : 2;

    const nearby = boothNodes.filter(node => {
			const dx = node.x - x;
			const dy = node.y - y;
			return Math.sqrt(dx * dx + dy * dy) <= radius;
		});
		setNearbyFirmIds(nearby.map(n => n.id));
	};

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    setIsFitView(false);
    const nextScale = Math.min(20, Math.max(0.05, scale * (e.deltaY > 0 ? 0.92 : 1.08)));
    if (!imageSize) {
      setScale(nextScale);
      setPosition((prev) => clampPosition(prev, nextScale));
      return;
    }
    const nodeSource = routeGraph?.nodes || state.mapData.nodes;
    const startNode = nodeSource.find(n => n.id === (routeGraph?.startId || startNodeId));
    const endNode = nodeSource.find(n => n.id === (routeGraph?.endId || activeEndNodeId));
    const anchorX = startNode && endNode
      ? ((startNode.x + endNode.x) / 2 / 100) * imageSize.width
      : imageSize.width / 2;
    const anchorY = startNode && endNode
      ? ((startNode.y + endNode.y) / 2 / 100) * imageSize.height
      : imageSize.height / 2;
    const offsetX = anchorX - imageSize.width / 2;
    const offsetY = anchorY - imageSize.height / 2;
    const nextPos = {
      x: position.x + (scale - nextScale) * offsetX,
      y: position.y + (scale - nextScale) * offsetY
    };
    setScale(nextScale);
    setPosition(clampPosition(nextPos, nextScale));
  };

  const selectedNode = selectedFirmId
    ? state.mapData.nodes.find(n => n.id === selectedFirmId)
		: null;
  const selectedFirm = selectedNode?.linkedFirmId
    ? state.firms.find(f => f.id === selectedNode.linkedFirmId)
    : selectedNode?.label
      ? state.firms.find(f => normalizeBooth(f.boothNumber).toLowerCase() === normalizeBooth(selectedNode.label).toLowerCase())
      : null;
  const sharedFirms = useMemo(() => getSharedFirmsForLabel(selectedNode?.label), [selectedNode, getSharedFirmsForLabel]);

  const getNodeLabel = (nodeId: string) => {
    const node = state.mapData.nodes.find(n => n.id === nodeId);
    if (!node) return '';
    if (node.linkedFirmId) {
      return state.firms.find(f => f.id === node.linkedFirmId)?.name || '';
    }
    return node.label || '';
  };

  const getFirmByNodeId = (nodeId: string) => {
    const node = state.mapData.nodes.find(n => n.id === nodeId);
    if (!node?.linkedFirmId) return null;
    return state.firms.find(f => f.id === node.linkedFirmId) || null;
  };

	return (
		<div className="grid grid-cols-1 lg:grid-cols-3 gap-12 h-full min-h-0">
      <div
        className={`lg:col-span-1 flex justify-center items-start min-h-0 transition-all duration-300 ${isPanelCollapsed ? 'lg:hidden' : ''}`}
        onClick={() => {
          if (!isPanelCollapsed) return;
          setIsPanelCollapsed(false);
          if (state.mapImage) fitToScreen(state.mapImage);
        }}
      >
				<div className="w-[340px] h-[680px] bg-slate-900 rounded-[3.5rem] p-4 border-[12px] border-slate-800 shadow-2xl flex flex-col relative ring-4 ring-slate-100">
					<div className="absolute top-0 left-1/2 -translate-x-1/2 w-32 h-6 bg-slate-800 rounded-b-2xl z-50" />
					<div className="flex-1 bg-white rounded-[2.5rem] overflow-hidden flex flex-col pt-10">
						<div className="px-8 mb-6">
							<h4 className="text-sm font-black text-slate-800 tracking-tight">
								FairNav <span className="text-blue-600">Sim</span>
							</h4>
						</div>

						<div className="flex-1 overflow-y-auto px-6 space-y-4">
							<div className="bg-slate-50 p-4 rounded-3xl space-y-3">
								<SearchableDropdown
									options={startOptions}
                  value={startChoiceId}
									onChange={handleStartChange}
                  onClear={clearStart}
                  clearSignal={clearSignal}
                  isOpen={openDropdown === 'start'}
                  onToggle={() => setOpenDropdown((prev) => (prev === 'start' ? null : 'start'))}
                  onClose={() => setOpenDropdown(null)}
									placeholder="Başlangıç"
									icon={Navigation}
								/>
								<SearchableDropdown
									options={endOptions}
                  value={endChoiceId}
									onChange={handleEndChange}
                  onClear={clearEnd}
                  clearSignal={clearSignal}
                  isOpen={openDropdown === 'end'}
                  onToggle={() => setOpenDropdown((prev) => (prev === 'end' ? null : 'end'))}
                  onClose={() => setOpenDropdown(null)}
									placeholder="Varış"
									icon={MapPin}
								/>
                <button
                  onClick={handleCreateRoute}
                  disabled={!startNodeId || !activeEndNodeId}
                  className="w-full py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest bg-slate-900 text-white disabled:opacity-40"
                >
                  Yeni Rota Olustur
                </button>
							</div>

							<div className="grid grid-cols-2 gap-3">
								<QuickAccess onClick={() => openLocationModal('WC')} icon={<Navigation size={14} />} label="WC" />
								<QuickAccess onClick={() => openLocationModal('CAFE')} icon={<Coffee size={14} />} label="CAFE" />
								<QuickAccess onClick={() => openLocationModal('EXIT')} icon={<Flag size={14} />} label="CIKIS" />
								<QuickAccess onClick={() => openLocationModal('CARGO')} icon={<Building2 size={14} />} label="KARGO" />
							</div>

              {pathResult && (
								<div className="bg-blue-600 rounded-3xl p-6 text-white shadow-xl animate-in zoom-in-95">
                  <p className="text-[10px] font-black uppercase tracking-widest opacity-60 mb-2">Tahmini Varis</p>
                  <p className="text-3xl font-black">{totalMinutes} Dakika</p>
                  <p className="text-[10px] font-bold uppercase tracking-widest opacity-70 mt-2">
                    Salon Gecis Eki: +{hallPenaltyMinutes} dk
                  </p>
                  {routeHalls.length > 0 && (
                    <p className="text-[10px] font-bold uppercase tracking-widest opacity-60 mt-1">
                      Salonlar: {routeHalls.join(', ')}
                    </p>
                  )}
								</div>
							)}
						</div>

            <div className="px-6 pb-6 mt-6">
              <button
                onClick={clearAll}
                className="w-full py-3 rounded-2xl text-xs font-black uppercase bg-slate-100 text-slate-600 hover:bg-slate-200"
              >
                Temizle
              </button>
            </div>
					</div>
				</div>
			</div>

      <div className={`flex flex-col gap-8 h-full min-h-0 ${isPanelCollapsed ? 'lg:col-span-3' : 'lg:col-span-2'}`}>
				<div
					ref={containerRef}
					className="flex-1 min-h-0 bg-slate-900 rounded-[3.5rem] border-[16px] border-slate-800 shadow-2xl relative overflow-hidden flex items-center justify-center"
          onWheel={handleWheel}
				>
          {isPanelCollapsed && (
            <button
              onClick={() => {
                setIsPanelCollapsed(false);
                if (state.mapImage) fitToScreen(state.mapImage);
              }}
              className="absolute top-8 left-8 z-[120] flex items-center gap-2 px-4 py-2 rounded-xl bg-white/90 backdrop-blur-md text-slate-700 text-[10px] font-black uppercase shadow-2xl border border-slate-100"
            >
              <Search size={14} className="text-blue-600" /> Arama Paneli
            </button>
          )}
					{state.mapImage && (
						<div
							ref={viewerRef}
							onMouseDown={(e) => {
								setIsPanning(true);
								setPanStart({ x: e.clientX - position.x, y: e.clientY - position.y });
							}}
							onMouseMove={(e) => {
                if (isPanning) {
                  const nextPos = { x: e.clientX - panStart.x, y: e.clientY - panStart.y };
                  setPosition(clampPosition(nextPos, scale));
                }
							}}
							onMouseUp={() => setIsPanning(false)}
							onMouseLeave={() => setIsPanning(false)}
							onClick={handleMapClick}
							className="relative transition-all duration-300 ease-out origin-center bg-white"
							style={{ transform: `translate(${position.x}px, ${position.y}px) scale(${scale})`, width: 'fit-content', height: 'fit-content', lineHeight: 0 }}
						>
							<img
								src={state.mapImage}
                className="pointer-events-none block relative z-10"
								style={{ maxWidth: 'none', width: 'auto', height: 'auto' }}
							/>

							{poiResults.map(id => {
								const n = state.mapData.nodes.find(node => node.id === id);
								if (!n) return null;
								return (
									<div
										key={n.id}
										className="absolute w-20 h-20 -ml-10 -mt-10 border-4 border-amber-500 bg-amber-500/20 rounded-full animate-ping z-40"
										style={{ left: `${n.x}%`, top: `${n.y}%` }}
									/>
								);
							})}

							{nearbyFirmIds.map(id => {
								const node = state.mapData.nodes.find(n => n.id === id);
								if (!node) return null;
								return (
									<button
										key={node.id}
										onClick={(e) => {
											e.stopPropagation();
											setSelectedFirmId(node.id);
										}}
										className="absolute w-9 h-9 -ml-4.5 -mt-4.5 rounded-full bg-emerald-500/90 ring-4 ring-white shadow-2xl z-50 flex items-center justify-center"
										style={{ left: `${node.x}%`, top: `${node.y}%`, transform: `scale(${1 / scale})` }}
									>
										<MapPin size={14} className="text-white" />
									</button>
								);
							})}

              <svg
                className="absolute inset-0 w-full h-full pointer-events-none z-50"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
              >
                <defs>
                  <marker
                    id="flowArrow"
                    viewBox="0 0 10 10"
                    refX="3"
                    refY="5"
                    markerWidth="3"
                    markerHeight="3"
                    orient="auto"
                    markerUnits="strokeWidth"
                  >
                    <path d="M 0 0 L 10 5 L 0 10 z" fill="#ef4444" />
                  </marker>
                </defs>
                {linePoints && (
                  <polyline
                    points={linePoints}
                    fill="none"
                    stroke="#ef4444"
                    strokeWidth={6}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeDasharray="1 7"
                    vectorEffect="non-scaling-stroke"
                    markerEnd="url(#flowArrow)"
                  >
                    <animate
                      attributeName="stroke-dashoffset"
                      from="0"
                      to="-28"
                      dur="1s"
                      repeatCount="indefinite"
                    />
                  </polyline>
                )}
                {flowArrows.length > 0 && (
                  <g>
                    {flowArrows.map((arrow, idx) => (
                      <g
                        key={`flow-arrow-${idx}`}
                        transform={`translate(${arrow.x} ${arrow.y}) rotate(${arrow.angle}) scale(${flowArrowScale})`}
                      >
                        <path d="M -1.6 -2.4 L 3.2 0 L -1.6 2.4 Z" fill="#ef4444">
                          <animate
                            attributeName="opacity"
                            values="0;1;0"
                            keyTimes={`0;${(flowArrowTiming.startDelay + idx * flowArrowTiming.step) / flowArrowTiming.total};1`}
                            calcMode="discrete"
                            dur={`${flowArrowTiming.total}s`}
                            repeatCount="indefinite"
                          />
                        </path>
                      </g>
                    ))}
                  </g>
                )}
              </svg>

              {(() => {
                const startNode = state.mapData.nodes.find(n => n.id === startNodeId);
                if (!startNode) return null;
                const startLabel = getNodeLabel(startNodeId);
                const startFirm = getFirmByNodeId(startNodeId);
                return (
                  <div
                    className="absolute z-50"
                    style={{ left: `${startNode.x}%`, top: `${startNode.y}%`, transform: `scale(${1 / scale})` }}
                  >
                    <div className="absolute -left-5 -top-5 w-10 h-10 rounded-full bg-blue-500/30 animate-ping" />
                    <div className="absolute -left-5 -top-5 w-10 h-10 rounded-full bg-blue-600 border-4 border-white shadow-2xl flex items-center justify-center">
                      <MapPin size={16} className="text-white" />
                    </div>
                    {startLabel && (
                      <div className="absolute left-8 -top-10 px-3 py-2 rounded-2xl bg-slate-900 text-white text-[10px] font-black uppercase shadow-lg border border-slate-700 max-w-[140px] whitespace-normal break-words leading-tight">
                        <div>{startLabel}</div>
                        {startFirm?.boothNumber && (
                          <div className="mt-1 text-[9px] font-black uppercase text-slate-300">Stant {startFirm.boothNumber}</div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}
              {(() => {
                const endNode = state.mapData.nodes.find(n => n.id === activeEndNodeId);
                if (!endNode) return null;
                const endLabel = getNodeLabel(activeEndNodeId);
                const endFirm = getFirmByNodeId(activeEndNodeId);
                return (
                  <div
                    className="absolute z-50"
                    style={{ left: `${endNode.x}%`, top: `${endNode.y}%`, transform: `scale(${1 / scale})` }}
                  >
                    <div className="absolute -left-5 -top-5 w-10 h-10 rounded-full bg-red-600 border-4 border-white shadow-2xl flex items-center justify-center animate-pulse">
                      <Flag size={16} className="text-white" />
                    </div>
                    {endLabel && (
                      <div className="absolute left-8 -top-10 px-3 py-2 rounded-2xl bg-slate-900 text-white text-[10px] font-black uppercase shadow-lg border border-slate-700 max-w-[140px] whitespace-normal break-words leading-tight">
                        <div>{endLabel}</div>
                        {endFirm?.boothNumber && (
                          <div className="mt-1 text-[9px] font-black uppercase text-slate-300">Stant {endFirm.boothNumber}</div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}
						</div>
					)}

					<div className="absolute bottom-12 right-12 flex flex-col gap-4">
            <ZoomButton
              onClick={() => {
                setIsFitView(false);
                setScale((s) => {
                  const next = Math.min(20, s * 1.3);
                  setPosition((prev) => clampPosition(prev, next));
                  return next;
                });
              }}
              icon={<ZoomIn size={24} />}
            />
            <ZoomButton
              onClick={() => {
                setIsFitView(false);
                setScale((s) => {
                  const next = Math.max(0.05, s / 1.3);
                  setPosition((prev) => clampPosition(prev, next));
                  return next;
                });
              }}
              icon={<ZoomOut size={24} />}
            />
            <ZoomButton
              onClick={() => {
                if (state.mapImage) fitToScreen(state.mapImage);
              }}
              icon={<Maximize size={24} />}
            />
					</div>
				</div>
			</div>

			{isLocationModalOpen && (
				<ModalShell title="Başlangıç" onClose={() => setIsLocationModalOpen(false)}>
					<div className="space-y-4">
						<div className="relative">
							<Search size={14} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
							<input
								value={locationSearch}
								onChange={(e) => setLocationSearch(e.target.value)}
								placeholder="Firma ya da salon ara"
								className="w-full pl-10 pr-4 py-3 rounded-2xl border border-slate-200 text-xs font-bold"
							/>
						</div>
						<div className="max-h-64 overflow-y-auto border border-slate-100 rounded-2xl p-2">
							{filteredLocationOptions.length === 0 && (
								<div className="px-3 py-3 text-[11px] font-bold text-slate-400">Sonuc bulunamadi.</div>
							)}
							{filteredLocationOptions.map((opt) => (
								<button
									key={opt.id}
									onClick={() => setLocationChoiceId(opt.id)}
									className={`w-full text-left px-4 py-3 rounded-xl text-xs font-bold transition-all ${locationChoiceId === opt.id ? 'bg-blue-600 text-white' : 'hover:bg-slate-50 text-slate-700'}`}
								>
									<div>{opt.label}</div>
									{opt.sub && <div className={`text-[10px] ${locationChoiceId === opt.id ? 'text-blue-100' : 'text-slate-400'}`}>{opt.sub}</div>}
								</button>
							))}
						</div>
						<div className="flex gap-3">
							<button
								onClick={() => setIsLocationModalOpen(false)}
								className="flex-1 py-3 rounded-2xl text-xs font-black uppercase bg-slate-100 text-slate-700"
							>
								Iptal
							</button>
							<button
								onClick={handleLocationConfirm}
								className="flex-1 py-3 rounded-2xl text-xs font-black uppercase bg-blue-600 text-white"
							>
								Onayla
							</button>
						</div>
					</div>
				</ModalShell>
			)}

			{infoModal && (
				<ModalShell title={infoModal.title} onClose={() => setInfoModal(null)}>
					<p className="text-sm text-slate-600 font-bold mb-6">{infoModal.message}</p>
					<button
						onClick={() => setInfoModal(null)}
						className="w-full py-3 rounded-2xl text-xs font-black uppercase bg-blue-600 text-white"
					>
						Tamam
					</button>
				</ModalShell>
			)}

      {(selectedFirm || selectedNode) && (
        <ModalShell title="" onClose={() => setSelectedFirmId(null)}>
					<div className="space-y-3">
            <div className="text-lg font-black text-slate-800 uppercase italic">
              {selectedFirm?.name || selectedNode?.label || 'Bilinmeyen Stant'}
            </div>
            <div className="text-xs font-bold text-slate-500 uppercase">
              Salon: {selectedFirm?.hall || selectedNode?.hall || 'Bilinmiyor'}
            </div>
            {selectedFirm?.boothNumber && (
              <div className="text-xs font-black text-blue-600 uppercase">Stant: {selectedFirm.boothNumber}</div>
            )}
            {sharedFirms.length > 1 && (
              <div className="pt-2 border-t border-slate-100">
                <div className="text-[10px] font-black uppercase text-slate-500 tracking-widest">Paylasilan Stant</div>
                <div className="mt-2 max-h-40 overflow-y-auto space-y-1">
                  {sharedFirms.map((firm) => (
                    <div key={firm.id} className="text-xs font-bold text-slate-700">
                      {firm.name}
                    </div>
                  ))}
                </div>
              </div>
            )}
					</div>
				</ModalShell>
			)}
		</div>
	);
};

const SearchableDropdown = ({ options, value, onChange, onClear, clearSignal, isOpen, onToggle, onClose, placeholder, icon: Icon }: any) => {
	const [query, setQuery] = useState('');
	const selected = options.find((o: any) => o.id === value);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const normalizeText = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

	const filteredOptions = useMemo(() => {
    const q = normalizeText(query.trim());
		if (!q) return options;
		return options.filter((o: any) => {
      const label = normalizeText(o.label || '');
      const sub = normalizeText(o.sub || '');
			return label.includes(q) || sub.includes(q);
		});
	}, [options, query]);

  useEffect(() => {
    if (!isOpen) return;
    const id = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [isOpen]);

  useEffect(() => {
    onClose?.();
    setQuery('');
  }, [clearSignal]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (!wrapperRef.current) return;
      if (event.target instanceof Node && wrapperRef.current.contains(event.target)) return;
      onClose?.();
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [isOpen, onClose]);

	return (
    <div className="relative" ref={wrapperRef}>
			<div
				onClick={() => {
          onToggle?.();
					if (!isOpen) setQuery('');
				}}
				className="w-full bg-white px-5 py-4 rounded-2xl text-[11px] font-black border border-slate-100 flex justify-between items-center cursor-pointer"
			>
				<div className="flex items-center gap-3">
					<Icon size={14} className="text-blue-500" />
					<span className={selected ? 'text-slate-800' : 'text-slate-400'}>
						{selected ? selected.label : placeholder}
					</span>
				</div>
				<ChevronDown size={14} className="text-slate-300" />
			</div>
			{isOpen && (
        <div className="absolute top-full left-0 right-0 mt-2 bg-white rounded-2xl shadow-2xl z-[220] border border-slate-50 overflow-hidden flex flex-col">
					<div className="px-2 pt-2 pb-1">
						<input
              ref={inputRef}
							value={query}
							onChange={(e) => setQuery(e.target.value)}
							placeholder="Ara..."
							className="w-full px-3 py-2 text-[10px] font-bold bg-slate-50 rounded-xl border border-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-200"
						/>
					</div>
          <div className="max-h-56 overflow-y-auto p-2">
            {filteredOptions.length === 0 ? (
              <div className="px-3 py-3 text-[10px] font-bold text-slate-400">Sonuc bulunamadi.</div>
            ) : (
              filteredOptions.map((o: any) => (
                <div
                  key={o.id}
                  onClick={() => { onChange(o.id); onClose?.(); setQuery(''); }}
                  className="p-3 hover:bg-slate-50 rounded-xl cursor-pointer text-[10px] font-bold"
                >
                  {o.label} <span className="text-slate-300 ml-2">{o.sub}</span>
                </div>
              ))
            )}
          </div>
          {selected && onClear && (
            <div className="px-3 py-3 border-t border-slate-100 bg-white">
              <button
                onClick={() => {
                  onClear();
                  setQuery('');
                  onClose?.();
                }}
                className="w-full px-3 py-2 rounded-xl bg-slate-100 text-[10px] font-black uppercase text-slate-500 hover:bg-slate-200"
              >
                Temizle
              </button>
            </div>
					)}
				</div>
			)}
		</div>
	);
};

const QuickAccess = ({ icon, label, onClick }: any) => (
	<button onClick={onClick} className="flex flex-col items-center justify-center gap-2 p-4 bg-slate-50 hover:bg-blue-50 rounded-3xl transition-all border border-transparent hover:border-blue-100">
		<div className="text-blue-600">{icon}</div>
		<span className="text-[9px] font-black uppercase tracking-widest text-slate-500">{label}</span>
	</button>
);

const ZoomButton = ({ onClick, icon }: any) => (
  <button onClick={onClick} className="w-16 h-16 bg-white/50 hover:bg-white backdrop-blur-md rounded-2xl shadow-2xl flex items-center justify-center text-slate-600 hover:text-blue-600 border border-slate-100 transition-all active:scale-90 opacity-60 hover:opacity-100">
		{icon}
	</button>
);

const ModalShell = ({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) => (
  <div
    className="fixed inset-0 z-[300] bg-slate-900/70 flex items-center justify-center p-6"
    onClick={onClose}
  >
    <div
      className="bg-white rounded-[2rem] w-full max-w-lg p-8 shadow-2xl relative"
      onClick={(e) => e.stopPropagation()}
    >
			<button onClick={onClose} className="absolute top-5 right-5 p-2 rounded-full text-slate-300 hover:text-slate-500">
				<X size={18} />
			</button>
      {title ? <h3 className="text-lg font-black text-slate-800 uppercase mb-4">{title}</h3> : null}
			{children}
		</div>
	</div>
);

export default MapSimulator;
