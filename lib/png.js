// Décodeur PNG minimal (zlib de Node) : renvoie les pixels RGBA 8 bits.
// Gère toutes les profondeurs et types de couleur, sauf l'entrelacement Adam7 (rare pour des captures).
import { inflateSync } from 'node:zlib';

const SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

export function isPng(buf) {
  return buf.length > 8 && buf.subarray(0, 8).equals(SIG);
}

/** @returns {{width: number, height: number, data: Uint8Array}} */
export function decodePng(buf) {
  if (!isPng(buf)) throw new Error('Pas un PNG');
  let pos = 8, ihdr, palette, trns;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('latin1', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (type === 'IHDR') ihdr = { width: data.readUInt32BE(0), height: data.readUInt32BE(4), depth: data[8], color: data[9], interlace: data[12] };
    else if (type === 'PLTE') palette = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
  }
  if (!ihdr) throw new Error('PNG sans en-tête');
  const { width, height, depth, color, interlace } = ihdr;
  if (interlace) throw new Error('PNG entrelacé non pris en charge');
  const ch = CHANNELS[color];
  if (!ch) throw new Error('Type de couleur PNG inconnu');
  const raw = inflateSync(Buffer.concat(idat));
  const bpp = Math.max(1, (ch * depth) >> 3); // octets par pixel pour le filtrage
  const stride = Math.ceil((width * ch * depth) / 8);
  const lines = Buffer.alloc(stride * height);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    const src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const cur = lines.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0, b = prev[x], c = x >= bpp ? prev[x - bpp] : 0;
      let v = src[x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      cur[x] = v & 255;
    }
    prev = cur;
  }
  const out = new Uint8Array(width * height * 4);
  const max = (1 << depth) - 1;
  const sample = (line, i) => {
    if (depth === 8) return line[i];
    if (depth === 16) return line[i * 2];
    const bit = i * depth;
    return (line[bit >> 3] >> (8 - depth - (bit & 7))) & max;
  };
  const scale = v => (depth >= 8 ? v : Math.round((v * 255) / max));
  const tGray = trns && color === 0 ? trns.readUInt16BE(0) : -1;
  for (let y = 0; y < height; y++) {
    const line = lines.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      if (color === 3) {
        const idx = sample(line, x);
        out[o] = palette[idx * 3]; out[o + 1] = palette[idx * 3 + 1]; out[o + 2] = palette[idx * 3 + 2];
        out[o + 3] = trns && idx < trns.length ? trns[idx] : 255;
      } else if (color === 0 || color === 4) {
        const raw0 = sample(line, x * ch), g = scale(raw0);
        out[o] = out[o + 1] = out[o + 2] = g;
        out[o + 3] = color === 4 ? scale(sample(line, x * ch + 1)) : raw0 === tGray ? 0 : 255;
      } else {
        out[o] = sample(line, x * ch); out[o + 1] = sample(line, x * ch + 1); out[o + 2] = sample(line, x * ch + 2);
        out[o + 3] = color === 6 ? sample(line, x * ch + 3) : 255;
      }
    }
  }
  return { width, height, data: out };
}
