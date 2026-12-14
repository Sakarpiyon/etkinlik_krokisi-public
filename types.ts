
export enum NodeType {
  GATE = 'gate',
  BOOTH = 'booth',
  CORRIDOR = 'corridor',
  POI = 'poi'
}

export interface Node {
  id: string;
  type: NodeType;
  label: string;
  x: number; // 0-100 percentage
  y: number; // 0-100 percentage
  hall?: string;
  linkedFirmId?: string; // ID of the firm assigned to this booth
  isLocked?: boolean; // Locked nodes cannot be renamed or deleted without unlocking
}

export interface Zone {
  id: string;
  name: string;
  linkedHall?: string; // Links this drawing zone to a specific Hall value from Excel
  linkedHalls?: string[]; // Optional multi-hall mapping for a single drawing zone
  type: 'hall' | 'service' | 'other';
  x: number;
  y: number;
  width: number;
  height: number;
  isLocked?: boolean;
}

export interface RoadStrokePoint {
  x: number; // 0-100 percentage
  y: number; // 0-100 percentage
}

export interface RoadStroke {
  id: string;
  color: string;
  thickness: 'thin' | 'medium' | 'thick';
  points: RoadStrokePoint[];
}

export interface Edge {
  from: string;
  to: string;
  distance: number;
}

export interface Firm {
  id: string;
  name: string;
  hall: string;
  boothNumber: string;
}

export interface ScanResultItem {
  id: string;
  zoneId: string;
  foundText: string;
  type: string;
  globalX: number;
  globalY: number;
  matchedFirmName?: string;
  matchedHall?: string;
  matchedBooth?: string;
  zoneName: string;
  isRoad?: boolean;
}

export interface MapData {
  nodes: Node[];
  edges: Edge[];
  zones?: Zone[];
  roadStrokes?: RoadStroke[];
}

export interface RoadData {
  nodes: Node[];
  edges: Edge[];
  zones?: Zone[];
  roadStrokes?: RoadStroke[];
}

export interface AppState {
  currentEvent: string;
  mapImage: string | null;
  firms: Firm[];
  mapData: MapData;
  roadData?: RoadData;
  lastScanResults: ScanResultItem[];
  lastScanPreview: string | null;
}
