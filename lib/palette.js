// Couleurs dominantes d'une image à partir de ses pixels RGBA.
// Module sans import : utilisé par Node (CLI, serveur) et par le navigateur (Studio, via <canvas>).

const hex = (r, g, b) => '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();

// Distance perceptuelle approximative ("redmean"), suffisante pour fusionner des teintes proches.
function dist(a, b) {
  const rm = (a[0] + b[0]) / 2, dr = a[0] - b[0], dg = a[1] - b[1], db = a[2] - b[2];
  return Math.sqrt((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db);
}
const chroma = ([r, g, b]) => (Math.max(r, g, b) - Math.min(r, g, b)) / 255;

/**
 * @param {Uint8Array|Uint8ClampedArray} rgba pixels RGBA (4 octets par pixel)
 * @param {{max?: number, samples?: number, mergeDistance?: number}} [opts]
 * @returns {{hex: string, share: number, accent?: boolean}[]} triées par surface ; share en % (1 décimale).
 *   La couleur la plus vive est ajoutée (accent: true) si elle n'est pas déjà dans la liste.
 */
export function dominantColors(rgba, { max = 6, samples = 60000, mergeDistance = 40 } = {}) {
  const n = Math.floor(rgba.length / 4);
  if (!n) return [];
  const step = Math.max(1, Math.floor(n / samples));
  const bins = new Map();
  let total = 0;
  for (let i = 0; i < n; i += step) {
    const o = i * 4;
    if (rgba[o + 3] < 128) continue;
    const r = rgba[o], g = rgba[o + 1], b = rgba[o + 2];
    const k = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    let e = bins.get(k);
    if (!e) bins.set(k, e = [0, 0, 0, 0]);
    e[0] += r; e[1] += g; e[2] += b; e[3]++;
    total++;
  }
  if (!total) return [];
  // Regroupe les cases proches, en partant des plus peuplées.
  const groups = [];
  for (const [r, g, b, c] of [...bins.values()].sort((x, y) => y[3] - x[3])) {
    const col = [r / c, g / c, b / c];
    const near = groups.find(gr => dist(gr.col, col) < mergeDistance);
    if (near) {
      const t = near.count + c;
      near.col = near.col.map((v, j) => (v * near.count + col[j] * c) / t);
      near.count = t;
    } else groups.push({ col, count: c });
  }
  groups.sort((a, b) => b.count - a.count);
  const fmt = g => ({ hex: hex(...g.col), share: Math.round((g.count / total) * 1000) / 10 });
  // Les teintes sous 1 % (anticrénelage, artefacts JPEG) ne comptent pas comme surfaces.
  const out = groups.filter((g, i) => i === 0 || g.count / total >= 0.01).slice(0, max);
  const vivid = groups
    .filter(g => g.count / total >= 0.003 && chroma(g.col) > 0.35)
    .sort((a, b) => chroma(b.col) * Math.sqrt(b.count) - chroma(a.col) * Math.sqrt(a.count))[0];
  const res = out.map(fmt);
  if (vivid && !out.includes(vivid)) {
    if (res.length >= max) res.pop();
    res.push({ ...fmt(vivid), accent: true });
  }
  return res;
}

/** Couleurs écrites en dur dans un SVG (fill/stroke/stop-color), par fréquence. */
export function svgColors(svg, max = 6) {
  const counts = new Map();
  for (const m of String(svg).matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)) {
    let h = m[1].toUpperCase();
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    counts.set('#' + h, (counts.get('#' + h) || 0) + 1);
  }
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, max)
    .map(([h, c]) => ({ hex: h, share: Math.round((c / total) * 1000) / 10 }));
}
