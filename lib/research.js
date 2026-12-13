// Recherche de références : écrans du parcours, audit du moodboard, assets de contenu.
// L'objectif n'est pas d'avoir « beaucoup » de références mais des écrans bien faits d'apps
// comparables, chacun avec des patterns précis et transposables. L'audit le vérifie.
import { existsSync, readFileSync, writeFileSync, mkdirSync, statSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { readJson, readConfig, listAssets, verdictOf } from './context.js';

export { listAssets };
import { readRefs, download, sniffExt, ImportError, newId, cleanText } from './importer.js';

const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Écrans à couvrir : design.config.json → "screens" (liste de noms), sinon les étapes de
 * parcours.md qui portent un identifiant d'écran entre backticks (ex : Accueil (`screen-home`)),
 * sinon toutes les étapes numérotées.
 * @returns {{name: string, id: string}[]}
 */
export function screensOf(dir) {
  const cfg = readConfig(dir).screens;
  if (Array.isArray(cfg) && cfg.length) return cfg.map(s => typeof s === 'string' ? { name: s, id: '' } : { name: s.name, id: s.id || '' });
  const p = join(dir, 'parcours.md');
  if (!existsSync(p)) return [];
  const steps = [];
  for (const line of readFileSync(p, 'utf8').split('\n')) {
    const m = line.match(/^\s*\d+\.\s+(.+)$/);
    if (!m) continue;
    const id = m[1].match(/`([^`]+)`/)?.[1] || '';
    const name = m[1].replace(/\(?`[^`]*`\)?/g, '').split(/\s*[:(]\s*/)[0].replace(/^[*_]+|[.*_]+$/g, '').trim();
    if (name && !/^_/.test(name)) steps.push({ name, id }); // « _Écran_ » : gabarit pas encore rempli
  }
  const withId = steps.filter(s => s.id);
  const list = withId.length ? withId : steps;
  const seen = new Set();
  return list.filter(s => { const k = s.id || norm(s.name); if (seen.has(k)) return false; seen.add(k); return true; });
}

/** La référence montre-t-elle cet écran ? (champ screen comparé au nom ou à l'id, sans accents ni casse) */
export function refMatchesScreen(ref, screen) {
  const r = norm(ref.screen);
  if (!r) return false;
  const names = [norm(screen.name), norm(screen.id), norm(String(screen.id).replace(/^screen[- ]/, ''))].filter(Boolean);
  return names.some(n => r === n || r.includes(n) || n.includes(r));
}

// Une page d'accueil de site : chemin vide, hors galeries. C'est le défaut le plus fréquent d'un moodboard.
const GALLERY = /dribbble|behance|mobbin|screensdesign|pageflows|refero|uxarchive|godly|land-book|savee|pinterest|instagram|x\.com|twitter/;
export function isHomepage(ref) {
  if (ref.kind) return ref.kind === 'marketing';
  try {
    const u = new URL(ref.url);
    return !GALLERY.test(u.hostname) && u.pathname.replace(/\/+$/, '') === '' && !ref.image?.includes('screen');
  } catch { return false; }
}

const IMAGE_WORDS = /\b(photo|photos|portrait|portraits|pochette|pochettes|cover|covers|illustration|illustrations|avatar|avatars|vignette|vignettes|image|images|visuel|visuels)\b/i;

/**
 * Audit du moodboard. Renvoie des problèmes bloquants (issues) et des conseils (tips).
 * Seuils réglables dans design.config.json → "research" : { minPerScreen, minProducts, maxMarketing }.
 */
