
import React, { useState, useRef, useMemo, useEffect, useCallback } from 'react';
import { 
  Plus, MousePointer2, ArrowRight, Trash2, Search, CheckCircle2, 
  ZoomIn, ZoomOut, Maximize, Move, X, ChevronLeft, ChevronRight, 
  Square, Layout, Navigation2, RefreshCw, Zap, ScanText, Building2, 
  Hash, Lock, Unlock, Check, FilterX, AlertTriangle, AlertCircle, Coffee, CircleDot,
  ChevronDown, Loader2, ListOrdered, Percent, Info, StopCircle, Play,
  Scan
} from 'lucide-react';
import { AppState, Node, NodeType, Zone, ScanResultItem, Firm, MapData, RoadStroke } from '../types';
import { cleanText, getFuzzyMatch } from '../domain/match';
import { resolveDetectedType } from '../constants/poi';
import { runGeminiDetections } from '../services/gemini';
import { getZoneImage } from '../services/zoneImage';
import { SidebarItem, ToolIconButton, TabButton, ZoomButton } from './ui/MapEditorControls';
import { createCorridorNode, createFirmNode, createZoneFromDraw, findNearbyNode } from '../domain/mapActions';
import { buildRoadGraphFromStrokes } from '../utils/graph';
import { tr } from '../i18n/tr';

interface MapEditorProps {
  state: AppState;
  onUpdateState: (newState: Partial<AppState>) => void;
  onScanStatusChange?: (status: { active: boolean; nextName?: string; isPaused: boolean }) => void;
  onScanControlsChange?: (controls: { togglePause: () => void; cancel: () => void }) => void;
  onNotify?: (message: string, title?: string) => void;
  mode?: 'map' | 'road';
}

const ROAD_AI_PROMPT =
  'Goruntudeki yurunebilir yol izlerini, giris/cikis noktalarini ve donemec noktalarini bul. '
  + 'Koordinatlar %0-100 arasi olmali. JSON formatinda don: { "detections": [{ "text": "ROAD|ENTRANCE|EXIT|TURN", "x": 0-100, "y": 0-100 }] }.';

const ROAD_EXAMPLE_TAGS = ['ROAD', 'ENTRANCE', 'EXIT', 'TURN'] as const;
type RoadExampleTag = typeof ROAD_EXAMPLE_TAGS[number];
const ROAD_LINE_COLOR_PRESETS = [
  { label: 'Kirmizi', value: '#ef4444' },
  { label: 'Siyah', value: '#0f172a' },
  { label: 'Gri', value: '#64748b' },
  { label: 'Mavi', value: '#2563eb' },
  { label: 'Yesil', value: '#16a34a' },
  { label: 'Beyaz', value: '#ffffff' },
  { label: 'Turuncu', value: '#f97316' },
  { label: 'Sari', value: '#facc15' }
];

