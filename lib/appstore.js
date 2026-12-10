// Apps mobiles dans la banque : une app ne se scrape pas comme un site, mais sa fiche App Store est publique.
// On passe par l'API publique de recherche d'Apple (itunes.apple.com/search et /lookup, sans clé) : captures
// iPhone (et iPad), icône, genre, note, date de mise à jour. Chaque capture est rangée dans la banque avec ses
// couleurs dominantes mesurées et sa luminosité, comme un site scrapé.
//
// Limite à garder en tête : ce sont les captures de vitrine de l'éditeur (parfois avec un titre marketing ou un
// cadre d'iPhone). Elles montrent le vrai produit, mais pas le mouvement : décris les transitions à part.
import { existsSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { download, extractColors } from './importer.js';

const env = (k, d) => process.env[k] || d;
const ITUNES_URL = () => env('GETDESIGN_ITUNES_URL', 'https://itunes.apple.com');

/** Id numérique d'une app à partir d'un lien App Store (…/id1358823008) ou d'un id brut. */
export function appStoreId(q = '') {
  const s = String(q).trim();
  return s.match(/\/id(\d{6,})/)?.[1] || (/^(id)?\d{6,}$/.test(s) ? s.replace(/^id/, '') : '');
}

/** Agrandit une capture mzstatic (…/320x480bb.jpg → …/600x0w.jpg). */
export const bigShot = (url, size = '600x0w.jpg') => String(url).replace(/\/[^/]+\.(jpe?g|png|webp)$/i, `/${size}`);

/**
 * Trouve une app sur l'App Store, par lien, id ou nom.
 * @returns {Promise<object>} le résultat brut de l'API (trackName, screenshotUrls, ipadScreenshotUrls…)
 */
export async function lookupApp(query, { country = 'us' } = {}) {
  const id = appStoreId(query);
  const url = id
    ? `${ITUNES_URL()}/lookup?id=${id}&country=${country}`
    : `${ITUNES_URL()}/search?term=${encodeURIComponent(String(query).trim())}&entity=software&country=${country}&limit=1`;
  const { buffer } = await download(url, { accept: 'application/json', max: 5e6 });
  const r = JSON.parse(buffer.toString('utf8')).results?.[0];
  if (!r) throw new Error(`App introuvable sur l'App Store (${country}) : ${query}`);
  return r;
}

const lum = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };

/** Relevé mesuré des captures : fond dominant, part de sombre, accents. */
export function describeApp(app, shots) {
  const measured = shots.filter(s => s.colors?.length);
  const dark = measured.filter(s => lum(s.colors[0].hex) < 0.18).length;
  const accents = [...new Set(measured.flatMap(s => s.colors.filter(c => c.accent).map(c => c.hex)))].slice(0, 6);
  const grounds = [...new Set(measured.map(s => s.colors[0].hex))].slice(0, 6);
  return [
    `App : ${app.trackName} · ${app.artistName} · ${app.primaryGenreName}${app.averageUserRating ? ` · ${app.averageUserRating.toFixed(1)}/5 (${app.userRatingCount} notes)` : ''}`,
    `Mise à jour : ${String(app.currentVersionReleaseDate || '').slice(0, 10)} · version ${app.version || '?'} · iOS ${app.minimumOsVersion || '?'}+`,
    `Captures : ${shots.filter(s => s.viewport === 'mobile').length} iPhone, ${shots.filter(s => s.viewport === 'tablet').length} iPad (vitrine App Store : le produit réel, sans le mouvement)`,
    measured.length ? `Fonds dominants : ${grounds.join(', ')} · écrans sombres ${dark}/${measured.length}` : '',
    accents.length ? `Accents : ${accents.join(', ')}` : '',
    app.description ? `Pitch : ${String(app.description).split('\n').find(l => l.trim().length > 20)?.trim().slice(0, 220) || ''}` : '',
  ].filter(Boolean).join('\n');
}

/**
 * Récupère une app et ses captures dans `outDir`.
 * @returns {Promise<{app: object, shots: {file, role, viewport, colors}[], palette: string[], fiche: string, url: string}>}
 */
export async function captureApp(query, { outDir, country = 'us', max = 8, ipad = 2, log = () => {} } = {}) {
  const app = await lookupApp(query, { country });
  mkdirSync(outDir, { recursive: true });
  const list = [
    ...(app.screenshotUrls || []).slice(0, max).map((u, i) => ({ u, file: `screen-${String(i + 1).padStart(2, '0')}.jpg`, role: `écran iPhone ${i + 1}`, viewport: 'mobile' })),
    ...(app.ipadScreenshotUrls || []).slice(0, ipad).map((u, i) => ({ u, file: `ipad-${String(i + 1).padStart(2, '0')}.jpg`, role: `écran iPad ${i + 1}`, viewport: 'tablet' })),
  ];
  if (!list.length) throw new Error(`${app.trackName} n'a pas de captures publiques sur l'App Store (${country}).`);
  const shots = [];
  for (const s of list) {
    try {
      const { buffer } = await download(bigShot(s.u), { accept: 'image/*', max: 8e6 });
      const p = join(outDir, s.file);
      writeFileSync(p, buffer);
      shots.push({ file: s.file, role: s.role, viewport: s.viewport, source: s.u, colors: extractColors(p) || [] });
    } catch (e) { log(`  ⚠ ${s.role} : ${e.message}`); }
  }
  if (!shots.length) { rmSync(outDir, { recursive: true, force: true }); throw new Error(`Aucune capture téléchargée pour ${app.trackName}.`); }
  if (app.artworkUrl512) {
    try { const { buffer } = await download(app.artworkUrl512, { accept: 'image/*', max: 4e6 }); writeFileSync(join(outDir, 'icon.jpg'), buffer); } catch {}
  }
  const palette = [...new Set(shots.flatMap(s => (s.colors || []).slice(0, 2).map(c => c.hex)))].slice(0, 8);
  const url = String(app.trackViewUrl || '').replace(/\?.*$/, '');
  writeFileSync(join(outDir, 'snapshot.json'), JSON.stringify({ kind: 'app', url, app: { id: app.trackId, name: app.trackName, artist: app.artistName, genre: app.primaryGenreName, rating: app.averageUserRating, ratings: app.userRatingCount, version: app.version, updated: app.currentVersionReleaseDate, sellerUrl: app.sellerUrl || '' }, shots, scrapedAt: new Date().toISOString() }, null, 2) + '\n');
  log(`✓ ${app.trackName} : ${shots.length} capture(s)`);
  return { app, shots: shots.map(({ source, ...s }) => s), palette, fiche: describeApp(app, shots), url, exists: existsSync(outDir) };
}
