// Serveur MCP local (stdio, JSON-RPC 2.0, sans dépendance) : donne à Claude Code un accès direct à la
// banque de design partagée entre projets et au contexte design du projet courant.
//   getdesign mcp            lance le serveur (Claude Code le démarre tout seul via .mcp.json)
//   getdesign mcp install    écrit .mcp.json à la racine du projet
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { findDesignDir, DOC_FILES } from './context.js';
import { auditResearch } from './research.js';
import { searchBank, findEntry, itemText, siteText, scrapeToBank, addItem, updateSite, useInProject, bankStats, entryImages, ITEM_TYPES, CIRCLES } from './bank.js';

const VERSION = '0.8.0';
const str = (d) => ({ type: 'string', description: d });
const arr = (d) => ({ type: 'array', items: { type: 'string' }, description: d });

export const TOOLS = [
  { name: 'design_context', description: 'Contexte design du projet courant (concept, brief, vision, parcours, cahier des charges, règles) et état de la recherche. À lire avant toute recherche de références.',
    inputSchema: { type: 'object', properties: { dir: str('Dossier du projet (par défaut : celui où Claude Code tourne)') } } },
  { name: 'bank_search', description: 'Cherche dans la banque de design partagée entre projets : sites scrapés et éléments extraits (composants, mises en page, mouvements, typos, palettes, matières, principes). Cherche par qualité ou ambiance (« silence typographie monumentale », « scroll lent révélation »), pas par catégorie de produit.',
    inputSchema: { type: 'object', properties: { query: str('Mots-clés : qualités, ambiance, type d\'élément'), type: { type: 'string', enum: ITEM_TYPES }, circle: { type: 'string', enum: Object.keys(CIRCLES) }, limit: { type: 'number' } }, required: ['query'] } },
  { name: 'bank_get', description: 'Détail d\'un site ou d\'un élément de la banque, avec ses captures (images) pour les regarder vraiment.',
    inputSchema: { type: 'object', properties: { id: str('Id de site ou d\'élément (début d\'id accepté)'), images: { type: 'boolean', description: 'Joindre les captures (défaut : oui)' } }, required: ['id'] } },
  { name: 'bank_scrape', description: 'Ouvre une page dans un Chrome headless, la parcourt comme un visiteur et range dans la banque : captures (héros desktop et mobile, chaque section), typographie rendue et échelle, couleurs pondérées, rayons, espacements, transitions et animations (durées, courbes), bibliothèques (GSAP, Lenis, Three.js, Lottie…), effets. Renvoie la fiche et le héros.',
    inputSchema: { type: 'object', properties: { url: str('Page à scraper'), why: str('Pourquoi cette référence sert le concept du projet'), circle: { type: 'string', enum: Object.keys(CIRCLES) }, tags: arr('Tags'), mood: arr('Ambiance (calme, monumental, tactile…)'), source: str('Où tu l\'as trouvée (awwwards, godly, mobbin…)'), force: { type: 'boolean' } }, required: ['url', 'why'] } },
  { name: 'bank_add_item', description: 'Range dans la banque un élément extrait d\'un site scrapé : quoi + mesures, pourquoi ça marche, comment le transposer sans copier. Ne range que l\'exceptionnel.',
    inputSchema: { type: 'object', properties: { site: str('Id du site'), type: { type: 'string', enum: ITEM_TYPES }, name: str('Nom court'), spec: str('Quoi + mesures (tailles, espacements, durées, courbes, couleurs)'), why: str('Pourquoi ça marche'), transpose: str('Comment le reprendre ailleurs (principe, pas code)'), shot: str('Capture du site qui le montre (ex : section-03.jpg)'), tags: arr('Tags'), mood: arr('Ambiance'), screens: arr('Types d\'écran où il sert'), score: { type: 'number', description: '1 à 5' } }, required: ['site', 'type', 'name', 'spec', 'why', 'transpose'] } },
  { name: 'bank_rate_site', description: 'Note un site (1 à 5), le rejette (verdict reject : il ne sera plus proposé ni rescrapé) ou complète pourquoi / tags / ambiance / cercle.',
    inputSchema: { type: 'object', properties: { id: str('Id du site'), verdict: { type: 'string', enum: ['keep', 'reject'] }, score: { type: 'number' }, why: str('Pourquoi'), tags: arr('Tags'), mood: arr('Ambiance'), circle: { type: 'string', enum: Object.keys(CIRCLES) } }, required: ['id'] } },
  { name: 'bank_use', description: 'Copie des éléments ou sites de la banque dans le moodboard du projet courant (image + pattern mesuré), pour que les propositions s\'en servent.',
    inputSchema: { type: 'object', properties: { ids: arr('Ids d\'éléments ou de sites'), screen: str('Écran du parcours concerné'), dir: str('Dossier du projet') }, required: ['ids'] } },
  { name: 'bank_stats', description: 'Taille et contenu de la banque (sites, éléments par type, par cercle).', inputSchema: { type: 'object', properties: {} } },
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
      return [text(`Projet : ${dirname(dir)}\n\n${docs.map(([t, c]) => `## ${t}\n\n${c}`).join('\n\n---\n\n')}${audit}`)];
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
        instructions: 'Banque de design getdesign : sites et éléments d\'UI exceptionnels, scrapés et mesurés, partagés entre projets. Cherche d\'abord dans la banque (bank_search), puis sur le web ; scrape ce qui est vraiment au-dessus du lot (bank_scrape), extrais-en les éléments (bank_add_item) et copie-les dans le projet (bank_use).' });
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

/** Ajoute le serveur getdesign au .mcp.json du projet (sans toucher aux autres serveurs). */
export function installMcp(root) {
  const p = join(root, '.mcp.json');
  let cur = {};
  if (existsSync(p)) { try { cur = JSON.parse(readFileSync(p, 'utf8')); } catch { throw new Error(`.mcp.json illisible : ${p}`); } }
  cur.mcpServers ??= {};
  const already = cur.mcpServers.getdesign;
  cur.mcpServers.getdesign = { command: 'getdesign', args: ['mcp'] };
  writeFileSync(p, JSON.stringify(cur, null, 2) + '\n');
  return { path: p, updated: !!already };
}
