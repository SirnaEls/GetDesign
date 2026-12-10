// Écrans d'apps publiées : App Store (API publique iTunes Search, sans clé) et Google Play (page publique).
//
// Pourquoi : les sites web éditoriaux donnent une matière et une typographie, pas le niveau d'une app
// d'aujourd'hui (barre flottante, mini-lecteur, transitions entre écrans, couleur tirée du contenu…).
// Pour qu'une v1 sorte au niveau produit sans que l'utilisateur fournisse de captures, la recherche
// ramène des écrans des meilleures apps de la catégorie et des catégories voisines, les range dans
// la banque (avec note, nombre d'avis, captures) et en fait la « barre de niveau » du projet.
//
//   getdesign apps search "<terme>" [--store apple|play|all] [--country fr] [--limit 8]
//   getdesign apps add <id|url> --why "…" [--circle produit] [--use] [--screen "Lecteur"]
// MCP : apps_search, apps_add (renvoie les captures pour les regarder).
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { download, sniffExt } from './importer.js';
import { readBank, writeBankRaw, bankHome, CIRCLES } from './bank.js';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36';
const env = (k, d) => process.env[k] || d;
const appleBase = () => env('GETDESIGN_APPSTORE_URL', 'https://itunes.apple.com');
const playBase = () => env('GETDESIGN_PLAY_URL', 'https://play.google.com');

