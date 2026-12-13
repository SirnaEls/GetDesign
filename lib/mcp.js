// Serveur MCP local (stdio, JSON-RPC 2.0, sans dépendance) : donne à Claude Code un accès direct à la
// banque de design partagée entre projets et au contexte design du projet courant.
//   getdesign mcp            lance le serveur (Claude Code le démarre tout seul via .mcp.json)
//   getdesign mcp install    écrit .mcp.json à la racine du projet
import { checkUx, uxBrief } from './ux.js';
import { archetypePack } from './archetype.js';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { findDesignDir, DOC_FILES } from './context.js';
import { auditResearch } from './research.js';
import { fontsSearch, iconsSearch, imagesSearch, colorCheck } from './knowhow.js';
import { readEnvFiles } from './env.js';
import { addMcp, MCP_DEFAULT } from './catalog.js';
import { searchApps, appToBank, appText } from './stores.js';
import { searchBank, findEntry, itemText, siteText, scrapeToBank, addItem, updateSite, useInProject, bankStats, entryImages, ITEM_TYPES, CIRCLES } from './bank.js';

const VERSION = '0.14.0';
const str = (d) => ({ type: 'string', description: d });
const arr = (d) => ({ type: 'array', items: { type: 'string' }, description: d });

export const TOOLS = [
  { name: 'design_context', description: 'Contexte design du projet courant (concept, brief, UX : jobs, contextes d\'usage, flux testables, vision, parcours, cahier des charges, règles), état de la recherche, puis le noyau de méthode et le pack de l\'archétype ACTIF seulement (tokens visuels, motion, interdits, primitifs codés) et les moments signature. À lire avant toute recherche de références et avant tout écran.',
    inputSchema: { type: 'object', properties: { dir: str('Dossier du projet (par défaut : celui où Claude Code tourne)') } } },
  { name: 'bank_search', description: 'Cherche dans la banque de design partagée entre projets : sites scrapés et éléments extraits (composants, mises en page, mouvements, typos, palettes, matières, principes). Cherche par qualité ou ambiance (« silence typographie monumentale », « scroll lent révélation »), pas par catégorie de produit.',
    inputSchema: { type: 'object', properties: { query: str('Mots-clés : qualités, ambiance, type d\'élément'), type: { type: 'string', enum: ITEM_TYPES }, circle: { type: 'string', enum: Object.keys(CIRCLES) }, limit: { type: 'number' } }, required: ['query'] } },
  { name: 'bank_get', description: 'Détail d\'un site ou d\'un élément de la banque, avec ses captures (images) pour les regarder vraiment.',
    inputSchema: { type: 'object', properties: { id: str('Id de site ou d\'élément (début d\'id accepté)'), images: { type: 'boolean', description: 'Joindre les captures (défaut : oui)' } }, required: ['id'] } },
  { name: 'bank_scrape', description: 'Ouvre une page dans un Chrome headless, la parcourt comme un visiteur et range dans la banque : captures (héros desktop et mobile, chaque section), typographie rendue et échelle, couleurs pondérées, rayons, espacements, transitions et animations (durées, courbes), bibliothèques (GSAP, Lenis, Three.js, Lottie…), effets. Renvoie la fiche et le héros.',
    inputSchema: { type: 'object', properties: { url: str('Page à scraper'), why: str('Pourquoi cette référence sert le concept du projet'), circle: { type: 'string', enum: Object.keys(CIRCLES) }, tags: arr('Tags'), mood: arr('Ambiance (calme, monumental, tactile…)'), source: str('Où tu l\'as trouvée (awwwards, godly, mobbin…)'), force: { type: 'boolean' } }, required: ['url', 'why'] } },
  { name: 'apps_search', description: 'Cherche des apps publiées sur l\'App Store (API publique, sans clé) et Google Play : note, nombre d\'avis, catégorie, captures d\'écran. C\'est la barre de niveau produit : les meilleures apps de la catégorie ET des catégories voisines (ex. pour une app d\'écoute du Coran : Apple Music, Spotify, Endel, Calm, Pocket Casts, Audible, en plus des apps coraniques).',
    inputSchema: { type: 'object', properties: { query: str('Terme de recherche du store (nom d\'app ou catégorie : « music player », « meditation », « recipes »)'), store: { type: 'string', enum: ['apple', 'play', 'all'] }, country: str('Code pays du store (fr par défaut)'), limit: { type: 'number' } }, required: ['query'] } },
  { name: 'apps_add', description: 'Range une app dans la banque avec ses écrans réels (captures du store en pleine taille) et renvoie les premières captures pour les regarder. Avec use, copie 3 écrans dans le moodboard du projet (kind screen, cercle produit) : ils deviennent références de niveau pour le rendu et la critique.',
    inputSchema: { type: 'object', properties: { app: str('apple:<id>, play:<package> ou URL de la fiche'), why: str('Ce que cette app fait mieux que les autres (navigation, lecteur, matière, transitions…)'), circle: { type: 'string', enum: Object.keys(CIRCLES) }, use: { type: 'boolean' }, screen: str('Écran du parcours concerné'), dir: str('Dossier du projet') }, required: ['app', 'why'] } },
  { name: 'bank_add_item', description: 'Range dans la banque un élément extrait d\'un site scrapé : quoi + mesures, pourquoi ça marche, comment le transposer sans copier. Ne range que l\'exceptionnel.',
    inputSchema: { type: 'object', properties: { site: str('Id du site'), type: { type: 'string', enum: ITEM_TYPES }, name: str('Nom court'), spec: str('Quoi + mesures (tailles, espacements, durées, courbes, couleurs)'), why: str('Pourquoi ça marche'), transpose: str('Comment le reprendre ailleurs (principe, pas code)'), shot: str('Capture du site qui le montre (ex : section-03.jpg)'), tags: arr('Tags'), mood: arr('Ambiance'), screens: arr('Types d\'écran où il sert'), score: { type: 'number', description: '1 à 5' } }, required: ['site', 'type', 'name', 'spec', 'why', 'transpose'] } },
  { name: 'bank_rate_site', description: 'Note un site (1 à 5), le rejette (verdict reject : il ne sera plus proposé ni rescrapé) ou complète pourquoi / tags / ambiance / cercle.',
    inputSchema: { type: 'object', properties: { id: str('Id du site'), verdict: { type: 'string', enum: ['keep', 'reject'] }, score: { type: 'number' }, why: str('Pourquoi'), tags: arr('Tags'), mood: arr('Ambiance'), circle: { type: 'string', enum: Object.keys(CIRCLES) } }, required: ['id'] } },
  { name: 'bank_use', description: 'Copie des éléments ou sites de la banque dans le moodboard du projet courant (image + pattern mesuré), pour que les propositions s\'en servent.',
    inputSchema: { type: 'object', properties: { ids: arr('Ids d\'éléments ou de sites'), screen: str('Écran du parcours concerné'), dir: str('Dossier du projet') }, required: ['ids'] } },
  { name: 'bank_stats', description: 'Taille et contenu de la banque (sites, éléments par type, par cercle).', inputSchema: { type: 'object', properties: {} } },
  { name: 'fonts_search', description: 'Cherche de vraies fontes web dans le catalogue Google Fonts (sans clé) : catégorie, écriture (arabic, hebrew…), axes variables (wght, wdth, opsz…), mots du nom ou du classement. Renvoie axes, graisses, écritures et la balise <link> exacte. À utiliser avant de choisir une typo au lieu de prendre une fonte par habitude.',
    inputSchema: { type: 'object', properties: { query: str('Mots du nom ou du style (ex : « grotesk », « garamond », « slab »)'), category: { type: 'string', enum: ['serif', 'sans', 'display', 'handwriting', 'mono'] }, script: str('Écriture requise : arabic, hebrew, cyrillic, greek, japanese…'), variable: { type: 'boolean', description: 'Seulement les fontes variables' }, axis: arr('Axes requis (ex : ["opsz"], ["wdth"])'), fresh: { type: 'boolean', description: 'Écarte les fontes les plus vues (Inter, Roboto, Poppins… et le top 60)' }, limit: { type: 'number' } } } },
  { name: 'icons_search', description: 'Cherche des icônes SVG réelles (Iconify, 200 000 icônes, sans clé), groupées par jeu, et renvoie le SVG des premières. Remplace les emojis et les pictos inventés ; garde un seul jeu par écran.',
    inputSchema: { type: 'object', properties: { query: str('Mot anglais (play, bookmark, moon, compass…)'), prefix: str('Jeu imposé (ex : ph, lucide, tabler, material-symbols-light, iconoir, mingcute)'), limit: { type: 'number' }, svg: { type: 'number', description: 'Nombre de SVG à renvoyer (défaut 6)' } }, required: ['query'] } },
  { name: 'images_search', description: 'Cherche des photos libres de droits pour une maquette quand le projet n\'a pas d\'images : Unsplash si UNSPLASH_ACCESS_KEY est dans .env, sinon Openverse (sans clé). Renvoie URL, taille, auteur et licence.',
    inputSchema: { type: 'object', properties: { query: str('Sujet, lumière, matière, cadrage (en anglais de préférence)'), orientation: { type: 'string', enum: ['portrait', 'landscape', 'square'] }, limit: { type: 'number' }, dir: str('Dossier du projet (pour lire sa clé Unsplash)') }, required: ['query'] } },
  { name: 'color_check', description: 'Calcul couleur local : contraste WCAG et APCA de paires texte/fond, rampe OKLCH 50…950 d\'une couleur, pendant sombre proposé. À utiliser pour vérifier une palette plutôt qu\'à l\'œil.',
    inputSchema: { type: 'object', properties: { pairs: arr('Paires « texte sur fond » (ex : "#1c1917 sur #f5efe6", "oklch(90% 0.02 80) sur #14110f")'), ramp: str('Couleur de base pour une rampe'), dark: arr('Couleurs dont il faut un pendant sombre') } } },
];