const MapEditor: React.FC<MapEditorProps> = ({ state, onUpdateState, onScanStatusChange, onScanControlsChange, onNotify, mode = 'map' }) => {
  const isRoadMode = mode === 'road';
  const [tool, setTool] = useState<'node' | 'edge' | 'select' | 'place-firm' | 'pan' | 'zone' | 'line'>('pan');
  const [sidebarTab, setSidebarTab] = useState<'firms' | 'zones' | 'results'>(isRoadMode ? 'zones' : 'firms');
  const [searchQuery, setSearchQuery] = useState('');
  const [openHall, setOpenHall] = useState<string>('');
  const [isUnmatchedOpen, setIsUnmatchedOpen] = useState(false);
  
  const [scanQueue, setScanQueue] = useState<Zone[]>([]);
  const [isScanPaused, setIsScanPaused] = useState(false);
  const [activeScanId, setActiveScanId] = useState<string | null>(null);
  const scanCancelRef = useRef(false);
  const isScanPausedRef = useRef(false);

  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [hoveredTooltipNodeId, setHoveredTooltipNodeId] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [newZoneId, setNewZoneId] = useState<string | null>(null);
  const [selectedFirmId, setSelectedFirmId] = useState<string | null>(null);
  const [roadTag, setRoadTag] = useState<RoadExampleTag>('ROAD');
  const [lineColor, setLineColor] = useState('#ef4444');
  const [lineThickness, setLineThickness] = useState<'thin' | 'medium' | 'thick'>('thin');
  const [isLinePaletteOpen, setIsLinePaletteOpen] = useState(false);
  const [isOlderStrokesOpen, setIsOlderStrokesOpen] = useState(false);
  const [showMatchedNodes, setShowMatchedNodes] = useState(true);
  const [showUnmatchedNodes, setShowUnmatchedNodes] = useState(true);
  const [showPoiNodes, setShowPoiNodes] = useState(true);
  const [showManualNodes, setShowManualNodes] = useState(true);
  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
  const [bulkSelection, setBulkSelection] = useState<Record<string, boolean>>({});
  const [bulkSearch, setBulkSearch] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<{ type: 'node' | 'zone'; id: string } | null>(null);
  const [isClearRoadModalOpen, setIsClearRoadModalOpen] = useState(false);
  const [lockInfo, setLockInfo] = useState<string | null>(null);
  const [draggingZoneId, setDraggingZoneId] = useState<string | null>(null);
  const [draggingOffsetY, setDraggingOffsetY] = useState(0);
  const [draggingY, setDraggingY] = useState(0);
  const [draggingHeight, setDraggingHeight] = useState(0);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [dragRect, setDragRect] = useState<{ left: number; width: number } | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number } | null>(null);

  const notify = useCallback((message: string, title = 'Bilgi') => {
    if (onNotify) {
      onNotify(message, title);
      return;
    }
    console.warn(`[${title}] ${message}`);
  }, [onNotify]);

  const [scale, setScale] = useState(1);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isFitView, setIsFitView] = useState(true);
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });
  const [isDrawingZone, setIsDrawingZone] = useState(false);
  const [drawStart, setDrawStart] = useState({ x: 0, y: 0 });
  const [drawEnd, setDrawEnd] = useState({ x: 0, y: 0 });
  const [isDrawingLine, setIsDrawingLine] = useState(false);
  const [lineStart, setLineStart] = useState({ x: 0, y: 0 });
  const [lineEnd, setLineEnd] = useState({ x: 0, y: 0 });
  const [selectedRoadStrokeId, setSelectedRoadStrokeId] = useState<string | null>(null);
  
  const viewerRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const zonesListRef = useRef<HTMLDivElement>(null);
  const zoneItemRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const imageSizeRef = useRef<{ width: number; height: number } | null>(null);
  const tooltipHideTimerRef = useRef<number | null>(null);

  const getRoadTagConfig = (tag: RoadExampleTag) => {
    if (tag === 'ENTRANCE') return { type: NodeType.GATE, label: 'ENTRANCE' };
    if (tag === 'EXIT') return { type: NodeType.GATE, label: 'EXIT' };
    if (tag === 'TURN') return { type: NodeType.CORRIDOR, label: 'TURN' };
    return { type: NodeType.CORRIDOR, label: 'ROAD' };
  };

  const activeRoadTag = roadTag;

  const createRoadNodeAt = (x: number, y: number, tag: RoadExampleTag) => {
    const config = getRoadTagConfig(tag);
    const id = `n-r-${Date.now()}-${Math.random()}`;
    return { id, type: config.type, label: config.label, x, y } as Node;
  };

  const createRoadStroke = (
    points: { x: number; y: number }[],
    color: string,
    thickness: RoadStroke['thickness']
  ): RoadStroke => {
    return {
      id: `road-stroke-${Date.now()}-${Math.random()}`,
      color,
      thickness,
      points
    };
  };
  const getPointOwnerZoneId = (
    x: number,
    y: number,
    zones: Zone[]
  ) => {
    const owner = zones.find((zone) => isPointInZone(x, y, zone));
    return owner?.id || '';
  };

  const getNodesForZone = (zone: Zone) => {
    return activeMapData.nodes.filter((node) => (
      isPointInZone(node.x, node.y, zone) && getPointOwnerZoneId(node.x, node.y, activeMapData.zones || []) === zone.id
    ));
  };

  const removeZoneAndData = (zoneId: string) => {
    const zone = (activeMapData.zones || []).find((z) => z.id === zoneId);
    if (!zone) return;
    const nextZones = (activeMapData.zones || []).filter((z) => z.id !== zoneId);
    const nextNodes = activeMapData.nodes.filter((node) => (
      getPointOwnerZoneId(node.x, node.y, activeMapData.zones || []) !== zoneId
    ));
    updateActiveMapData({
      ...activeMapData,
      zones: nextZones,
      nodes: nextNodes
    });
    const isRoadResult = (result: ScanResultItem) => result.isRoad === true;
    const nextResults = state.lastScanResults.filter((result) => {
      if (result.zoneId !== zoneId) return true;
      return isRoadMode ? !isRoadResult(result) : isRoadResult(result);
    });
    onUpdateState({ lastScanResults: nextResults });
  };

  const clearRoadDesign = () => {
    if (!isRoadMode) return;
    updateActiveMapData({ ...activeMapData, nodes: [], edges: [], zones: [], roadStrokes: [] });
    onUpdateState({ lastScanResults: state.lastScanResults.filter((result) => !result.isRoad) });
    setSelectedNodeId(null);
    setSelectedZoneId(null);
    setNewZoneId(null);
    setDeleteTarget(null);
    setSelectedRoadStrokeId(null);
  };

  const activeMapData = useMemo<MapData>(() => {
    if (isRoadMode) return state.roadData || { nodes: [], edges: [], zones: [] };
    return state.mapData;
  }, [isRoadMode, state.roadData, state.mapData]);

  const updateActiveMapData = useCallback((next: MapData) => {
    if (isRoadMode) {
      onUpdateState({ roadData: next });
      return;
    }
    onUpdateState({ mapData: next });
  }, [isRoadMode, onUpdateState]);

  const scanResults = useMemo(() => {
    return state.lastScanResults.filter((result) => (
      isRoadMode ? result.isRoad === true : result.isRoad !== true
    ));
  }, [state.lastScanResults, isRoadMode]);

  useEffect(() => {
    if (!isRoadMode) return;
    const strokes = activeMapData.roadStrokes || [];
    const { nodes, edges } = buildRoadGraphFromStrokes(strokes);
    updateActiveMapData({
      ...activeMapData,
      nodes,
      edges
    });
  }, [isRoadMode, activeMapData.roadStrokes, updateActiveMapData]);

  useEffect(() => {
    if (isRoadMode) {
      setSidebarTab('zones');
      return;
    }
  }, [isRoadMode]);

  const assignedHalls = useMemo(() => {
    const set = new Set<string>();
    activeMapData.zones?.forEach((zone) => {
      const hall = (zone.linkedHall || '').trim();
      if (hall) set.add(hall);
    });
    return set;
  }, [activeMapData.zones]);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredFirms = useMemo(() => {
    if (!normalizedQuery) return state.firms;
    return state.firms.filter((firm) => {
      const nameMatch = firm.name.toLowerCase().includes(normalizedQuery);
      const hallMatch = firm.hall.toLowerCase().includes(normalizedQuery);
      const boothMatch = firm.boothNumber.toLowerCase().includes(normalizedQuery);
      return nameMatch || hallMatch || boothMatch;
    });
  }, [normalizedQuery, state.firms]);

  const normalizeBoothText = (value: string | undefined) => {
    return (value || '')
      .toUpperCase()
      .replace(/[–—]/g, '-')
      .replace(/\s+/g, '');
  };

  const normalizeHallText = (value: string | undefined) => {
    return (value || '')
      .toLowerCase()
      .replace(/\s+/g, '')
      .replace(/[^a-z0-9]/g, '')
      .replace(/^(hall|salon)/, '');
  };

  const allHallOptions = useMemo(() => (
    Array.from(new Set(state.firms.map((f) => (f.hall || '').trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'tr'))
  ), [state.firms]);

  const getZoneHallDisplay = useCallback((zone?: Zone) => {
    return (zone?.linkedHall || '').trim() || 'SALON YOK';
  }, []);

  const parseRangeToken = (value: string | undefined) => {
    if (!value) return null;
    const rangeMatch = normalizeBoothText(value).match(/([A-Z0-9]+-\d+)([A-Z])-([A-Z])/);
    if (!rangeMatch?.[1]) return null;
    return { base: rangeMatch[1], start: rangeMatch[2], end: rangeMatch[3] };
  };

  const parseSingleToken = (value: string | undefined) => {
    if (!value) return null;
    const singleMatch = normalizeBoothText(value).match(/([A-Z0-9]+-\d+)([A-Z])?/);
    if (!singleMatch?.[1]) return null;
    return { base: singleMatch[1], letter: singleMatch[2] };
  };

  const extractFirstRangeToken = (value: string | undefined) => {
    if (!value) return null;
    const rangeMatch = normalizeBoothText(value).match(/([A-Z0-9]+-\d+)([A-Z])-([A-Z])/);
    if (!rangeMatch?.[1]) return null;
    return { base: rangeMatch[1], start: rangeMatch[2], end: rangeMatch[3] };
  };

  const extractFirstSingleToken = (value: string | undefined) => {
    if (!value) return null;
    const singleMatch = normalizeBoothText(value).match(/([A-Z0-9]+-\d+)([A-Z])?/);
    if (!singleMatch?.[1]) return null;
    return { base: singleMatch[1], letter: singleMatch[2] };
  };

  const boothRangeMap = useMemo(() => {
    const map = new Map<string, string>();
    const letterBuckets = new Map<string, Set<string>>();
    const normalizeBase = (base: string) => base.toLowerCase();
    const addRange = (value: string | undefined) => {
      const token = extractFirstRangeToken(value);
      if (!token) return;
      const base = normalizeBase(token.base);
      map.set(base, `${base}${token.start.toLowerCase()}-${token.end.toLowerCase()}`);
    };
    const addSingle = (value: string | undefined) => {
      const token = extractFirstSingleToken(value);
      if (!token?.base || !token.letter) return;
      const base = normalizeBase(token.base);
      if (!letterBuckets.has(base)) letterBuckets.set(base, new Set());
      letterBuckets.get(base)!.add(token.letter.toLowerCase());
    };
    state.firms.forEach((firm) => addRange(firm.boothNumber));
    activeMapData.nodes.forEach((node) => {
      if (node.type !== NodeType.BOOTH) return;
      addRange(node.label);
    });
    state.firms.forEach((firm) => addSingle(firm.boothNumber));
    activeMapData.nodes.forEach((node) => {
      if (node.type !== NodeType.BOOTH) return;
      addSingle(node.label);
    });
    letterBuckets.forEach((letters, base) => {
      if (map.has(base) || letters.size < 2) return;
      const sorted = Array.from(letters).sort((a, b) => a.charCodeAt(0) - b.charCodeAt(0));
      map.set(base, `${base}${sorted[0]}-${sorted[sorted.length - 1]}`);
    });
    return map;
  }, [state.firms, activeMapData.nodes]);

  const getBoothGroupKey = useCallback((value: string | undefined) => {
    if (!value) return '';
    const normalizeBase = (base: string) => base.toLowerCase();
    const rangeToken = extractFirstRangeToken(value);
    if (rangeToken) {
      const base = normalizeBase(rangeToken.base);
      return `${base}${rangeToken.start.toLowerCase()}-${rangeToken.end.toLowerCase()}`;
    }
    const singleToken = extractFirstSingleToken(value);
    if (singleToken?.base) {
      const base = normalizeBase(singleToken.base);
      if (singleToken.letter) {
        return boothRangeMap.get(base) || `${base}${singleToken.letter.toLowerCase()}`;
      }
      return base;
    }
    return value.trim().toLowerCase();
  }, [boothRangeMap]);

  const extractRangeBoothLabel = (value: string | undefined) => {
    const token = extractFirstRangeToken(value);
    if (!token) return '';
    return `${token.base}${token.start}-${token.end}`;
  };

  const extractPrimaryBoothLabel = (value: string | undefined) => {
    const rangeLabel = extractRangeBoothLabel(value);
    if (rangeLabel) return rangeLabel;
    const singleToken = extractFirstSingleToken(value);
    if (!singleToken?.base) return '';
    return singleToken.letter ? `${singleToken.base}${singleToken.letter}` : singleToken.base;
  };

  const isBoothLabel = (value: string | undefined) => Boolean(extractPrimaryBoothLabel(value));

  const resolveBoothLabel = (nodeLabel: string | undefined, firmBooth: string | undefined) => {
    const nodeRange = extractRangeBoothLabel(nodeLabel);
    if (nodeRange) return nodeRange;
    const nodeBooth = extractPrimaryBoothLabel(nodeLabel);
    if (nodeBooth) {
      return nodeBooth;
    }
    return firmBooth?.trim() || '';
  };

  const normalizeBooth = (value: string | undefined) => normalizeBoothText(value).toLowerCase();

  const getFirmsForBoothLabel = (label: string | undefined) => {
    const normalizedLabel = resolveBoothLabel(label, undefined);
    const rangeToken = extractFirstRangeToken(normalizedLabel);
    if (rangeToken) {
      const base = rangeToken.base.toLowerCase();
      const start = rangeToken.start.toLowerCase().charCodeAt(0);
      const end = rangeToken.end.toLowerCase().charCodeAt(0);
      return state.firms.filter((firm) => {
        const token = extractFirstSingleToken(firm.boothNumber);
        if (!token?.base || !token.letter) return false;
        if (token.base.toLowerCase() !== base) return false;
        const code = token.letter.toLowerCase().charCodeAt(0);
        return code >= start && code <= end;
      });
    }

    const singleToken = extractFirstSingleToken(normalizedLabel);
    if (singleToken?.base) {
      const groupedKey = getBoothGroupKey(normalizedLabel);
      const groupedRange = extractFirstRangeToken(groupedKey);
      if (groupedRange) {
        const base = groupedRange.base.toLowerCase();
        const start = groupedRange.start.toLowerCase().charCodeAt(0);
        const end = groupedRange.end.toLowerCase().charCodeAt(0);
        return state.firms.filter((firm) => {
          const token = extractFirstSingleToken(firm.boothNumber);
          if (!token?.base || !token.letter) return false;
          if (token.base.toLowerCase() !== base) return false;
          const code = token.letter.toLowerCase().charCodeAt(0);
          return code >= start && code <= end;
        });
      }
      return state.firms.filter((firm) => {
        const token = extractFirstSingleToken(firm.boothNumber);
        if (!token?.base) return false;
        if (token.base.toLowerCase() !== singleToken.base.toLowerCase()) return false;
        if (singleToken.letter) return token.letter?.toLowerCase() === singleToken.letter.toLowerCase();
        return !token.letter;
      });
    }

    return [];
  };

  const findBestFirmMatch = (ocrText: string, linkedHall?: string) => {
    const normalizedText = normalizeBooth(ocrText);
    const linkedHallKey = normalizeHallText(linkedHall);
    const hallFiltered = state.firms.filter((f) => {
      if (!linkedHallKey) return true;
      return normalizeHallText(f.hall) === linkedHallKey;
    });
    const preferredPool = hallFiltered.length > 0 ? hallFiltered : state.firms;

    const exactBooth = preferredPool.find((f) => f.boothNumber && normalizeBooth(f.boothNumber) === normalizedText);
    if (exactBooth) return exactBooth;

    const detectedGroup = getBoothGroupKey(ocrText);
    if (detectedGroup) {
      const grouped = preferredPool.find((f) => getBoothGroupKey(f.boothNumber) === detectedGroup);
      if (grouped) return grouped;
    }

    const fuzzyPreferred = preferredPool.find((f) => getFuzzyMatch(ocrText, f.boothNumber) || getFuzzyMatch(ocrText, f.name));
    if (fuzzyPreferred) return fuzzyPreferred;
    if (preferredPool === state.firms) return undefined;
    return state.firms.find((f) => getFuzzyMatch(ocrText, f.boothNumber) || getFuzzyMatch(ocrText, f.name));
  };

  const boothGroups = useMemo(() => {
    const groups = new Map<string, Firm[]>();
    state.firms.forEach((firm) => {
      const booth = getBoothGroupKey(firm.boothNumber);
      if (!booth) return;
      if (!groups.has(booth)) groups.set(booth, []);
      groups.get(booth)!.push(firm);
    });
    groups.forEach((list) => list.sort((a, b) => a.name.localeCompare(b.name, 'tr')));
    return groups;
  }, [state.firms, getBoothGroupKey]);

  const mappedFirmIds = useMemo(() => {
    const ids = new Set<string>();
    activeMapData.nodes.forEach((node) => {
      if (node.linkedFirmId) ids.add(node.linkedFirmId);
    });
    return ids;
  }, [activeMapData.nodes]);

  const mappedBooths = useMemo(() => {
    const booths = new Set<string>();
    activeMapData.nodes.forEach((node) => {
      const nodeBoothLabel = extractPrimaryBoothLabel(node.label);
      if (nodeBoothLabel) {
        const nodeBooth = getBoothGroupKey(nodeBoothLabel);
        if (nodeBooth) booths.add(nodeBooth);
      }
      if (!node.linkedFirmId) return;
      const firm = state.firms.find((f) => f.id === node.linkedFirmId);
      const booth = getBoothGroupKey(firm?.boothNumber);
      if (booth) booths.add(booth);
    });
    return booths;
  }, [activeMapData.nodes, state.firms, getBoothGroupKey]);

  const unmatchedFirms = useMemo(() => {
    return filteredFirms.filter((firm) => {
      const booth = getBoothGroupKey(firm.boothNumber);
      return !mappedFirmIds.has(firm.id) && (!booth || !mappedBooths.has(booth));
    });
  }, [filteredFirms, mappedFirmIds, mappedBooths]);

  const firmsByHall = useMemo(() => {
    const groups = new Map<string, Firm[]>();
    filteredFirms.forEach((firm) => {
      const key = firm.hall?.trim() || 'SALON YOK';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(firm);
    });
    return Array.from(groups.entries()).sort(([a], [b]) => a.localeCompare(b, 'tr'));
  }, [filteredFirms]);

  const hallStats = useMemo(() => {
    const bucket = (value: string | undefined) => normalizeHallText(value) || '__none__';
    const stats = new Map<string, { total: number; matched: number; unmatched: number; unnamed: number }>();

    firmsByHall.forEach(([hall, firms]) => {
      const hallBooths = new Set<string>();
      let matched = 0;
      firms.forEach((firm) => {
        const booth = getBoothGroupKey(firm.boothNumber);
        if (booth) hallBooths.add(booth);
        const isMapped = mappedFirmIds.has(firm.id) || (booth && mappedBooths.has(booth));
        if (isMapped) matched += 1;
      });

      let unnamed = 0;
      activeMapData.nodes.forEach((node) => {
        if (node.type !== NodeType.BOOTH) return;
        if (bucket(node.hall) !== bucket(hall)) return;
        if (node.linkedFirmId) return;
        const nodeBooth = getBoothGroupKey(node.label);
        if (!nodeBooth || !hallBooths.has(nodeBooth)) unnamed += 1;
      });

      stats.set(hall, {
        total: firms.length,
        matched,
        unmatched: Math.max(0, firms.length - matched),
        unnamed
      });
    });

    return stats;
  }, [firmsByHall, mappedFirmIds, mappedBooths, activeMapData.nodes, getBoothGroupKey]);

  const currentZoneData = useMemo(() => 
    activeMapData.zones?.find(z => z.id === selectedZoneId),
    [activeMapData.zones, selectedZoneId]
  );
  const currentNodeData = useMemo(() =>
    activeMapData.nodes.find(n => n.id === selectedNodeId),
    [activeMapData.nodes, selectedNodeId]
  );

  useEffect(() => {
    setLockInfo(null);
  }, [selectedZoneId, selectedNodeId]);

  useEffect(() => {
    return () => {
      if (tooltipHideTimerRef.current) {
        window.clearTimeout(tooltipHideTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    onScanStatusChange?.({
      active: scanQueue.length > 0,
      nextName: scanQueue[0]?.name,
      isPaused: isScanPaused
    });
  }, [scanQueue, isScanPaused, onScanStatusChange]);

  useEffect(() => {
    isScanPausedRef.current = isScanPaused;
  }, [isScanPaused]);

  useEffect(() => {
    onScanControlsChange?.({
      togglePause: () => setIsScanPaused((prev) => !prev),
      cancel: () => {
        scanCancelRef.current = true;
        setScanQueue([]);
      }
    });
  }, [onScanControlsChange]);

  useEffect(() => {
    if (!draggingZoneId) return;

    const computeIndex = (clientY: number) => {
      const zones = activeMapData.zones || [];
      const filtered = zones.filter(z => z.id !== draggingZoneId);
      let nextIndex = filtered.length;
      for (let i = 0; i < filtered.length; i += 1) {
        const el = zoneItemRefs.current[filtered[i].id];
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        const mid = rect.top + rect.height / 2;
        if (clientY < mid) {
          nextIndex = i;
          break;
        }
      }
      return nextIndex;
    };

    const handleMove = (e: PointerEvent) => {
      setDraggingY(e.clientY);
      setDragOverIndex(computeIndex(e.clientY));
    };

    const handleUp = () => {
      const finalIndex = dragOverIndex ?? computeIndex(draggingY);
      const zones = activeMapData.zones || [];
      const moved = zones.find(z => z.id === draggingZoneId);
      if (!moved) {
        setDraggingZoneId(null);
        setDragOverIndex(null);
        return;
      }
      const filtered = zones.filter(z => z.id !== draggingZoneId);
      const insertIndex = Math.min(Math.max(finalIndex, 0), filtered.length);
      filtered.splice(insertIndex, 0, moved);
      updateActiveMapData({ ...activeMapData, zones: filtered });
      setDraggingZoneId(null);
      setDragOverIndex(null);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [draggingZoneId, dragOverIndex, updateActiveMapData, activeMapData.zones, activeMapData]);

  const isPointInZone = (x: number, y: number, zone: Zone) => {
    return x >= zone.x && x <= zone.x + zone.width && y >= zone.y && y <= zone.y + zone.height;
  };

  const reorderZones = (fromId: string, toId: string) => {
    if (fromId === toId) return;
    const zones = [...(activeMapData.zones || [])];
    const fromIndex = zones.findIndex(z => z.id === fromId);
    const toIndex = zones.findIndex(z => z.id === toId);
    if (fromIndex < 0 || toIndex < 0) return;
    const [moved] = zones.splice(fromIndex, 1);
    zones.splice(toIndex, 0, moved);
    updateActiveMapData({ ...activeMapData, zones });
  };

  const fitToScreen = (imageSrc: string) => {
    if (!containerRef.current) return;
    const img = new Image();
    img.src = imageSrc;
    img.onload = () => {
      imageSizeRef.current = { width: img.width, height: img.height };
      const cW = containerRef.current!.offsetWidth - 10;
      const cH = containerRef.current!.offsetHeight - 10;
      if (cW <= 0 || cH <= 0) return;
      setScale(Math.min(cW / img.width, cH / img.height, 1));
      setPosition({ x: 0, y: 0 });
      setIsFitView(true);
    };
  };

  const clampPosition = (nextPos: { x: number; y: number }, nextScale: number) => {
    if (!containerRef.current || !imageSizeRef.current) return nextPos;
    const { width, height } = imageSizeRef.current;
    const containerW = containerRef.current.offsetWidth;
    const containerH = containerRef.current.offsetHeight;
    if (containerW <= 0 || containerH <= 0) return nextPos;
    const scaledW = width * nextScale;
    const scaledH = height * nextScale;
    const maxX = Math.max(0, (scaledW - containerW) / 2);
    const maxY = Math.max(0, (scaledH - containerH) / 2);
    return {
      x: Math.min(maxX, Math.max(-maxX, nextPos.x)),
      y: Math.min(maxY, Math.max(-maxY, nextPos.y))
    };
  };

  useEffect(() => {
    if (state.mapImage) {
      const id = window.requestAnimationFrame(() => fitToScreen(state.mapImage));
      return () => window.cancelAnimationFrame(id);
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

  const clearTooltipHideTimer = () => {
    if (tooltipHideTimerRef.current) {
      window.clearTimeout(tooltipHideTimerRef.current);
      tooltipHideTimerRef.current = null;
    }
  };

  const activeTooltipId = selectedNodeId || hoveredTooltipNodeId || hoveredNodeId;

  const roadStrokes = activeMapData.roadStrokes || [];
  const visibleRoadStrokes = roadStrokes.slice(Math.max(roadStrokes.length - 3, 0));
  const olderRoadStrokes = roadStrokes.slice(0, Math.max(roadStrokes.length - 3, 0));
  const formatRoadIndex = (index: number) => String(index + 1).padStart(2, '0');
  const isToolPanelHidden = isRoadMode && isDrawingLine;

  

  const openBulkModal = () => {
    const zones = activeMapData.zones || [];
    if (zones.length === 0) {
      notify('Once alan tanimlamalisiniz.', 'Eksik Islem');
      return;
    }
    const initialSelection: Record<string, boolean> = {};
    zones.forEach((zone) => {
      const wasSent = scanResults.some((r) => r.zoneId === zone.id);
      initialSelection[zone.id] = !wasSent;
    });
    setBulkSelection(initialSelection);
    setBulkSearch('');
    setIsBulkModalOpen(true);
  };

  const handleBulkRun = () => {
    const zones = (activeMapData.zones || []).filter((zone) => bulkSelection[zone.id]);
    if (zones.length === 0) {
      notify('En az bir alan secmelisiniz.', 'Eksik Secim');
      return;
    }
    setIsBulkModalOpen(false);
    runScanEngine(zones);
  };

  useEffect(() => {
    if (!activeTooltipId || !containerRef.current || !viewerRef.current) {
      setTooltipPos(null);
      return;
    }
    const node = activeMapData.nodes.find(n => n.id === activeTooltipId);
    if (!node) {
      setTooltipPos(null);
      return;
    }
    const containerRect = containerRef.current.getBoundingClientRect();
    const viewerRect = viewerRef.current.getBoundingClientRect();
    const x = viewerRect.left + (node.x / 100) * viewerRect.width - containerRect.left;
    const y = viewerRect.top + (node.y / 100) * viewerRect.height - containerRect.top;
    setTooltipPos({ x, y });
  }, [activeTooltipId, activeMapData.nodes, scale, position]);

  useEffect(() => {
    if (!isDrawingLine) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Control') {
        setIsDrawingLine(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isDrawingLine]);

  const runScanEngine = async (zones: Zone[]) => {
    if (isRoadMode) return;
    if (!state.mapImage || zones.length === 0) return;
    scanCancelRef.current = false;
    const targetZones = zones;
    if (targetZones.length === 0) return;
    setScanQueue(targetZones);
    
    let currentNodes = [...activeMapData.nodes];
    let currentResults = [...state.lastScanResults];

    for (let i = 0; i < targetZones.length; i++) {
      if (scanCancelRef.current) break;
      while (isScanPausedRef.current) {
        if (scanCancelRef.current) break;
        await new Promise((r) => setTimeout(r, 250));
      }
      
      const zone = targetZones[i];
      setActiveScanId(zone.id);
      let overlapSkippedCount = 0;

      try {
        const zoneImage = await getZoneImage(state.mapImage, zone);
        if (!zoneImage) {
          continue;
        }
        const detections = await runGeminiDetections(zoneImage, isRoadMode ? ROAD_AI_PROMPT : undefined);
        if (detections.length > 0) {
          const roadFillCandidates: Array<{ x: number; y: number }> = [];
          detections.forEach((det) => {
            const globalX = zone.x + (det.x * zone.width / 100);
            const globalY = zone.y + (det.y * zone.height / 100);
            const ocrText = det.text.trim();
            const ownerZoneId = getPointOwnerZoneId(globalX, globalY, activeMapData.zones || []);
            if (ownerZoneId && ownerZoneId !== zone.id) {
              overlapSkippedCount += 1;
              return;
            }

            if (isRoadMode) {
              const normalized = ocrText.toUpperCase();
              let nodeType = NodeType.CORRIDOR;
              let label = 'YOL';
              if (normalized.includes('EXIT')) {
                nodeType = NodeType.GATE;
                label = 'EXIT';
              } else if (normalized.includes('ENTRANCE') || normalized.includes('GIRIS')) {
                nodeType = NodeType.GATE;
                label = 'ENTRANCE';
              } else if (normalized.includes('TURN') || normalized.includes('DONEMEC')) {
                nodeType = NodeType.CORRIDOR;
                label = 'TURN';
              }
              const nearby = findNearbyNode(currentNodes, globalX, globalY);
              if (!nearby) {
                const id = `n-ai-${Date.now()}-${Math.random()}`;
                currentResults.push({
                  id,
                  zoneId: zone.id,
                  foundText: ocrText,
                  type: nodeType,
                  globalX,
                  globalY,
                  zoneName: zone.name,
                  isRoad: true
                });
                currentNodes.push({ id, type: nodeType, label, hall: zone.name, x: globalX, y: globalY, isLocked: true });
              }
              if (label === 'YOL') {
                roadFillCandidates.push({ x: globalX, y: globalY });
              }
              return;
            }

            const detected = resolveDetectedType(ocrText);
            const match = findBestFirmMatch(ocrText, zone.linkedHall);

            const nearby = findNearbyNode(currentNodes, globalX, globalY);
            if (!nearby) {
              const id = `n-ai-${Date.now()}-${Math.random()}`;
              const labelForNode = detected.type === NodeType.BOOTH
                ? (resolveBoothLabel(detected.label, match?.boothNumber) || detected.label)
                : (match ? match.name : detected.label);
              currentResults.push({ id, zoneId: zone.id, foundText: ocrText, type: detected.type, globalX, globalY, matchedFirmName: match?.name, matchedBooth: match?.boothNumber, zoneName: zone.name, isRoad: false });
              currentNodes.push({ id, type: detected.type, label: labelForNode, linkedFirmId: match?.id, hall: match?.hall || zone.linkedHall || zone.name, x: globalX, y: globalY, isLocked: true });
            }
          });

          if (isRoadMode && roadFillCandidates.length > 1) {
            const maxLinkDistance = 8;
            const minSpacing = 2.2;
            roadFillCandidates.forEach((point, index) => {
              let nearest: { x: number; y: number } | null = null;
              let nearestDist = Number.POSITIVE_INFINITY;
              roadFillCandidates.forEach((other, otherIndex) => {
                if (index === otherIndex) return;
                const dx = other.x - point.x;
                const dy = other.y - point.y;
                const dist = Math.hypot(dx, dy);
                if (dist < nearestDist) {
                  nearestDist = dist;
                  nearest = other;
                }
              });
              if (!nearest || nearestDist > maxLinkDistance || nearestDist <= minSpacing) return;
              const steps = Math.floor(nearestDist / minSpacing);
              for (let step = 1; step < steps; step += 1) {
                const t = step / steps;
                const x = point.x + (nearest.x - point.x) * t;
                const y = point.y + (nearest.y - point.y) * t;
                if (findNearbyNode(currentNodes, x, y)) continue;
                const id = `n-ai-fill-${Date.now()}-${Math.random()}`;
                currentNodes.push({ id, type: NodeType.CORRIDOR, label: 'YOL', hall: zone.name, x, y, isLocked: true });
              }
            });
          }
        }
        updateActiveMapData({ ...activeMapData, nodes: [...currentNodes] });
        onUpdateState({ lastScanResults: [...currentResults] });
        if (overlapSkippedCount > 0) {
          notify(
            `${zone.name} alaninda onceki alanlara ait ${overlapSkippedCount} nokta tespit edildi. Bu noktalar eski alanda birakildi.`,
            'Alan Cakismasi Bilgisi'
          );
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'YZ analiz islemi basarisiz oldu.';
        notify(message, 'YZ Analiz Hatasi');
        console.error("Scan Error:", err);
        scanCancelRef.current = true;
        setScanQueue([]);
      } 
      finally { setScanQueue(prev => prev.filter(z => z.id !== zone.id)); }
    }
    setActiveScanId(null);
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (!viewerRef.current) return;
    const rect = viewerRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;

    if (e.ctrlKey || tool === 'pan' || e.button === 1) {
      setIsPanning(true);
      setPanStart({ x: e.clientX - position.x, y: e.clientY - position.y });
      return;
    }

    if (tool === 'zone') {
      setIsDrawingZone(true);
      setDrawStart({ x, y });
      setDrawEnd({ x, y });
    } else if (tool === 'line' && isRoadMode) {
      setIsDrawingLine(true);
      setLineStart({ x, y });
      setLineEnd({ x, y });
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isPanning) {
      setIsFitView(false);
      const nextPos = { x: e.clientX - panStart.x, y: e.clientY - panStart.y };
      setPosition(clampPosition(nextPos, scale));
    } else if (isDrawingZone && viewerRef.current) {
      const rect = viewerRef.current.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * 100;
      const y = ((e.clientY - rect.top) / rect.height) * 100;
      setDrawEnd({ x, y });
    } else if (isDrawingLine && viewerRef.current) {
      const rect = viewerRef.current.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * 100;
      const y = ((e.clientY - rect.top) / rect.height) * 100;
      setLineEnd({ x, y });
      if (containerRef.current) {
        const containerRect = containerRef.current.getBoundingClientRect();
        const margin = 40;
        const speed = 18;
        let dx = 0;
        let dy = 0;
        if (e.clientX - containerRect.left < margin) dx = speed;
        else if (containerRect.right - e.clientX < margin) dx = -speed;
        if (e.clientY - containerRect.top < margin) dy = speed;
        else if (containerRect.bottom - e.clientY < margin) dy = -speed;
        if (dx !== 0 || dy !== 0) {
          setIsFitView(false);
          setPosition((prev) => clampPosition({ x: prev.x + dx, y: prev.y + dy }, scale));
        }
      }
    }
  };

  const handleMouseUp = () => {
    setIsPanning(false);
    if (isDrawingZone) {
      const newZone = createZoneFromDraw(drawStart, drawEnd, activeMapData.zones?.length || 0);
      if (newZone) {
        const existingZones = activeMapData.zones || [];
        const overlappedOwnedNodes = activeMapData.nodes.filter((node) => {
          if (!isPointInZone(node.x, node.y, newZone)) return false;
          const ownerZoneId = getPointOwnerZoneId(node.x, node.y, existingZones);
          return Boolean(ownerZoneId);
        }).length;
        updateActiveMapData({ ...activeMapData, zones: [...(activeMapData.zones || []), newZone] });
        setSelectedZoneId(newZone.id);
        setNewZoneId(newZone.id);
        setTool('pan');
        if (overlappedOwnedNodes > 0) {
          notify(
            `Secilen alan icinde daha once isaretlenmis ${overlappedOwnedNodes} nokta var. Bu noktalar mevcut alaninda birakildi.`,
            'Alan Cakismasi Bilgisi'
          );
        }
      }
      setIsDrawingZone(false);
    }
    if (isDrawingLine && isRoadMode) {
      const dx = lineEnd.x - lineStart.x;
      const dy = lineEnd.y - lineStart.y;
      const length = Math.hypot(dx, dy);
      if (length > 0.2) {
        const stroke = createRoadStroke([lineStart, lineEnd], lineColor, lineThickness);
        updateActiveMapData({
          ...activeMapData,
          roadStrokes: [...(activeMapData.roadStrokes || []), stroke]
        });
      }
      setIsDrawingLine(false);
    }
  };

  const handleCanvasClick = (e: React.MouseEvent) => {
    if (tool === 'pan' || isPanning || isDrawingZone || isDrawingLine || e.ctrlKey || !viewerRef.current) return;
    const rect = viewerRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    if (tool === 'node') {
      if (isRoadMode) {
        const node = createRoadNodeAt(x, y, activeRoadTag);
        updateActiveMapData({ ...activeMapData, nodes: [...activeMapData.nodes, node] });
        setSelectedNodeId(node.id);
        return;
      }
      const node = createCorridorNode(x, y);
      updateActiveMapData({ ...activeMapData, nodes: [...activeMapData.nodes, node] });
      setSelectedNodeId(node.id);
    } else if (!isRoadMode && tool === 'place-firm' && selectedFirmId) {
      const firm = state.firms.find(f => f.id === selectedFirmId);
      if (firm) {
        const node = createFirmNode(x, y, firm);
        updateActiveMapData({ ...activeMapData, nodes: [...activeMapData.nodes, node] });
        setSelectedFirmId(null);
        setTool('pan');
      }
    }
  };

  return (
    <div className="flex h-full bg-slate-100 overflow-hidden relative">
      <div className={`flex flex-col bg-white shadow-2xl border-r border-slate-200 transition-all duration-300 z-50 overflow-hidden ${isSidebarOpen ? 'w-[420px]' : 'w-0'}`}>
        <div className="flex flex-col h-full w-[420px]">
          <div className="p-6 bg-slate-900 text-white flex justify-between items-center">
            <h3 className="text-sm font-black tracking-[0.2em] uppercase italic">Harita Düzenleyici</h3>
            <button onClick={() => setIsSidebarOpen(false)} className="p-2 hover:bg-slate-800 rounded-xl transition-all"><ChevronLeft size={20} /></button>
          </div>

          <div className="flex bg-slate-100 p-2 mx-4 mt-4 rounded-2xl shrink-0 shadow-inner">
            {!isRoadMode && (
              <TabButton active={sidebarTab === 'firms'} onClick={() => setSidebarTab('firms')} label="Firmalar" />
            )}
            <TabButton active={sidebarTab === 'zones'} onClick={() => setSidebarTab('zones')} label="Alanlar" />
            {!isRoadMode && (
              <TabButton active={sidebarTab === 'results'} onClick={() => setSidebarTab('results')} label="Analiz" color="text-green-600" />
            )}
          </div>
          
          <div className="flex-1 overflow-y-auto p-4 custom-scrollbar">
            {sidebarTab === 'firms' && !isRoadMode && (
              <div className="space-y-3">
                <input
                  type="text"
                  placeholder="Hızlı ara..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full px-6 py-4 bg-slate-50 border-2 border-slate-100 rounded-2xl text-xs font-bold outline-none"
                />
                {unmatchedFirms.length > 0 && (
                  <div className="border border-amber-100 rounded-2xl bg-amber-50">
                    <button
                      onClick={() => setIsUnmatchedOpen((prev) => !prev)}
                      className="w-full px-4 py-3 flex items-center justify-between"
                    >
                      <div className="text-left">
                        <p className="text-[11px] font-black uppercase text-amber-700">Eşleşmeyen Firmalar</p>
                        <p className="text-[10px] font-bold text-amber-500 mt-1">{unmatchedFirms.length} Firma</p>
                      </div>
                      <div className="flex items-center gap-2 text-amber-500">
                        <AlertTriangle size={16} />
                        <ChevronDown size={16} className={`transition-transform ${isUnmatchedOpen ? 'rotate-180' : ''}`} />
                      </div>
                    </button>
                    {isUnmatchedOpen && (
                      <div className="px-3 pb-3 space-y-2">
                        {unmatchedFirms.map((firm) => (
                          <SidebarItem
                            key={firm.id}
                            active={selectedFirmId === firm.id}
                            onClick={() => { setSelectedFirmId(firm.id); setTool('place-firm'); }}
                          >
                            <div className="flex justify-between items-center text-left">
                              <div className="min-w-0 pr-2">
                                <p className="text-xs font-black text-slate-800 truncate">{firm.name}</p>
                                <p className="text-[10px] font-bold text-slate-400 mt-0.5">{firm.boothNumber || '-'}</p>
                              </div>
                              <Plus size={16} className="text-amber-500" />
                            </div>
                          </SidebarItem>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                <div className="space-y-2">
                  {firmsByHall.map(([hall, firms]) => {
                    const isOpen = openHall === hall;
                    const stat = hallStats.get(hall) || { total: firms.length, matched: 0, unmatched: firms.length, unnamed: 0 };
                    return (
                      <div key={hall} className="border border-slate-100 rounded-2xl bg-white">
                        <button
                          onClick={() => setOpenHall(isOpen ? '' : hall)}
                          className="w-full px-4 py-3 flex items-center justify-between text-left"
                        >
                          <div>
                            <p className="text-[11px] font-black uppercase text-slate-700">{hall}</p>
                            <p className="text-[10px] font-bold text-slate-400 mt-1">{stat.total} Firma</p>
                            <p className="text-[10px] font-bold text-emerald-600 mt-1">{stat.matched} Eslesen Firma</p>
                            <p className="text-[10px] font-bold text-rose-600 mt-1">{stat.unmatched} Eslesmeyen Firma</p>
                            {stat.unnamed > 0 && (
                              <p className="text-[10px] font-bold text-amber-600 mt-1">{stat.unnamed} Isimsiz Stant</p>
                            )}
                          </div>
                          <ChevronDown size={16} className={`text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                        </button>
                        {isOpen && (
                          <div className="px-3 pb-3 space-y-2">
                            {firms.map((firm) => (
                              <SidebarItem
                                key={firm.id}
                                active={selectedNodeId === activeMapData.nodes.find(n => n.linkedFirmId === firm.id)?.id}
                                onClick={() => { setSelectedFirmId(firm.id); setTool('place-firm'); }}
                              >
                                <div className="flex justify-between items-center text-left">
                                  <div className="min-w-0 pr-2">
                                    <p className="text-xs font-black text-slate-800 truncate">{firm.name}</p>
                                    <p className="text-[10px] font-bold text-slate-400 mt-0.5">{firm.boothNumber}</p>
                                  </div>
                                  {(() => {
                                    const booth = getBoothGroupKey(firm.boothNumber);
                                    const isMapped = mappedFirmIds.has(firm.id) || (booth && mappedBooths.has(booth));
                                    const isClustered = Boolean(booth && boothGroups.get(booth)?.length && !mappedFirmIds.has(firm.id));
                                    if (isMapped) {
                                      return (
                                        <span className={isClustered ? 'rounded-full ring-2 ring-red-500 p-0.5' : ''}>
                                          <CheckCircle2 size={16} className="text-green-500" />
                                        </span>
                                      );
                                    }
                                    return <Plus size={16} className="text-blue-500 opacity-40" />;
                                  })()}
                                </div>
                              </SidebarItem>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            {sidebarTab === 'zones' && (
              <div className="space-y-4">
                {isRoadMode ? (
                  <div className="space-y-3">
                    <div className="p-4 rounded-2xl border border-slate-200 bg-white">
                      <p className="text-[11px] font-black uppercase text-slate-700">Yol Cizgileri</p>
                      <p className="text-[10px] font-bold text-slate-400 mt-1">Cizgiyi secerek haritada vurgulayabilirsin.</p>
                    </div>
                    {roadStrokes.length === 0 && (
                      <div className="p-4 rounded-2xl border border-slate-100 bg-slate-50 text-[10px] font-bold text-slate-500">
                        Henuz cizgi yok. Cizgi araci ile cizim yap.
                      </div>
                    )}
                    {roadStrokes.length > 0 && (
                      <>
                        <div className="text-[10px] font-black uppercase text-slate-400">Son 3 Cizgi</div>
                        <div className="space-y-2">
                          {visibleRoadStrokes.map((stroke, index) => {
                            const orderIndex = roadStrokes.length - visibleRoadStrokes.length + index;
                            return (
                              <button
                                key={stroke.id}
                                type="button"
                                onClick={() => setSelectedRoadStrokeId(stroke.id)}
                                className={`w-full flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left ${selectedRoadStrokeId === stroke.id ? 'border-blue-500 bg-blue-50' : 'border-slate-200 bg-white'}`}
                                title="Haritada vurgula"
                              >
                                <div className="flex items-center gap-2">
                                  <span className="inline-block w-4 h-4 rounded-full border border-slate-200" style={{ backgroundColor: stroke.color }} />
                                  <div className="flex flex-col">
                                    <span className="text-[10px] font-black uppercase text-slate-700">Cizgi {formatRoadIndex(orderIndex)}</span>
                                    <span className="text-[9px] font-bold uppercase text-slate-400">
                                      {stroke.thickness === 'thin' ? 'Ince' : stroke.thickness === 'medium' ? 'Orta' : 'Kalin'}
                                    </span>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    updateActiveMapData({
                                      ...activeMapData,
                                      roadStrokes: (activeMapData.roadStrokes || []).filter((item) => item.id !== stroke.id)
                                    });
                                    if (selectedRoadStrokeId === stroke.id) setSelectedRoadStrokeId(null);
                                  }}
                                  className="p-1 rounded-lg text-slate-600 hover:text-slate-900"
                                  title="Cizgiyi sil"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </button>
                            );
                          })}
                        </div>
                        {olderRoadStrokes.length > 0 && (
                          <div className="border border-slate-100 rounded-2xl bg-white">
                            <button
                              type="button"
                              onClick={() => setIsOlderStrokesOpen((prev) => !prev)}
                              className="w-full px-4 py-3 flex items-center justify-between text-left"
                            >
                              <div>
                                <p className="text-[10px] font-black uppercase text-slate-600">Onceki Cizgiler</p>
                                <p className="text-[9px] font-bold text-slate-400 mt-1">{olderRoadStrokes.length} Cizgi</p>
                              </div>
                              <ChevronDown size={16} className={`text-slate-400 transition-transform ${isOlderStrokesOpen ? 'rotate-180' : ''}`} />
                            </button>
                            {isOlderStrokesOpen && (
                              <div className="px-3 pb-3 space-y-2">
                                {olderRoadStrokes.map((stroke, index) => (
                                  <button
                                    key={stroke.id}
                                    type="button"
                                    onClick={() => setSelectedRoadStrokeId(stroke.id)}
                                    className={`w-full flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left ${selectedRoadStrokeId === stroke.id ? 'border-blue-500 bg-blue-50' : 'border-slate-200 bg-white'}`}
                                    title="Haritada vurgula"
                                  >
                                    <div className="flex items-center gap-2">
                                      <span className="inline-block w-4 h-4 rounded-full border border-slate-200" style={{ backgroundColor: stroke.color }} />
                                      <div className="flex flex-col">
                                        <span className="text-[10px] font-black uppercase text-slate-700">Cizgi {formatRoadIndex(index)}</span>
                                        <span className="text-[9px] font-bold uppercase text-slate-400">
                                          {stroke.thickness === 'thin' ? 'Ince' : stroke.thickness === 'medium' ? 'Orta' : 'Kalin'}
                                        </span>
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={(event) => {
                                        event.stopPropagation();
                                        updateActiveMapData({
                                          ...activeMapData,
                                          roadStrokes: (activeMapData.roadStrokes || []).filter((item) => item.id !== stroke.id)
                                        });
                                        if (selectedRoadStrokeId === stroke.id) setSelectedRoadStrokeId(null);
                                      }}
                                      className="p-1 rounded-lg text-slate-600 hover:text-slate-900"
                                      title="Cizgiyi sil"
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                ) : (
                  <>
                    <button onClick={() => setTool('zone')} className="w-full py-5 bg-blue-600 text-white rounded-[1.5rem] font-black text-xs uppercase tracking-widest flex items-center justify-center gap-3 shadow-xl active:scale-95">
                       <Square size={20}/> Yeni Alan Çiz
                    </button>
                    {(() => {
                      const zones = activeMapData.zones || [];
                      const filtered = draggingZoneId ? zones.filter(z => z.id !== draggingZoneId) : zones;
                      const placeholderHeight = draggingHeight || 84;
                      return filtered.map((zone, index) => {
                        const hasScan = scanResults.some(r => r.zoneId === zone.id);
                        const hasNodes = getNodesForZone(zone).length > 0;
                        const hasData = hasScan || hasNodes;
                        const isLocked = hasData && zone.isLocked !== false;
                        const isDropTarget = draggingZoneId && dragOverIndex === index;
                        const isDragging = draggingZoneId === zone.id;
                        return (
                          <div key={zone.id}>
                            {isDropTarget && (
                              <div
                                className="transition-[height,margin] duration-200 ease-out"
                                style={{ height: placeholderHeight, margin: '8px 0' }}
                              />
                            )}
                            <div
                              ref={(el) => {
                                zoneItemRefs.current[zone.id] = el;
                              }}
                              className={isDragging ? 'opacity-50' : ''}
                            >
                              <SidebarItem
                                active={selectedZoneId === zone.id}
                                onClick={() => setSelectedZoneId(zone.id)}
                              >
                                <div className="flex items-center justify-between gap-3">
                                  <div className="flex items-center gap-3 group">
                                    <button
                                      type="button"
                                      title="Surukle birak"
                                      onPointerDown={(e) => {
                                        if (e.button !== 0) return;
                                        e.preventDefault();
                                        e.stopPropagation();
                                        (e.currentTarget as HTMLButtonElement).setPointerCapture(e.pointerId);
                                        const rect = (e.currentTarget as HTMLButtonElement).closest('div')?.getBoundingClientRect();
                                        if (!rect) return;
                                        setDragRect({ left: rect.left, width: rect.width });
                                        setDraggingHeight(rect.height);
                                        setDraggingOffsetY(e.clientY - rect.top);
                                        setDraggingY(e.clientY);
                                        setDraggingZoneId(zone.id);
                                        setDragOverIndex(index);
                                      }}
                                      className="p-2 rounded-xl bg-slate-100 text-slate-500 hover:bg-slate-200 cursor-grab opacity-0 group-hover:opacity-100 transition-opacity"
                                    >
                                      <Move size={14} />
                                    </button>
                                    <div className={`w-3 h-3 rounded-full ${activeScanId === zone.id ? 'bg-blue-500 animate-ping' : hasScan ? 'bg-green-500' : 'bg-amber-500'}`} />
                                    <div>
                                      <p className="text-xs font-black text-slate-800 uppercase italic leading-none">
                                        {zone.name}
                                      </p>
                                      <div className="flex items-center gap-2 mt-1">
                                        <p className="text-[10px] font-bold text-blue-600">{getZoneHallDisplay(zone)}</p>
                                        {hasData && (
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              updateActiveMapData({
                                                ...activeMapData,
                                                zones: activeMapData.zones?.map(z => z.id === zone.id ? { ...z, isLocked: isLocked ? false : true } : z)
                                              });
                                            }}
                                            title={isLocked ? 'Bu alanda daha once tanimlama yapildigi icin kilitlenmistir. Tiklayarak kilidi acabilirsiniz.' : 'Kilit acik. Tiklayarak kilitleyebilirsiniz.'}
                                            className="inline-flex items-center text-amber-600"
                                          >
                                            {isLocked ? <Lock size={12} /> : <Unlock size={12} />}
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                  <button
                                    onClick={(e) => { e.stopPropagation(); if (!isLocked) runScanEngine([zone]); }}
                                    disabled={isLocked}
                                    title={isLocked ? 'Bu alan kilitli. Kilidi acmadan YZ analizine gonderemezsiniz.' : 'Bu alani YZ analizine gonder'}
                                    className="p-2.5 bg-blue-50 text-blue-600 rounded-xl hover:bg-blue-600 hover:text-white transition-all disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-blue-50 disabled:hover:text-blue-600"
                                  >
                                    <Zap size={16} fill="currentColor" />
                                  </button>
                                </div>
                              </SidebarItem>
                            </div>
                          </div>
                        );
                      });
                    })()}
                    {draggingZoneId && dragOverIndex !== null && dragOverIndex === (activeMapData.zones || []).filter(z => z.id !== draggingZoneId).length && (
                      <div
                        className="transition-[height,margin] duration-200 ease-out"
                        style={{ height: draggingHeight || 84, margin: '8px 0' }}
                      />
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <div ref={containerRef} className="flex-1 relative overflow-hidden bg-slate-200">
        {!isSidebarOpen && <button onClick={() => setIsSidebarOpen(true)} className="absolute top-8 left-8 z-[100] p-4 bg-white shadow-2xl rounded-2xl"><ChevronRight size={24} /></button>}

        {!isRoadMode && isBulkModalOpen && (
          <div className="absolute inset-0 z-[210] bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-6">
            <div className="bg-white rounded-[2rem] w-full max-w-xl p-8 shadow-2xl">
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-lg font-black uppercase text-slate-800">Toplu Analiz Alanlari</h3>
                <button
                  onClick={() => setIsBulkModalOpen(false)}
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-600"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="flex gap-2 mb-4">
                <button
                  onClick={() => {
                    const next: Record<string, boolean> = {};
                    (activeMapData.zones || []).forEach((zone) => {
                      next[zone.id] = true;
                    });
                    setBulkSelection(next);
                  }}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-[10px] font-black uppercase"
                >
                  Tumunu Sec
                </button>
                <button
                  onClick={() => {
                    const next: Record<string, boolean> = {};
                    (activeMapData.zones || []).forEach((zone) => {
                      next[zone.id] = false;
                    });
                    setBulkSelection(next);
                  }}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-[10px] font-black uppercase"
                >
                  Tumunu Kaldir
                </button>
                <input
                  value={bulkSearch}
                  onChange={(e) => setBulkSearch(e.target.value)}
                  placeholder="Alan ara..."
                  className="flex-1 px-3 py-2 border rounded-xl text-[11px] font-bold"
                />
              </div>
              <div className="space-y-2 max-h-[320px] overflow-y-auto pr-2">
                {(activeMapData.zones || [])
                  .filter((zone) => {
                    const q = bulkSearch.trim().toLowerCase();
                    if (!q) return true;
                    return zone.name.toLowerCase().includes(q) || getZoneHallDisplay(zone).toLowerCase().includes(q);
                  })
                  .map((zone) => {
                    const wasSent = scanResults.some((r) => r.zoneId === zone.id);
                    return (
                      <label key={zone.id} className="flex items-center justify-between gap-3 p-3 border border-slate-100 rounded-xl hover:bg-slate-50">
                        <div>
                          <p className="text-xs font-black text-slate-800 uppercase italic">{zone.name}</p>
                          <p className="text-[10px] font-bold text-slate-400 mt-1">{getZoneHallDisplay(zone)}</p>
                          {wasSent && (
                            <p className="text-[10px] font-black text-amber-600 mt-1">Daha once gonderildi</p>
                          )}
                        </div>
                        <input
                          type="checkbox"
                          checked={Boolean(bulkSelection[zone.id])}
                          onChange={(e) => setBulkSelection((prev) => ({ ...prev, [zone.id]: e.target.checked }))}
                          className="w-4 h-4"
                        />
                      </label>
                    );
                  })}
              </div>
              <div className="flex gap-3 mt-6">
                <button
                  onClick={() => setIsBulkModalOpen(false)}
                  className="flex-1 py-3 rounded-xl bg-slate-100 text-slate-700 font-black text-xs uppercase"
                >
                  Vazgec
                </button>
                <button
                  onClick={handleBulkRun}
                  className="flex-1 py-3 rounded-xl bg-blue-600 text-white font-black text-xs uppercase"
                >
                  Analize Basla
                </button>
              </div>
            </div>
          </div>
        )}

        {deleteTarget && (
          <div className="absolute inset-0 z-[220] bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-6">
            <div className="bg-white rounded-[2rem] w-full max-w-md p-8 shadow-2xl">
              <h3 className="text-lg font-black uppercase text-slate-800 mb-3">Silme Onayi</h3>
              <p className="text-sm text-slate-600 font-bold mb-6">
                {deleteTarget.type === 'node'
                  ? 'Secili nokta silinecek. Onayliyor musunuz?'
                  : 'Secili alan silinecek. Onayliyor musunuz?'}
              </p>
              <div className="flex gap-3">
                <button
                  onClick={() => setDeleteTarget(null)}
                  className="flex-1 py-3 rounded-xl bg-slate-100 text-slate-700 font-black text-xs uppercase"
                >
                  Vazgec
                </button>
                <button
                  onClick={() => {
                    if (deleteTarget.type === 'node') {
                      updateActiveMapData({ ...activeMapData, nodes: activeMapData.nodes.filter(n => n.id !== deleteTarget.id) });
                    } else {
                      removeZoneAndData(deleteTarget.id);
                    }
                    setSelectedNodeId(null);
                    setSelectedZoneId(null);
                    setDeleteTarget(null);
                  }}
                  className="flex-1 py-3 rounded-xl bg-red-600 text-white font-black text-xs uppercase"
                >
                  Sil
                </button>
              </div>
            </div>
          </div>
        )}

        {isClearRoadModalOpen && (
          <div className="absolute inset-0 z-[220] bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-6">
            <div className="bg-white rounded-[2rem] w-full max-w-md p-8 shadow-2xl">
              <h3 className="text-lg font-black uppercase text-slate-800 mb-3">Yol Tasarimi Temizle</h3>
              <p className="text-sm text-slate-600 font-bold mb-6">
                Tum yol bolgeleri ve isaretler silinecek. Bu islem geri alinamaz.
              </p>
              <div className="flex gap-3">
                <button
                  onClick={() => setIsClearRoadModalOpen(false)}
                  className="flex-1 py-3 rounded-xl bg-slate-100 text-slate-700 font-black text-xs uppercase"
                >
                  Vazgec
                </button>
                <button
                  onClick={() => {
                    clearRoadDesign();
                    setIsClearRoadModalOpen(false);
                  }}
                  className="flex-1 py-3 rounded-xl bg-red-600 text-white font-black text-xs uppercase"
                >
                  Onayla
                </button>
              </div>
            </div>
          </div>
        )}

          {!isRoadMode && scanQueue.length > 0 && (
          <div className="absolute top-8 left-1/2 -translate-x-1/2 z-[200] bg-slate-900/90 backdrop-blur-xl border border-white/20 px-8 py-4 rounded-[2rem] shadow-2xl flex items-center gap-8 animate-in slide-in-from-top-10">
             <div className="flex items-center gap-4">
                <Loader2 size={24} className="text-blue-400 animate-spin" />
                <div className="text-left">
                   <p className="text-white text-xs font-black uppercase tracking-widest leading-none">Analiz Devam Ediyor</p>
                   <p className="text-blue-400 text-[10px] font-bold mt-1 uppercase italic tracking-tighter">Sıradaki: {scanQueue[0].name}</p>
                </div>
             </div>
          </div>
        )}

        {draggingZoneId && dragRect && (() => {
          const zone = (activeMapData.zones || []).find(z => z.id === draggingZoneId);
          if (!zone) return null;
          const hasScan = scanResults.some(r => r.zoneId === zone.id);
          const hasNodes = getNodesForZone(zone).length > 0;
          const hasData = hasScan || hasNodes;
          const isLocked = hasData && zone.isLocked !== false;
          return (
            <div
              className="fixed z-[300] pointer-events-none"
              style={{ left: dragRect.left, top: draggingY - draggingOffsetY, width: dragRect.width }}
            >
              <div className="bg-white shadow-2xl rounded-2xl border border-slate-100">
                <div className="p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className={`w-3 h-3 rounded-full ${hasScan ? 'bg-green-500' : 'bg-amber-500'}`} />
                    <div>
                      <p className="text-xs font-black text-slate-800 uppercase italic leading-none">{zone.name}</p>
                      <div className="flex items-center gap-2 mt-1">
                        <p className="text-[10px] font-bold text-blue-600">{getZoneHallDisplay(zone)}</p>
                        {hasData && (
                          <span className="inline-flex items-center text-amber-600">
                            {isLocked ? <Lock size={12} /> : <Unlock size={12} />}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="p-2.5 bg-blue-50 text-blue-600 rounded-xl">
                    <Zap size={16} fill="currentColor" />
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

        {!isToolPanelHidden && (
        <div className="absolute top-8 right-8 z-[100] flex items-center gap-4">
          <div className="bg-white/50 hover:bg-white/95 backdrop-blur-xl p-2.5 rounded-[1.5rem] shadow-2xl flex gap-1 opacity-50 hover:opacity-100 transition-all">
            <ToolIconButton active={tool === 'select'} onClick={() => setTool('select')} icon={<MousePointer2 size={18}/>} title="Seç" />
            <ToolIconButton active={tool === 'pan'} onClick={() => setTool('pan')} icon={<Move size={18}/>} title="Kaydır" />
            {!isRoadMode && (
              <ToolIconButton active={tool === 'node'} onClick={() => setTool('node')} icon={<Plus size={18}/>} title="Nokta" />
            )}
            {!isRoadMode && (
              <ToolIconButton active={tool === 'zone'} onClick={() => setTool('zone')} icon={<Square size={18}/>} title="Alan" />
            )}
            {isRoadMode && (
              <ToolIconButton active={tool === 'line'} onClick={() => setTool('line')} icon={<ArrowRight size={18} />} title="Cizgi" />
            )}
            {!isRoadMode && (
              <>
                <button
                  onClick={() => setShowMatchedNodes((prev) => !prev)}
                  title="Eslesenleri goster/gizle"
                  className={`p-5 rounded-2xl transition-all ${showMatchedNodes ? 'bg-emerald-500 text-white shadow-2xl scale-110' : 'text-emerald-600 hover:bg-emerald-50'}`}
                >
                  <CheckCircle2 size={18} />
                </button>
                <button
                  onClick={() => setShowUnmatchedNodes((prev) => !prev)}
                  title="Eslesmeyenleri goster/gizle"
                  className={`p-5 rounded-2xl transition-all ${showUnmatchedNodes ? 'bg-red-500 text-white shadow-2xl scale-110' : 'text-red-600 hover:bg-red-50'}`}
                >
                  <AlertCircle size={18} />
                </button>
                <button
                  onClick={() => setShowManualNodes((prev) => !prev)}
                  title="Elle eklenen firmalari goster/gizle"
                  className={`p-5 rounded-2xl transition-all ${showManualNodes ? 'bg-blue-600 text-white shadow-2xl scale-110' : 'text-blue-600 hover:bg-blue-50'}`}
                >
                  <CircleDot size={18} />
                </button>
                <button
                  onClick={() => setShowPoiNodes((prev) => !prev)}
                  title="Sabit noktalar (WC/CAFE/CIKIS)"
                  className={`p-5 rounded-2xl transition-all ${showPoiNodes ? 'bg-purple-500 text-white shadow-2xl scale-110' : 'text-purple-600 hover:bg-purple-50'}`}
                >
                  <Coffee size={18} />
                </button>
              </>
            )}
          </div>
          {isRoadMode && tool === 'node' && (
            <div className="bg-white/70 backdrop-blur-xl px-4 py-3 rounded-[1.2rem] shadow-2xl border border-slate-100">
              <div className="text-[9px] font-black uppercase tracking-widest text-slate-400 mb-2">Isaret Etiketi</div>
              <div className="relative">
                <select
                  value={activeRoadTag}
                  onChange={(e) => {
                    const next = e.target.value as RoadExampleTag;
                    setRoadTag(next);
                  }}
                  className="w-[160px] bg-white border-2 border-slate-100 rounded-xl px-4 py-2 text-[10px] font-black uppercase outline-none appearance-none cursor-pointer focus:border-blue-400 transition-all"
                >
                  {ROAD_EXAMPLE_TAGS.map((tag) => (
                    <option key={tag} value={tag}>{tag}</option>
                  ))}
                </select>
                <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              </div>
            </div>
          )}
          {isRoadMode && tool === 'line' && (
            <div className="bg-white/70 backdrop-blur-xl px-4 py-3 rounded-[1.2rem] shadow-2xl border border-slate-100">
              <div className="text-[9px] font-black uppercase tracking-widest text-slate-400 mb-2">Cizgi Ayari</div>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={lineColor}
                  onChange={(e) => setLineColor(e.target.value)}
                  className="h-9 w-10 border border-slate-200 rounded-xl bg-white"
                />
                <input
                  type="text"
                  value={lineColor}
                  onChange={(e) => setLineColor(e.target.value)}
                  className="w-[110px] bg-white border-2 border-slate-100 rounded-xl px-3 py-2 text-[10px] font-black uppercase outline-none"
                />
                <button
                  type="button"
                  onClick={() => setIsLinePaletteOpen((prev) => !prev)}
                  className="px-3 py-2 rounded-xl text-[10px] font-black uppercase border bg-white text-slate-600 border-slate-200"
                >
                  {isLinePaletteOpen ? 'Kapat' : 'Palet'}
                </button>
              </div>
              {isLinePaletteOpen && (
                <div className="flex flex-wrap gap-2 mt-2">
                  {ROAD_LINE_COLOR_PRESETS.map((preset) => (
                    <button
                      key={preset.value}
                      type="button"
                      onClick={() => setLineColor(preset.value)}
                      className={`px-2 py-1 rounded-lg text-[9px] font-black uppercase border ${lineColor === preset.value ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'}`}
                      title={preset.label}
                    >
                      <span className="inline-block w-3 h-3 rounded-full mr-1 align-[-2px] border border-slate-200" style={{ backgroundColor: preset.value }} />
                      {preset.label}
                    </button>
                  ))}
                </div>
              )}
              <div className="mt-3">
                <div className="text-[9px] font-black uppercase tracking-widest text-slate-400 mb-2">Cizgi Kalinligi</div>
                <div className="flex items-center gap-2">
                  {(['thin', 'medium', 'thick'] as const).map((thickness) => (
                    <button
                      key={thickness}
                      type="button"
                      onClick={() => setLineThickness(thickness)}
                      className={`px-3 py-2 rounded-xl text-[10px] font-black uppercase border ${lineThickness === thickness ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'}`}
                    >
                      {thickness === 'thin' ? 'Ince' : thickness === 'medium' ? 'Orta' : 'Kalin'}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
          {!isRoadMode && (
            <button onClick={openBulkModal} disabled={scanQueue.length > 0} title="Isaretli alanlari toplu analiz icin YZ aracina gonderir" className="px-8 py-5 bg-blue-600 text-white rounded-[1.2rem] font-black text-xs uppercase tracking-widest shadow-2xl hover:bg-blue-700 transition-all flex items-center gap-2 active:scale-95 disabled:opacity-50">
              <Zap size={20} fill="currentColor" /> Toplu YZ Analiz
            </button>
          )}
          {isRoadMode && (
            <button
              onClick={() => setIsClearRoadModalOpen(true)}
              className="px-6 py-5 bg-red-600 text-white rounded-[1.2rem] font-black text-xs uppercase tracking-widest shadow-2xl hover:bg-red-700 transition-all flex items-center gap-2 active:scale-95"
            >
              <Trash2 size={18} /> Temizle
            </button>
          )}
        </div>
        )}

        <div className="w-full h-full relative overflow-hidden flex items-center justify-center select-none" onWheel={(e) => { if (isPanning) return; e.preventDefault(); setIsFitView(false); const nextScale = Math.min(20, Math.max(0.05, scale * (e.deltaY > 0 ? 0.92 : 1.08))); setScale(nextScale); setPosition((prev) => clampPosition(prev, nextScale)); }}>
          {state.mapImage && (
            <div ref={viewerRef} onMouseDown={handleMouseDown} onMouseMove={handleMouseMove} onMouseUp={handleMouseUp} onClick={handleCanvasClick} className={`relative transition-transform duration-75 ease-out origin-center bg-white shadow-2xl ${isPanning || tool === 'pan' ? 'cursor-grabbing' : 'cursor-crosshair'}`} style={{ transform: `translate(${position.x}px, ${position.y}px) scale(${scale})`, width: 'fit-content', height: 'fit-content', lineHeight: 0 }}>
              <img src={state.mapImage} className="pointer-events-none block" style={{ maxWidth: 'none', width: 'auto', height: 'auto' }} />
              {activeMapData.zones?.map(zone => {
                const isScanning = activeScanId === zone.id;
                const isSelected = selectedZoneId === zone.id;
                const isZoneSelectable = tool === 'select' || tool === 'zone';
                return (
                  <div
                    key={zone.id}
                    onClick={(e) => {
                      if (!isZoneSelectable || isScanning) return;
                      e.stopPropagation();
                      setSelectedZoneId(zone.id);
                      setSelectedNodeId(null);
                      setNewZoneId(null);
                    }}
                    className={`absolute transition-all border-[3px] flex items-center justify-center z-10 ${isScanning ? 'border-blue-500 bg-blue-500/30 animate-pulse' : isSelected ? 'border-blue-600 bg-blue-600/20 scale-[1.02] shadow-2xl' : 'border-amber-500/40 bg-amber-500/5'}`}
                    style={{ left: `${zone.x}%`, top: `${zone.y}%`, width: `${zone.width}%`, height: `${zone.height}%` }}
                  >
                    <span className="bg-slate-900 text-white text-[9px] font-black px-3 py-1.5 rounded-lg opacity-80 uppercase tracking-tighter" style={{ transform: `scale(${Math.max(0.4, 1/scale)})` }}>{zone.name}</span>
                  </div>
                );
              })}
              {isDrawingZone && (
                <div className="absolute border-[4px] border-blue-500 bg-blue-500/40 z-[100] pointer-events-none" style={{ left: `${Math.min(drawStart.x, drawEnd.x)}%`, top: `${Math.min(drawStart.y, drawEnd.y)}%`, width: `${Math.abs(drawEnd.x - drawStart.x)}%`, height: `${Math.abs(drawEnd.y - drawStart.y)}%` }} />
              )}
              {isDrawingLine && (
                <svg className="absolute inset-0 w-full h-full pointer-events-none z-[90]" viewBox="0 0 100 100" preserveAspectRatio="none">
                  <line
                    x1={lineStart.x}
                    y1={lineStart.y}
                    x2={lineEnd.x}
                    y2={lineEnd.y}
                    stroke={lineColor}
                    strokeWidth={lineThickness === 'thin' ? 0.1 : lineThickness === 'medium' ? 0.15 : 0.2}
                    strokeDasharray="2 2"
                  />
                </svg>
              )}
              {isRoadMode && (activeMapData.roadStrokes || []).length > 0 && (
                <svg
                  className="absolute inset-0 w-full h-full z-[85]"
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  style={{ pointerEvents: tool === 'line' ? 'none' : 'auto' }}
                >
                  {(activeMapData.roadStrokes || []).map((stroke) => {
                    const isSelected = selectedRoadStrokeId === stroke.id;
                    const width = stroke.thickness === 'thin' ? 0.1 : stroke.thickness === 'medium' ? 0.15 : 0.2;
                    return (
                      <g key={stroke.id}>
                        <polyline
                          points={stroke.points.map((point) => `${point.x},${point.y}`).join(' ')}
                          fill="none"
                          stroke={stroke.color}
                          strokeWidth={width}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          opacity={0.9}
                        />
                        {isSelected && (
                          <polyline
                            points={stroke.points.map((point) => `${point.x},${point.y}`).join(' ')}
                            fill="none"
                            stroke={stroke.color}
                            strokeWidth={width + 0.1}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            opacity={0.7}
                            className="animate-pulse"
                          />
                        )}
                        <polyline
                          points={stroke.points.map((point) => `${point.x},${point.y}`).join(' ')}
                          fill="none"
                          stroke="transparent"
                          strokeWidth={0.8}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          style={{ cursor: 'pointer', pointerEvents: tool === 'line' ? 'none' : 'stroke' }}
                          onClick={(event) => {
                            event.stopPropagation();
                            setSelectedRoadStrokeId(stroke.id);
                          }}
                        />
                      </g>
                    );
                  })}
                </svg>
              )}
              {activeMapData.nodes.map(node => {
                const firm = node.linkedFirmId ? state.firms.find(f => f.id === node.linkedFirmId) : undefined;
                const boothDisplay = resolveBoothLabel(node.label, firm?.boothNumber);
                const boothKey = getBoothGroupKey(boothDisplay);
                const boothFirms = getFirmsForBoothLabel(boothDisplay || firm?.boothNumber);
                const isClustered = boothFirms.length > 1;
                const isPoiNode = node.type === NodeType.POI;
                const isFirmNode = node.type === NodeType.BOOTH || Boolean(node.linkedFirmId);
                const isManualMapped = node.type === NodeType.BOOTH && !node.id.includes('n-ai-');
                const isMatched = Boolean(node.linkedFirmId) || Boolean(boothKey && mappedBooths.has(boothKey));
                const shouldRender = isRoadMode
                  ? true
                  : (isPoiNode && showPoiNodes) || (!isPoiNode && (!isFirmNode || (isMatched && showMatchedNodes) || (!isMatched && showUnmatchedNodes)));
                if (!shouldRender || (!isRoadMode && isManualMapped && !showManualNodes)) return null;
                const isGateNode = node.type === NodeType.GATE;
                const roadClassName = isGateNode
                  ? 'bg-emerald-500 shadow-[0_0_12px_rgba(16,185,129,0.6)]'
                  : 'bg-blue-600 shadow-[0_0_10px_rgba(37,99,235,0.6)]';
                return (
                  <div
                    key={node.id}
                    onMouseEnter={() => {
                      clearTooltipHideTimer();
                      setHoveredNodeId(node.id);
                      setHoveredTooltipNodeId(node.id);
                    }}
                    onMouseLeave={() => {
                      setHoveredNodeId(null);
                      clearTooltipHideTimer();
                      if (selectedNodeId === node.id) return;
                      tooltipHideTimerRef.current = window.setTimeout(() => {
                        setHoveredTooltipNodeId((prev) => (prev === node.id ? null : prev));
                      }, 180);
                    }}
                    onClick={(e) => { if (tool !== 'pan') { e.stopPropagation(); setSelectedNodeId(node.id); setSelectedZoneId(null); } }}
                    className={`absolute rounded-full transition-all z-20 ${isRoadMode ? roadClassName : (isPoiNode ? 'bg-purple-500 shadow-[0_0_12px_rgba(168,85,247,0.7)]' : node.id.includes('n-ai-') ? (isMatched ? 'bg-green-500 shadow-[0_0_10px_rgba(34,197,94,0.6)]' : 'bg-red-500 shadow-[0_0_15px_rgba(239,68,68,0.7)]') : 'bg-blue-600')} ${isClustered ? 'outline outline-2 outline-red-500' : ''} ${selectedNodeId === node.id || hoveredNodeId === node.id ? 'ring-4 ring-white scale-[2.2] z-50 shadow-2xl' : 'ring-2 ring-white/50'}`}
                    style={{ left: `${node.x}%`, top: `${node.y}%`, width: `${12 / scale}px`, height: `${12 / scale}px`, marginLeft: `-${6 / scale}px`, marginTop: `-${6 / scale}px` }}
                  />
                );
              })}
            </div>
          )}
        </div>

        {activeTooltipId && tooltipPos && (() => {
          const node = activeMapData.nodes.find(n => n.id === activeTooltipId);
          if (!node) return null;
          const firm = node.linkedFirmId ? state.firms.find(f => f.id === node.linkedFirmId) : undefined;
          const boothDisplay = resolveBoothLabel(node.label, firm?.boothNumber);
          const boothFirms = getFirmsForBoothLabel(boothDisplay || firm?.boothNumber);
          const isClustered = boothFirms.length > 1;
          const titleText = !isRoadMode && isClustered
            ? (boothDisplay || node.label)
            : (firm?.name || node.label);
          const isSelected = selectedNodeId === node.id;
          return (
            <div
              className="absolute z-[500] pointer-events-auto"
              style={{ left: tooltipPos.x, top: tooltipPos.y, transform: 'translate(-50%, calc(-100% - 12px))' }}
              onMouseEnter={() => {
                clearTooltipHideTimer();
                setHoveredTooltipNodeId(node.id);
              }}
              onMouseLeave={() => {
                if (selectedNodeId === node.id) return;
                setHoveredTooltipNodeId((prev) => (prev === node.id ? null : prev));
              }}
            >
              <div className="p-4 bg-slate-900/95 backdrop-blur-xl border border-white/20 text-white rounded-2xl shadow-2xl max-w-[320px] text-left">
                <p className="text-sm font-black italic uppercase leading-snug mb-1 break-words">{titleText}</p>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{node.hall || 'Genel Alan'}</p>
                {!isRoadMode && boothDisplay && (
                  <p className="text-[10px] font-black text-blue-400 uppercase tracking-widest mt-1">Stant: {boothDisplay}</p>
                )}
                {!isRoadMode && isClustered && (
                  <div className="mt-3 border-t border-white/10 pt-3">
                    <p className="text-[10px] font-black uppercase text-slate-300 tracking-widest">Paylasilan Stant</p>
                    <div className="mt-2 max-h-24 overflow-y-auto pr-2 space-y-1">
                      {boothFirms.map((f) => (
                        <div key={f.id} className="text-[11px] font-bold text-white/90">
                          {f.name}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        <div className="absolute bottom-10 right-10 flex flex-col gap-4 z-[100] opacity-50 hover:opacity-100 transition-all">
          <ZoomButton onClick={() => { setIsFitView(false); const nextScale = Math.min(20, scale * 1.3); setScale(nextScale); setPosition((prev) => clampPosition(prev, nextScale)); }} icon={<ZoomIn size={22} />} />
          <ZoomButton onClick={() => { setIsFitView(false); const nextScale = Math.max(0.05, scale / 1.3); setScale(nextScale); setPosition((prev) => clampPosition(prev, nextScale)); }} icon={<ZoomOut size={22} />} />
          <ZoomButton
            onClick={() => {
              if (!state.mapImage) return;
              if (isFitView) {
                setScale(1);
                setPosition({ x: 0, y: 0 });
                setIsFitView(false);
              } else {
                fitToScreen(state.mapImage);
              }
            }}
            icon={<Maximize size={22} />}
          />
        </div>

        {/* DETAY PANELİ */}
        {(selectedNodeId || selectedZoneId) && (
          <div className="absolute bottom-12 left-1/2 -translate-x-1/2 w-[650px] bg-white rounded-[3.5rem] shadow-[0_50px_100px_rgba(0,0,0,0.3)] border border-slate-100 p-12 z-[110] animate-in slide-in-from-bottom-10">
            <button onClick={() => { setSelectedNodeId(null); setSelectedZoneId(null); setNewZoneId(null); }} className="absolute top-10 right-10 p-3 text-slate-300 hover:text-slate-500 rounded-full transition-colors"><X size={24} /></button>
            <div className="flex items-start gap-8 mb-10">
               <div className={`w-20 h-20 rounded-[2rem] flex items-center justify-center text-white shadow-2xl ${selectedNodeId ? 'bg-blue-600' : 'bg-amber-500'}`}>
                  {selectedNodeId ? <Navigation2 size={36} /> : <Layout size={36} />}
               </div>
               <div className="flex-1 pt-2 text-left">
                  <h4 className="text-3xl font-black text-slate-800 tracking-tight italic uppercase leading-none">{selectedNodeId ? 'Nokta Ayarı' : 'Alan Tanımı'}</h4>
                  <p className="text-[11px] text-slate-400 font-black uppercase mt-3 italic tracking-widest">Hassas Geometri Modu v13.0</p>
               </div>
            </div>

            {selectedNodeId && currentNodeData && (
              <div className="space-y-8 mb-10 text-left">
                <div className="grid grid-cols-2 gap-8">
                  <div className="space-y-3">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-4 italic">{isRoadMode ? 'Etiket' : 'Etiket / Stant No'}</label>
                    <input
                      type="text"
                      placeholder={isRoadMode ? 'Orn: EXIT, TURN' : 'Orn: 1A-09 veya 1A-09a-n'}
                      value={currentNodeData.label || ''}
                      onChange={(e) => updateActiveMapData({
                        ...activeMapData,
                        nodes: activeMapData.nodes.map((n) => n.id === selectedNodeId ? { ...n, label: e.target.value } : n)
                      })}
                      className="w-full bg-slate-50 border-2 border-slate-100 rounded-[1.5rem] px-8 py-5 text-sm font-black outline-none focus:border-blue-500 transition-all"
                    />
                  </div>
                  <div className="space-y-3">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-4 italic">Tur</label>
                    <div className="relative">
                      <select
                        value={currentNodeData.type}
                        onChange={(e) => updateActiveMapData({
                          ...activeMapData,
                          nodes: activeMapData.nodes.map((n) => n.id === selectedNodeId ? { ...n, type: e.target.value as NodeType } : n)
                        })}
                        className="w-full bg-slate-50 border-2 border-slate-100 rounded-[1.5rem] px-8 py-5 text-sm font-black outline-none appearance-none cursor-pointer focus:border-blue-500 transition-all"
                      >
                        {!isRoadMode && <option value={NodeType.BOOTH}>Stant</option>}
                        <option value={NodeType.CORRIDOR}>Koridor</option>
                        <option value={NodeType.GATE}>Giris</option>
                        {!isRoadMode && <option value={NodeType.POI}>POI</option>}
                      </select>
                      <ChevronDown size={18} className="absolute right-6 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                    </div>
                  </div>
                </div>
                {!isRoadMode && (
                  <div className="space-y-3">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-4 italic">Salon</label>
                    <input
                      type="text"
                      placeholder="Orn: Hall 1"
                      value={currentNodeData.hall || ''}
                      onChange={(e) => updateActiveMapData({
                        ...activeMapData,
                        nodes: activeMapData.nodes.map((n) => n.id === selectedNodeId ? { ...n, hall: e.target.value } : n)
                      })}
                      className="w-full bg-slate-50 border-2 border-slate-100 rounded-[1.5rem] px-8 py-5 text-sm font-black outline-none focus:border-blue-500 transition-all"
                    />
                  </div>
                )}
              </div>
            )}

            {selectedZoneId && currentZoneData && (
                <div className="space-y-8 mb-10 text-left">
                {(() => {
                  const hasScan = scanResults.some(r => r.zoneId === currentZoneData.id);
                  const hasNodes = getNodesForZone(currentZoneData).length > 0;
                  const hasData = hasScan || hasNodes;
                  const isLocked = hasData && currentZoneData.isLocked !== false;
                  return (
                    <div className="flex items-center justify-between bg-slate-50 border border-slate-100 rounded-2xl px-5 py-4">
                      <div>
                        <p className="text-[11px] font-black uppercase text-slate-700">Kilit Durumu</p>
                        <p className="text-[10px] font-bold text-slate-500 mt-1">
                          {hasScan
                            ? 'Bu alan YZ ile tarandi.'
                            : hasNodes
                              ? 'Bu alan icinde isaretli noktalar var.'
                              : 'Bu alan icin tanimlama yok.'}
                        </p>
                        {isLocked && (
                          <p className="text-[10px] font-bold text-amber-600 mt-2">
                            Bu alanda daha once tanimlama yapildigi icin kilitlenmistir.
                          </p>
                        )}
                      </div>
                      {hasData && (
                        <button
                          onClick={() => updateActiveMapData({
                            ...activeMapData,
                            zones: activeMapData.zones?.map(z => z.id === currentZoneData.id ? { ...z, isLocked: isLocked ? false : true } : z)
                          })}
                          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black uppercase ${isLocked ? 'bg-amber-100 text-amber-700' : 'bg-slate-200 text-slate-700'}`}
                        >
                          {isLocked ? <Lock size={16} /> : <Unlock size={16} />}
                          {isLocked ? 'Kilitli' : 'Kilit Acik'}
                        </button>
                      )}
                    </div>
                  );
                })()}
                {lockInfo && (
                  <div className="px-4 py-3 rounded-xl bg-amber-50 text-amber-700 text-[11px] font-black uppercase">
                    <button
                      onClick={() => setShowManualNodes((prev) => !prev)}
                      title="Elle eklenen firmalari goster/gizle"
                      className={`p-5 rounded-2xl transition-all ${showManualNodes ? 'bg-blue-600 text-white shadow-2xl scale-110' : 'text-blue-600 hover:bg-blue-50'}`}
                    >
                      <CircleDot size={18} />
                    </button>
                    {lockInfo}
                  </div>
                )}
                    <div className="grid grid-cols-2 gap-8">
                  <div className="space-y-3">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-4 italic">Bölge/Alan Adı</label>
                    <input type="text" placeholder="Örn: Hall 1 Giriş" value={currentZoneData.name || ''} onChange={(e) => updateActiveMapData({ ...activeMapData, zones: activeMapData.zones?.map(z => z.id === selectedZoneId ? { ...z, name: e.target.value } : z) })} className="w-full bg-slate-50 border-2 border-slate-100 rounded-[1.5rem] px-8 py-5 text-sm font-black outline-none focus:border-blue-500 transition-all" />
                  </div>
                  {!isRoadMode && (
                        <div className="space-y-3">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-4 italic">Excel Salon Eşleşmesi</label>
                      <div className="relative">
                        <select
                          value={currentZoneData.linkedHall || ''}
                          onChange={(e) => updateActiveMapData({
                            ...activeMapData,
                            zones: activeMapData.zones?.map((z) => z.id === selectedZoneId ? {
                              ...z,
                              linkedHall: e.target.value,
                              linkedHalls: e.target.value ? [e.target.value] : []
                            } : z)
                          })}
                          className="w-full bg-slate-50 border-2 border-slate-100 rounded-[1.5rem] px-8 py-5 text-sm font-black outline-none appearance-none cursor-pointer focus:border-blue-500 transition-all"
                        >
                          <option value="">SALON SECILMEMIS</option>
                          {allHallOptions.map((hall) => (
                            <option
                              key={hall}
                              value={hall}
                              disabled={assignedHalls.has(hall) && currentZoneData.linkedHall !== hall}
                            >
                              {hall} {assignedHalls.has(hall) && currentZoneData.linkedHall !== hall ? '(ATANMIS)' : ''}
                            </option>
                          ))}
                        </select>
                        <ChevronDown size={18} className="absolute right-6 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                      </div>
                        </div>
                  )}
                    </div>
                {!isRoadMode && (() => {
                  const hasScan = scanResults.some(r => r.zoneId === currentZoneData.id);
                  const hasNodes = getNodesForZone(currentZoneData).length > 0;
                  const hasData = hasScan || hasNodes;
                  const isLocked = hasData && currentZoneData.isLocked !== false;
                  return (
                    <button
                      onClick={() => runScanEngine([currentZoneData])}
                      disabled={isLocked}
                      title={isLocked ? 'Kilitli alanlar YZ analizine gonderilemez. Kilidi acin.' : undefined}
                      className="w-full py-6 bg-blue-50 text-blue-600 rounded-[1.5rem] font-black text-xs uppercase tracking-widest flex items-center justify-center gap-3 border-2 border-blue-100 hover:bg-blue-600 hover:text-white transition-all shadow-lg active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-blue-50 disabled:hover:text-blue-600"
                    >
                      <Zap size={20} fill="currentColor" /> BU ALANI ŞİMDİ ANALİZ ET
                    </button>
                  );
                })()}
                </div>
            )}

            <div className="grid grid-cols-2 gap-6">
                 <button onClick={() => { 
                if (selectedNodeId) {
                  setDeleteTarget({ type: 'node', id: selectedNodeId });
                  return;
                }
                if (selectedZoneId) {
                  if (newZoneId && selectedZoneId === newZoneId) {
                    removeZoneAndData(selectedZoneId);
                    setSelectedZoneId(null);
                    setNewZoneId(null);
                    setTool('pan');
                    return;
                  }
                  if (currentZoneData) {
                    const hasScan = scanResults.some(r => r.zoneId === currentZoneData.id);
                    const hasNodes = getNodesForZone(currentZoneData).length > 0;
                    const hasData = hasScan || hasNodes;
                    const isLocked = hasData && currentZoneData.isLocked !== false;
                    if (isLocked) {
                      setLockInfo('Alan icinde tanimlama yapilmis bolumler var, kilit kaldirilmadan silinemez.');
                      return;
                    }
                  }
                  setDeleteTarget({ type: 'zone', id: selectedZoneId });
                  return;
                }
                setSelectedNodeId(null);
                setSelectedZoneId(null);
                setNewZoneId(null);
                setTool('pan');
              }} className="py-7 rounded-[2rem] font-black text-xs uppercase bg-red-500 text-white shadow-xl active:scale-95 transition-all">
                {selectedNodeId || (selectedZoneId && (!newZoneId || selectedZoneId !== newZoneId)) ? 'Sil' : 'Vazgec'}
              </button>
              <button onClick={() => { setSelectedNodeId(null); setSelectedZoneId(null); setNewZoneId(null); setTool('pan'); }} className="py-7 bg-slate-900 text-white rounded-[2rem] font-black text-xs uppercase shadow-2xl active:scale-95 transition-all">Kaydet</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default MapEditor;