async function getText(url, { json = false } = {}) {
  const res = await fetch(url, { headers: { 'user-agent': UA, 'accept-language': 'fr,en;q=0.8' }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`${new URL(url).hostname} a répondu ${res.status}`);
  return json ? res.json() : res.text();
}

/** Capture App Store en grand : l'URL finit par /320x480bb.jpg, on demande la taille réelle d'un iPhone. */
export const bigAppleShot = u => String(u).replace(/\/[0-9]+x[0-9]+[a-z]*\.(jpg|png|webp)$/i, '/1290x2796bb.jpg');
/** Capture Google Play en grand : suffixe =w…-h… remplacé. */
export const bigPlayShot = u => String(u).replace(/=[wh]\d+[^/]*$/, '') + '=w1080-h2400';

const cleanApple = r => ({
  store: 'apple', appId: String(r.trackId), name: r.trackName, developer: r.artistName || r.sellerName || '',
  rating: r.averageUserRating ? Math.round(r.averageUserRating * 10) / 10 : null, ratings: r.userRatingCount || 0,
  genre: r.primaryGenreName || '', url: r.trackViewUrl || `https://apps.apple.com/app/id${r.trackId}`, icon: r.artworkUrl512 || r.artworkUrl100 || '',
  description: String(r.description || '').replace(/\s+/g, ' ').slice(0, 400),
  screenshots: (r.screenshotUrls || []).map(bigAppleShot), ipad: (r.ipadScreenshotUrls || []).length,
});

/** Recherche App Store. */
export async function searchAppStore(term, { country = 'fr', limit = 8, platform = 'ios' } = {}) {
  // platform mac : Mac App Store (captures d'apps de bureau, pour un outil ou un SaaS desktop)
  const u = `${appleBase()}/search?term=${encodeURIComponent(term)}&entity=${platform === 'mac' ? 'macSoftware' : 'software'}&country=${country}&limit=${Math.min(25, limit * 2)}`;
  const d = await getText(u, { json: true });
  return (d.results || []).map(cleanApple).filter(a => a.screenshots.length).slice(0, limit);
}
export async function lookupAppStore(id, { country = 'fr' } = {}) {
  const d = await getText(`${appleBase()}/lookup?id=${encodeURIComponent(id)}&country=${country}`, { json: true });
  const r = (d.results || [])[0];
  if (!r) throw new Error(`App Store : aucune app ${id}`);
  return cleanApple(r);
}

/** Lecture d'une fiche Google Play (HTML public). */
export function parsePlayPage(html, appId) {
  const shots = [...html.matchAll(/<img[^>]+src="(https:\/\/play-lh\.googleusercontent\.com\/[^"]+)"[^>]*alt="(?:Screenshot|Capture d'écran|Image de capture d'écran)[^"]*"/gi)].map(m => bigPlayShot(m[1].replace(/&amp;/g, '&')));
  const name = html.match(/itemprop="name"[^>]*>([^<]+)/)?.[1] || html.match(/<title>([^<]+?)(?: - Apps on Google Play| – Applications sur Google Play)?<\/title>/)?.[1] || appId;
  const rating = Number(html.match(/aria-label="(?:Rated|Note\s*:?)\s*([0-9]+[.,][0-9])/)?.[1]?.replace(',', '.')) || null;
  const dev = html.match(/<div class="Vbfug[^"]*"><a[^>]*><span>([^<]+)/)?.[1] || '';
  return { store: 'play', appId, name: decode(name).trim(), developer: decode(dev), rating, ratings: 0, genre: '', url: `${playBase()}/store/apps/details?id=${appId}`, icon: '', description: '', screenshots: [...new Set(shots)] };
}
const decode = s => String(s).replace(/&amp;/g, '&').replace(/&#39;/g, '\'').replace(/&quot;/g, '"');
export async function lookupPlay(appId, { lang = 'en' } = {}) { // en : libellés « Screenshot N of M » stables
  return parsePlayPage(await getText(`${playBase()}/store/apps/details?id=${encodeURIComponent(appId)}&hl=${lang}`), appId);
}
export async function searchPlay(term, { lang = 'fr', limit = 6 } = {}) {
  const html = await getText(`${playBase()}/store/search?q=${encodeURIComponent(term)}&c=apps&hl=${lang}`);
  const ids = [...new Set([...html.matchAll(/details\?id=([a-zA-Z0-9._]+)/g)].map(m => m[1]))].slice(0, limit);
  const out = [];
  for (const id of ids) { try { const a = await lookupPlay(id); if (a.screenshots.length) out.push(a); } catch {} }
  return out;
}

/** Recherche sur un ou deux stores, triée par qualité perçue (note × volume d'avis). */
export async function searchApps(term, { store = 'apple', country = 'fr', limit = 8, platform = 'ios' } = {}) {
  const tasks = [];
  if (store === 'apple' || store === 'all') tasks.push(searchAppStore(term, { country, limit, platform }).catch(e => { throw new Error(`App Store : ${e.message}`); }));
  if (store === 'play' || store === 'all') tasks.push(searchPlay(term, { lang: country === 'fr' ? 'fr' : 'en', limit: Math.min(limit, 6) }).catch(() => []));
  const all = (await Promise.all(tasks)).flat();
  const q = a => (a.rating || 3.5) * Math.log10(10 + (a.ratings || 0));
  return all.sort((a, b) => q(b) - q(a)).slice(0, limit);
}

export function appText(a) {
  return `[${a.store === 'apple' ? 'apple' : 'play'}:${a.appId}] ${a.name}${a.developer ? ` · ${a.developer}` : ''}${a.rating ? ` · ${a.rating}★` : ''}${a.ratings ? ` (${a.ratings.toLocaleString('fr-FR')} avis)` : ''}${a.genre ? ` · ${a.genre}` : ''} · ${a.screenshots.length} captures\n  ${a.url}`;
}

/** « apple:123 », « play:com.x.y », une URL apps.apple.com ou play.google.com. */
export function parseAppRef(ref) {
  const s = String(ref || '').trim();
  let m = s.match(/^apple:(\d+)$/) || s.match(/apps\.apple\.com\/.*\/id(\d+)/) || s.match(/^(\d{6,})$/);
  if (m) return { store: 'apple', appId: m[1] };
  m = s.match(/^play:([a-zA-Z0-9._]+)$/) || s.match(/play\.google\.com\/store\/apps\/details\?id=([a-zA-Z0-9._]+)/) || s.match(/^([a-z][a-z0-9_]*(\.[a-z0-9_]+){2,})$/i);
  if (m) return { store: 'play', appId: m[1] };
  throw new Error(`Référence d'app non reconnue : ${s}. Exemples : apple:1118663303, play:com.quran.labs.androidquran, ou l'URL de la fiche.`);
}

/**
 * Range une app dans la banque : ses captures (écrans réels), sa note, son nombre d'avis.
 * L'entrée est un « site » de type app (kind: 'app'), utilisable comme les autres (bank use, bank add…).
 */
export async function appToBank(ref, { why = '', circle = 'produit', tags = [], mood = [], max = 8, country = 'fr', log = () => {} } = {}) {
  if (circle && !CIRCLES[circle]) throw new Error(`Cercle inconnu : ${circle}`);
  const { store, appId } = typeof ref === 'object' ? ref : parseAppRef(ref);
  const app = typeof ref === 'object' && ref.screenshots ? ref : store === 'apple' ? await lookupAppStore(appId, { country }) : await lookupPlay(appId);
  if (!app.screenshots.length) throw new Error(`${app.name} : aucune capture sur la fiche.`);
  const id = `app-${store}-${String(app.name).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || appId}`;
  const outDir = join(bankHome(), 'sites', id);
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  const shots = [];
  for (const [i, url] of app.screenshots.slice(0, max).entries()) {
    try {
      const { buffer, type } = await download(url, { accept: 'image/*' });
      const ext = sniffExt(buffer, type, url) || '.jpg';
      const file = `screen-${String(i + 1).padStart(2, '0')}${ext}`;
      writeFileSync(join(outDir, file), buffer);
      shots.push({ file, kind: 'app-screen', url });
      log(`  ✓ ${file}`);
    } catch (e) { log(`  ✖ capture ${i + 1} : ${e.message}`); }
  }
  if (!shots.length) throw new Error(`Aucune capture téléchargée pour ${app.name}.`);
  const list = v => Array.isArray(v) ? v : String(v || '').split(',').map(x => x.trim()).filter(Boolean);
  const site = {
    id, kind: 'app', store, appId: String(app.appId), url: app.url, host: store === 'apple' ? 'apps.apple.com' : 'play.google.com',
    title: app.name, description: app.description || '', why: String(why || ''), circle, tags: list(tags), mood: list(mood), source: store === 'apple' ? 'app-store' : 'google-play',
    fiche: [`App ${store === 'apple' ? 'App Store' : 'Google Play'} : ${app.name}${app.developer ? ` (${app.developer})` : ''}`, app.rating ? `Note : ${app.rating}/5${app.ratings ? ` sur ${app.ratings} avis` : ''}` : '', app.genre ? `Catégorie : ${app.genre}` : '', `Captures : ${shots.length} écrans réels de l'app (marketing du store : lis l'écran, pas le slogan)`].filter(Boolean).join('\n'),
    shots, fonts: [], palette: [], techniques: [], rating: app.rating, ratings: app.ratings, verdict: 'keep', notes: '', projects: [], scrapedAt: new Date().toISOString(),
  };
  const d = readBank();
  const prev = d.sites.find(s => s.id === id);
  if (prev) { site.verdict = prev.verdict; site.score = prev.score; site.projects = prev.projects || []; site.why = site.why || prev.why; }
  d.sites = [site, ...d.sites.filter(s => s.id !== id)];
  writeBankRaw(d);
  return site;
}