const designDirOf = d => d ? (existsSync(join(resolve(d), 'design')) ? join(resolve(d), 'design') : resolve(d)) : findDesignDir(process.cwd());
const text = t => ({ type: 'text', text: t });

export async function callTool(name, a = {}) {
  switch (name) {
    case 'design_context': {
      const dir = designDirOf(a.dir);
      if (!dir || !existsSync(dir)) return [text('Aucun dossier design/ trouvé. Lance getdesign init dans le projet.')];
      const docs = DOC_FILES
        .map(d => [d.title, existsSync(join(dir, d.file)) ? readFileSync(join(dir, d.file), 'utf8').trim() : '']).filter(([, c]) => c);
      let audit = '';
      try { const r = auditResearch(dir); audit = `\n\n## État de la recherche\n${r.ok ? '✓ suffisante' : r.issues.map(x => `- ${x}`).join('\n')}${r.tips.length ? `\nConseils :\n${r.tips.map(x => `- ${x}`).join('\n')}` : ''}`; } catch {}
      const pk = archetypePack(dir);
      let ux = '';
      try { const r = checkUx(dir); ux = `\n\n## UX testable (ux.json)\n${uxBrief(dir) || 'Vide.'}${r.ok ? '' : `\nÀ poser avant de dessiner (/design-ux) :\n${r.problems.map(x => `- ${x}`).join('\n')}`}`; } catch {}
      return [text(`Projet : ${dirname(dir)}\n\n${docs.map(([t, c]) => `## ${t}\n\n${c}`).join('\n\n---\n\n')}${ux}${audit}\n\n---\n\n${pk.text}`)];
    }
    case 'bank_search': {
      const r = searchBank(a.query || '', { type: a.type, circle: a.circle, limit: Number(a.limit) || 12 });
      if (!r.length) return [text(`Rien dans la banque pour « ${a.query} ». ${bankStats().sites ? '' : 'La banque est vide : '}cherche sur le web et scrape avec bank_scrape.`)];
      return [text(r.map(x => x.kind === 'item' ? itemText(x.entry, x.site) : siteText(x.entry)).join('\n\n'))];
    }
    case 'bank_get': {
      const { kind, entry } = findEntry(a.id);
      const out = [text(kind === 'item' ? itemText(entry) : siteText(entry, { full: true }))];
      if (a.images !== false) for (const img of entryImages(kind, entry)) out.push({ type: 'image', data: img.data, mimeType: img.mime });
      return out;
    }
    case 'bank_scrape': {
      const { site, cached } = await scrapeToBank(a.url, { why: a.why, circle: a.circle, tags: a.tags, mood: a.mood, source: a.source, force: !!a.force });
      const out = [text(`${cached ? 'Déjà dans la banque' : 'Scrapé'} : ${siteText(site, { full: true })}\n\nRegarde les captures, rejette le site s'il n'est pas exceptionnel (bank_rate_site verdict reject), sinon extrais 1 à 4 éléments (bank_add_item).`)];
      for (const img of entryImages('site', site, { max: 2 })) out.push({ type: 'image', data: img.data, mimeType: img.mime });
      return out;
    }
    case 'apps_search': {
      const r = await searchApps(a.query || '', { store: a.store || 'apple', country: a.country || 'fr', limit: Number(a.limit) || 8 });
      return [text(r.length ? r.map(appText).join('\n\n') + '\n\nGarde les 4 à 8 meilleures pour leurs ÉCRANS (pas leur note seule) avec apps_add.' : 'Aucune app trouvée.')];
    }
    case 'apps_add': {
      const site = await appToBank(a.app, { why: a.why, circle: a.circle || 'produit' });
      let used = [];
      if (a.use) { const dir = designDirOf(a.dir); if (dir && existsSync(dir)) for (const s of site.shots.slice(0, 3)) used.push(...useInProject(dir, [site.id], { screen: a.screen, shot: s.file })); }
      const out = [text(`Rangée : ${siteText(site)}${used.length ? `\n${used.length} écran(s) copié(s) dans le moodboard.` : ''}\n\nRegarde les écrans : note ce qui fait « produit de haut niveau » (navigation, lecteur, matière, couleur, densité) et range-le avec bank_add_item (site ${site.id}, shot screen-0N).`)];
      for (const img of entryImages('site', site, { max: 3 })) out.push({ type: 'image', data: img.data, mimeType: img.mime });
      return out;
    }
    case 'bank_add_item': {
      const { item, warnings } = addItem(a);
      return [text(`Ajouté : ${itemText(item)}${warnings.length ? `\n⚠ ${warnings.join('\n⚠ ')}` : ''}`)];
    }
    case 'bank_rate_site': {
      const s = updateSite(a.id, a);
      return [text(siteText(s))];
    }
    case 'bank_use': {
      const dir = designDirOf(a.dir);
      if (!dir || !existsSync(dir)) return [text('Aucun dossier design/ trouvé.')];
      const refs = useInProject(dir, a.ids || [], { screen: a.screen });
      return [text(refs.length ? `${refs.length} référence(s) ajoutée(s) au moodboard : ${refs.map(r => `${r.id} (${r.title})`).join(', ')}` : 'Déjà dans le moodboard.')];
    }
    case 'bank_stats': {
      const s = bankStats();
      return [text(`Banque : ${s.home}\n${s.sites} sites (${s.kept} gardés), ${s.items} éléments\nPar type : ${JSON.stringify(s.byType)}\nPar cercle : ${JSON.stringify(s.byCircle)}`)];
    }
    case 'fonts_search': return [text(await fontsSearch(a))];
    case 'icons_search': return [text(await iconsSearch(a))];
    case 'color_check': return [text(colorCheck(a))];
    case 'images_search': {
      const dir = designDirOf(a.dir);
      const key = process.env.UNSPLASH_ACCESS_KEY || (dir && existsSync(dir) ? readEnvFiles(dir).UNSPLASH_ACCESS_KEY : '');
      return [text(await imagesSearch({ ...a, key }))];
    }
    default: throw new Error(`Outil inconnu : ${name}`);
  }
}

/** Boucle JSON-RPC sur stdin/stdout. Rien d'autre ne doit écrire sur stdout. */
export function serveMcp({ input = process.stdin, output = process.stdout } = {}) {
  const write = m => output.write(JSON.stringify(m) + '\n');
  console.log = console.error;
  const rl = createInterface({ input });
  rl.on('line', async line => {
    let msg; try { msg = JSON.parse(line); } catch { return; }
    const { id, method, params = {} } = msg;
    const reply = result => id !== undefined && write({ jsonrpc: '2.0', id, result });
    const fail = (code, message) => id !== undefined && write({ jsonrpc: '2.0', id, error: { code, message } });
    try {
      if (method === 'initialize') return reply({ protocolVersion: params.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'getdesign', version: VERSION },
        instructions: 'Banque de design getdesign : sites et éléments d\'UI exceptionnels, scrapés et mesurés, partagés entre projets. Cherche d\'abord dans la banque (bank_search), puis sur le web ; scrape ce qui est vraiment au-dessus du lot (bank_scrape), extrais-en les éléments (bank_add_item) et copie-les dans le projet (bank_use). Pour le niveau produit : apps_search puis apps_add (écrans réels des meilleures apps publiées). Pour le rendu : fonts_search (vraies fontes), icons_search (vraies icônes SVG), images_search (photos libres), color_check (contrastes, rampes OKLCH, sombre).' });
      if (method === 'ping') return reply({});
      if (method === 'tools/list') return reply({ tools: TOOLS });
      if (method === 'tools/call') {
        try { return reply({ content: await callTool(params.name, params.arguments || {}) }); }
        catch (e) { return reply({ content: [text(`Erreur : ${e.message}`)], isError: true }); }
      }
      if (method?.startsWith('notifications/')) return;
      fail(-32601, `Méthode inconnue : ${method}`);
    } catch (e) { fail(-32603, e.message); }
  });
  return new Promise(res => rl.on('close', res));
}

/**
 * Ajoute le serveur getdesign au .mcp.json du projet, plus les serveurs externes par défaut s'ils manquent
 * (Playwright, Chrome DevTools, Context7 ; jamais écrasés) et Mobbin si demandé. Catalogue : lib/catalog.js.
 */
export function installMcp(root, { externals = true, mobbin = false } = {}) {
  const p = join(root, '.mcp.json');
  let cur = {};
  if (existsSync(p)) { try { cur = JSON.parse(readFileSync(p, 'utf8')); } catch { throw new Error(`.mcp.json illisible : ${p}`); } }
  cur.mcpServers ??= {};
  const already = cur.mcpServers.getdesign;
  cur.mcpServers.getdesign = { command: 'getdesign', args: ['mcp'] };
  writeFileSync(p, JSON.stringify(cur, null, 2) + '\n');
  const { added } = addMcp(root, [...(externals ? MCP_DEFAULT : []), ...(mobbin ? ['mobbin'] : [])]);
  return { path: p, updated: !!already, added };
}
