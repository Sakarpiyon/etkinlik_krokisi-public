import { NodeType } from '../types';

export const POI_SYNONYMS: Record<string, string[]> = {
  WC: ['tuvalet', 'toilet', 'lavabo', 'wc', 'restroom', 'bathroom', 'bay', 'bayan'],
  CAFE: ['cafe', 'kafe', 'cafeteria', 'kafeterya', 'yemek', 'food', 'restaurant', 'restoran', 'yemek alani', 'bufe'],
  EXIT: ['exit', 'cikis', 'acil cikis', 'emergency exit', 'kapi', 'fire exit'],
  ENTRANCE: ['entrance', 'giris', 'ana giris', 'main entrance', 'kayit', 'registration', 'karsilama'],
  INFO: ['info', 'bilgi', 'danisma', 'infodesk', 'information'],
  CARGO: [
    'kargo',
    'cargo',
    'teslimat',
    'delivery',
    'lojistik',
    'yukleme',
    'loading',
    'gate',
    'cargo gate',
    'kargo cikisi',
    'kargo noktasi',
    'kargo kapisi',
    'yukleme alani',
    'yukleme kapisi',
    'indir bosalt alani',
    'teslim noktasi',
    'nakliye kapisi',
    'teslimat gecidi'
  ],
  PANEL: ['panel', 'seremoni', 'ceremony', 'lansman', 'sahne', 'stage']
};

export const resolvePoiType = (text: string): string | null => {
  const normalized = text.toLowerCase();
  for (const [poiType, keywords] of Object.entries(POI_SYNONYMS)) {
    if (keywords.some((k) => normalized.includes(k))) {
      return poiType;
    }
  }
  return null;
};

export const resolveDetectedType = (text: string): { type: NodeType; label: string } => {
  const poiType = resolvePoiType(text);
  if (poiType) {
    return { type: NodeType.POI, label: poiType };
  }
  return { type: NodeType.BOOTH, label: text };
};
