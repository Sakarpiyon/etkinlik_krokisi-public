export interface Detection {
  text: string;
  x: number;
  y: number;
}

const DEFAULT_PROMPT =
  'Fuar haritasi kesitindeki metinleri (Stant No, Firma, POI) koordinatlariyla bul. '
  + 'Kurallar: Koordinatlar %0-100 arasi olmali. '
  + 'JSON: { "detections": [{ "text": "...", "x": 0-100, "y": 0-100 }] }';

const normalizeError = (value: string): string => {
  const raw = String(value || '').trim();
  if (!raw) return 'Gemini API request failed';
  if (raw.includes('GEMINI_API_KEY')) {
    return 'Gemini anahtari sunucuda tanimli degil.';
  }
  if (raw.startsWith('{') && raw.includes('"error"')) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed?.error) return String(parsed.error);
    } catch {
      // keep raw
    }
  }
  return raw;
};

export const extractInlineData = (dataUrl: string): { data: string; mimeType: string } => {
  const match = /^data:([^;]+);base64,(.+)$/.exec(String(dataUrl || ''));
  if (!match) return { data: '', mimeType: 'image/png' };
  return { mimeType: match[1], data: match[2] };
};

export const parseDetections = (rawText: string): Detection[] => {
  try {
    const clean = String(rawText || '').replace(/```json|```/g, '').trim();
    const data = JSON.parse(clean);
    if (!Array.isArray(data?.detections)) return [];
    return data.detections
      .map((det: any) => ({
        text: String(det?.text || '').trim(),
        x: Number(det?.x),
        y: Number(det?.y)
      }))
      .filter((det: Detection) => det.text && Number.isFinite(det.x) && Number.isFinite(det.y));
  } catch {
    return [];
  }
};

export const runGeminiDetections = async (
  dataUrl: string,
  prompt: string = DEFAULT_PROMPT
): Promise<Detection[]> => {
  const response = await fetch('/api/gemini/detections', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dataUrl, prompt })
  });
  if (!response.ok) {
    if (response.status === 404) {
      throw new Error('Gemini endpoint bulunamadi. Uygulamayi server mode ile calistirin.');
    }
    const text = await response.text();
    throw new Error(normalizeError(text || 'Gemini API request failed'));
  }
  const data = await response.json();
  if (Array.isArray(data?.detections)) return data.detections as Detection[];
  return parseDetections(String(data?.rawText || ''));
};