export function auditResearch(dir) {
  const cfg = { minPerScreen: 2, minProducts: 5, maxMarketing: 0.2, minOutside: 4, maxCategory: 0.3, minDomain: 2, minApps: 4, concept: true, ...(readConfig(dir).research || {}) };
  const refs = readRefs(dir).refs || [];
  const keep = refs.filter(r => verdictOf(r) !== 'avoid');
  const screens = screensOf(dir).map(s => {
    const hits = keep.filter(r => r.kind !== 'marketing' && refMatchesScreen(r, s));
    return { ...s, refs: hits.length, products: [...new Set(hits.map(r => r.product).filter(Boolean))] };
  });
  const byKind = {};
  for (const r of refs) byKind[r.kind || '?'] = (byKind[r.kind || '?'] || 0) + 1;
  const marketing = keep.filter(isHomepage);
  const products = [...new Set(keep.map(r => norm(r.product)).filter(Boolean))];
  const noPatterns = keep.filter(r => !(r.patterns || []).length);
  const unqualified = refs.filter(r => !r.kind || !r.verdict);
  const assets = listAssets(dir);
  const issues = [], tips = [];

  // Concept d'abord : sans idée forte, la recherche copie la catégorie et le rendu ressemble à un prompt à froid.
  const concept = conceptState(dir);
  if (cfg.concept !== false && !concept.filled) issues.push(`Pas de concept (design/concept.md ${concept.exists ? 'encore vide' : 'absent'}) : lance /design-concept avant de chercher. Sans idée ni moment signature, la recherche copie la catégorie.`);
  else if (cfg.concept !== false && concept.missing.length) tips.push(`Concept incomplet : ${concept.missing.join(', ')}.`);
  // Cercles : la qualité vient surtout d'ailleurs (sites et apps hors catégorie, matière culturelle), pas des concurrents.
  const byCircle = {};
  for (const r of keep) if (r.circle) byCircle[r.circle] = (byCircle[r.circle] || 0) + 1;
  const outside = keep.filter(r => r.circle === 'hors-categorie' && (r.patterns || []).length).length;
  const category = keep.filter(r => r.circle === 'categorie').length;
  if (cfg.minOutside && outside < cfg.minOutside) issues.push(`${outside} référence${outside > 1 ? 's' : ''} hors catégorie avec patterns (il en faut ${cfg.minOutside}) : des sites et apps d'autres domaines choisis pour une qualité du concept (getdesign scrape <url> --circle hors-categorie --use, puis getdesign bank add).`);
  if (keep.length && category / keep.length > cfg.maxCategory) issues.push(`${category} référence${category > 1 ? 's' : ''} sur ${keep.length} viennent de concurrents directs (max ${Math.round(cfg.maxCategory * 100)} %) : la catégorie est la version à battre, pas le modèle.`);
  // Barre de niveau produit : des écrans réels d'apps publiées (App Store, Google Play), de la catégorie et des
  // catégories voisines. Sans elle, le rendu se cale sur des sites web et sort « maquette », pas « produit ».
  const apps = [...new Set(keep.filter(r => r.store).map(r => norm(r.product)).filter(Boolean))];
  if (cfg.minApps && apps.length < cfg.minApps) issues.push(`${apps.length} app${apps.length > 1 ? 's' : ''} publiée${apps.length > 1 ? 's' : ''} dans la barre de niveau (il en faut ${cfg.minApps}) : getdesign apps search "<catégorie ou app voisine>" puis getdesign apps add apple:<id> --why "…" --use. Prends les meilleures de la catégorie ET d'usages voisins (pour une app d'écoute : Apple Music, Spotify, Endel, Calm…).`);
  if (!refs.length) issues.push('Moodboard vide.');
  if (!screens.length) tips.push('Aucun écran trouvé dans parcours.md : ajoute des étapes numérotées avec un identifiant entre backticks, ou "screens" dans design.config.json.');
  for (const s of screens) {
    if (s.refs < cfg.minPerScreen) issues.push(`Écran « ${s.name} » : ${s.refs} référence${s.refs > 1 ? 's' : ''} rattachée${s.refs > 1 ? 's' : ''} (il en faut ${cfg.minPerScreen}). Rattache des éléments de la banque à cet écran (getdesign bank use <id> --screen "${s.name}") ou trouve un écran d'app qui résout le même problème.`);
  }
  if (keep.length && marketing.length / keep.length > cfg.maxMarketing) {
    issues.push(`${marketing.length} référence${marketing.length > 1 ? 's' : ''} sur ${keep.length} sont des pages d'accueil ou de marketing (max ${Math.round(cfg.maxMarketing * 100)} %) : ${marketing.slice(0, 5).map(r => r.title || r.url).join(', ')}. Une homepage ne dit rien de l'interface : remplace-les par des écrans de l'app.`);
  }
  if (products.length < cfg.minProducts) issues.push(`${products.length} app${products.length > 1 ? 's' : ''} d'origine renseignée${products.length > 1 ? 's' : ''} (--product), il en faut ${cfg.minProducts} : concurrents directs bien faits ET apps d'un usage voisin.`);
  if (noPatterns.length) issues.push(`${noPatterns.length} référence${noPatterns.length > 1 ? 's' : ''} retenue${noPatterns.length > 1 ? 's' : ''} sans pattern extrait : ${noPatterns.slice(0, 6).map(r => r.id).join(', ')}${noPatterns.length > 6 ? '…' : ''}. Ajoute-les avec getdesign refs set <id> --pattern "…".`);
  if (!byKind.motion) issues.push('Aucune référence de mouvement (kind motion) : transitions, lecture, feedback. Une vidéo ou un GIF de Mobbin, Dribbble ou du site de l\'app suffit, décrit dans --pattern.');
  if (!byKind.type) tips.push('Aucune référence typographique (kind type) : spécimen, échelle, couple de polices.');
  if (!refs.some(r => verdictOf(r) === 'avoid')) tips.push('Aucune référence « à éviter » : 2 ou 3 contre-exemples aident les modèles à savoir ce qu\'on refuse.');
  const noKind = refs.filter(r => !r.kind), noVerdict = refs.filter(r => !r.verdict && !r.avoid);
  if (noKind.length) tips.push(`${noKind.length} référence${noKind.length > 1 ? 's' : ''} sans --kind : ${noKind.slice(0, 6).map(r => r.id).join(', ')}.`);
  if (noVerdict.length) tips.push(`${noVerdict.length} référence${noVerdict.length > 1 ? 's' : ''} sans --verdict : ${noVerdict.slice(0, 6).map(r => r.id).join(', ')}.`);
  if (cfg.minDomain && (byCircle.domaine || 0) < cfg.minDomain) tips.push(`${byCircle.domaine || 0} référence${(byCircle.domaine || 0) > 1 ? 's' : ''} du cercle « domaine » (conseillé : ${cfg.minDomain}) : la matière culturelle du sujet (typographie, objets, art, archives) donne un vocabulaire juste.`);
  const docs = ['brief.md', 'parcours.md', 'cahier-des-charges.md'].map(f => existsSync(join(dir, f)) ? readFileSync(join(dir, f), 'utf8') : '').join('\n');
  if (IMAGE_WORDS.test(docs) && !assets.length) issues.push('Le brief ou les parcours parlent d\'images (photos, pochettes, portraits…) mais design/assets/ est vide : ajoute de vraies images de contenu avec getdesign assets add, sinon les propositions dessinent des initiales ou des visages en SVG.');

  return { ok: !issues.length, issues, tips, screens, byKind, byCircle, outside, apps: apps.length, concept: concept.filled, products, marketing: marketing.length, total: refs.length, keep: keep.length, assets: assets.length };
}

