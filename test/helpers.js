// Outils de test : serveur HTTP local, encodeur PNG, dossier design temporaire.
import { createServer } from 'node:http';
import { deflateSync } from 'node:zlib';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

// La bibliothèque partagée vit dans ~/.getdesign : les tests utilisent un dossier temporaire.
process.env.GETDESIGN_HOME = mkdtempSync(join(tmpdir(), 'getdesign-home-'));
process.env.GETDESIGN_OFFLINE = '1'; // init ne clone pas les skills publics pendant les tests

/** Lance un serveur local ; handler(req, body, res). Renvoie { url, close, requests }. */
export async function serve(handler) {
  const requests = [];
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const c of req) body += c;
    const entry = { method: req.method, url: req.url, headers: req.headers, body: body ? safeJson(body) : null };
    requests.push(entry);
    await handler(req, entry, res);
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${server.address().port}`, requests, close: () => new Promise(ok => { server.closeAllConnections?.(); server.close(ok); }) };
}
const safeJson = s => { try { return JSON.parse(s); } catch { return s; } };

/** Écrit une réponse SSE (liste de {event?, data}). */
export function sse(res, events, { status = 200 } = {}) {
  res.writeHead(status, { 'content-type': 'text/event-stream' });
  for (const e of events) res.write(`${e.event ? `event: ${e.event}\n` : ''}data: ${typeof e.data === 'string' ? e.data : JSON.stringify(e.data)}\n\n`);
  res.end();
}

// CRC32 pour les chunks PNG
const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = buf => { let c = -1; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};

/**
 * Encode un PNG RGBA 8 bits. pixel(x, y) → [r, g, b, a]. filter : type de filtre appliqué à chaque ligne (0-4).
 */
export function encodePng(width, height, pixel, { filter = 0 } = {}) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const line = Buffer.alloc(stride);
    for (let x = 0; x < width; x++) Buffer.from(pixel(x, y)).copy(line, x * 4);
    const o = y * (stride + 1);
    raw[o] = filter;
    for (let i = 0; i < stride; i++) {
      const a = i >= 4 ? line[i - 4] : 0, b = prev[i], c = i >= 4 ? prev[i - 4] : 0;
      let pred = 0;
      if (filter === 1) pred = a; else if (filter === 2) pred = b; else if (filter === 3) pred = (a + b) >> 1;
      else if (filter === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      raw[o + 1 + i] = (line[i] - pred) & 255;
    }
    prev = line;
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/** Image de test : 70 % crème, 25 % encre, 5 % orange vif. */
export const samplePng = (filter = 0) => encodePng(40, 40, (x, y) => {
  if (y < 28) return [244, 240, 232, 255];
  if (y < 38) return [24, 22, 26, 255];
  return [255, 92, 0, 255];
}, { filter });

/** Crée un dossier design/ minimal. */
export function tempDesign() {
  const root = mkdtempSync(join(tmpdir(), 'getdesign-test-'));
  const dir = join(root, 'design');
  mkdirSync(join(dir, 'moodboard', 'images'), { recursive: true });
  writeFileSync(join(dir, 'tokens.json'), '{"color":{"bg":{"$value":"#ffffff"}}}');
  writeFileSync(join(dir, 'rules.md'), '# Règles');
  writeFileSync(join(dir, 'moodboard', 'refs.json'), '{"refs":[]}');
  return dir;
}

/** Projet qui réactive Claude et GPT à côté de Gemini (ancien mode : une direction par fournisseur). */
export function threeModels(dir, config = {}) {
  writeFileSync(join(dir, 'design.config.json'), JSON.stringify({ providers: ['claude', 'gpt', 'gemini'], ...config }));
}
