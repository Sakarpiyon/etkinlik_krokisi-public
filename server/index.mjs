import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

const DEFAULT_PROMPT =
  'Fuar haritasi kesitindeki metinleri (Stant No, Firma, POI) koordinatlariyla bul. '
  + 'Kurallar: Koordinatlar %0-100 arasi olmali. '
  + 'JSON: { "detections": [{ "text": "...", "x": 0-100, "y": 0-100 }] }';

const isDev = process.argv.includes('--dev');
const port = Number(process.env.PORT || (isDev ? 3000 : 8080));
const maxBodyBytes = 12 * 1024 * 1024;

loadEnvFile(path.join(projectRoot, '.env.local'));
loadEnvFile(path.join(projectRoot, '.env'));

const geminiModel = process.env.GEMINI_MODEL || 'gemini-3-flash-preview';

let viteMiddleware = null;
if (isDev) {
  const vite = await import('vite');
  const viteServer = await vite.createServer({
    root: projectRoot,
    appType: 'spa',
    server: { middlewareMode: true, host: '0.0.0.0' },
    optimizeDeps: { force: true }
  });
  viteMiddleware = viteServer.middlewares;
}

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === 'POST' && req.url === '/api/gemini/detections') {
      await handleGeminiDetections(req, res);
      return;
    }

    if (isDev && viteMiddleware) {
      viteMiddleware(req, res, () => {
        res.statusCode = 404;
        res.end('Not Found');
      });
      return;
    }

    await serveStatic(req, res);
  } catch (err) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Internal Server Error' }));
  }
});

server.listen(port, '0.0.0.0', () => {
  console.log(`[server] ${isDev ? 'dev' : 'prod'} mode on http://localhost:${port}`);
});

async function handleGeminiDetections(req, res) {
  const key = process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || '';
  if (!key) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'GEMINI_API_KEY is not configured on server' }));
    return;
  }

  const body = await readJsonBody(req, maxBodyBytes);
  const dataUrl = typeof body?.dataUrl === 'string' ? body.dataUrl : '';
  const prompt = typeof body?.prompt === 'string' && body.prompt.trim() ? body.prompt : DEFAULT_PROMPT;
  const inlineData = extractInlineData(dataUrl);
  if (!inlineData) {
    res.statusCode = 400;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'Invalid dataUrl payload' }));
    return;
  }

  const ai = new GoogleGenAI({ apiKey: key });
  const response = await ai.models.generateContent({
    model: geminiModel,
    contents: { parts: [{ inlineData }, { text: prompt }] },
    config: { responseMimeType: 'application/json', temperature: 0.1 }
  });
  const rawText = String(response.text || '');
  const detections = parseDetections(rawText);
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify({ detections, rawText }));
}

function parseDetections(rawText) {
  try {
    const clean = String(rawText || '').replace(/```json|```/g, '').trim();
    const data = JSON.parse(clean);
    if (!Array.isArray(data?.detections)) return [];
    return data.detections
      .map((det) => ({
        text: String(det?.text || '').trim(),
        x: Number(det?.x),
        y: Number(det?.y)
      }))
      .filter((det) => det.text && Number.isFinite(det.x) && Number.isFinite(det.y));
  } catch {
    return [];
  }
}

function extractInlineData(dataUrl) {
  const match = /^data:([^;]+);base64,(.+)$/.exec(String(dataUrl || ''));
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

async function readJsonBody(req, limitBytes) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > limitBytes) throw new Error('Request body too large');
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  return JSON.parse(raw);
}

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx <= 0) continue;
    const key = trimmed.slice(0, idx).trim();
    if (!key || process.env[key] !== undefined) continue;
    let value = trimmed.slice(idx + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

async function serveStatic(req, res) {
  const distDir = path.join(projectRoot, 'dist');
  const url = new URL(req.url || '/', 'http://localhost');
  const reqPath = decodeURIComponent(url.pathname);
  let fullPath = path.join(distDir, reqPath);
  if (reqPath === '/' || !path.extname(reqPath)) {
    fullPath = path.join(distDir, 'index.html');
  }
  if (!fs.existsSync(fullPath)) fullPath = path.join(distDir, 'index.html');
  const ext = path.extname(fullPath).toLowerCase();
  res.statusCode = 200;
  res.setHeader('Content-Type', contentTypes[ext] || 'application/octet-stream');
  fs.createReadStream(fullPath).pipe(res);
}