/** concept.md rempli ? (sections encore en _italique_ = vides) */
export function conceptState(dir) {
  const p = join(dir, 'concept.md');
  if (!existsSync(p)) return { exists: false, filled: false, missing: [] };
  const text = readFileSync(p, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  const sections = text.split(/^## /m).slice(1).map(b => { const [title, ...body] = b.split('\n'); return { title: title.trim(), body: body.filter(l => l.trim() && !/^>|^_.*_$/.test(l.trim())).join('\n').trim() }; });
  const empty = sections.filter(x => !x.body).map(x => x.title);
  const filled = sections.length ? empty.length < sections.length / 2 && !!sections.find(x => /id[ée]e/i.test(x.title))?.body : text.split('\n').filter(l => l.trim() && !/^#|^>/.test(l)).length >= 3;
  return { exists: true, filled, missing: empty };
}

/* ---------- Assets de contenu (photos, pochettes, illustrations réelles) ---------- */

const assetsPath = dir => join(dir, 'assets', 'assets.json');
const writeAssets = (dir, assets) => { mkdirSync(join(dir, 'assets'), { recursive: true }); writeFileSync(assetsPath(dir), JSON.stringify({ assets }, null, 2) + '\n'); };
const slug = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

/**
 * Ajoute une image de contenu dans design/assets/ (servie par le Studio en /design/assets/…).
 * @param {{role: string, name?: string, credit?: string, url?: string}} meta role : à quoi elle sert (ex : "photo récitateur : Mishary Alafasy")
 */
export async function addAsset(dir, source, { role, name, credit, url } = {}) {
  if (!role) throw new ImportError('invalid', 'Dis à quoi sert l\'image : --role "photo récitateur : Mishary Alafasy".');
  let buf, ext, origin = url || '';
  if (/^https?:\/\//i.test(source)) {
    const r = await download(source, { accept: 'image/avif,image/webp,image/png,image/jpeg,image/*' });
    buf = r.buffer; ext = sniffExt(buf, r.type, source); origin ||= source;
  } else {
    const p = resolve(source);
    if (!existsSync(p) || !statSync(p).isFile()) throw new ImportError('invalid', `Fichier introuvable : ${source}`);
    buf = readFileSync(p); ext = sniffExt(buf, 'local');
  }
  if (!ext) throw new ImportError('invalid', `Ce n'est pas une image lisible : ${source}`);
  const assets = listAssets(dir);
  let base = slug(name || role) || newId();
  for (let n = 2; assets.some(a => a.file === base + ext); n++) base = `${slug(name || role)}-${n}`;
  mkdirSync(join(dir, 'assets'), { recursive: true });
  writeFileSync(join(dir, 'assets', base + ext), buf);
  const asset = { id: base, file: base + ext, role: cleanText(role), ...(credit ? { credit: cleanText(credit) } : {}), ...(origin ? { url: origin } : {}), addedAt: new Date().toISOString() };
  writeAssets(dir, [...assets, asset]);
  return asset;
}

export function removeAsset(dir, id) {
  const assets = listAssets(dir);
  const a = assets.find(x => x.id === id || x.file === id);
  if (!a) throw new ImportError('not_found', `Asset introuvable : ${id}. Liste-les avec getdesign assets.`);
  writeAssets(dir, assets.filter(x => x !== a));
  const p = resolve(dir, 'assets', a.file);
  if (p.startsWith(resolve(dir, 'assets')) && existsSync(p)) rmSync(p, { force: true });
  return a;
}

