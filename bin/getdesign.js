#!/usr/bin/env node
import { resolve } from 'node:path';
import { init } from '../lib/init.js';
import { startServer } from '../lib/server.js';
import { buildTokens } from '../lib/tokens.js';
import { compare } from '../lib/compare.js';
import { findDesignDir, loadEnv, readConfig } from '../lib/context.js';
import { importUrl, importFile, readRefs, updateRef, removeRef } from '../lib/importer.js';
import { checkProvider, DEFAULT_MODELS, PROVIDERS } from '../lib/models.js';

const HELP = `
getdesign : ton design system vit dans le repo, l'IA le respecte.

  getdesign init [dossier]        Crée /design + installe les skills Claude Code
  getdesign studio [--port 4321]  Lance le Studio local (rafraîchi en live)
  getdesign tokens                Génère design/build (CSS vars, thème Tailwind v4, JSON)
  getdesign compare "<demande>"   Envoie la même demande à Claude, GPT et Gemini,
                                  puis un juge fusionne le meilleur des trois
      --only claude,gemini        Limiter les modèles
      --no-judge                  Pas de fusion
      --no-images                 Ne pas envoyer les images du moodboard
      --label "Direction B"       Nom du dossier de version (sinon : début de la demande)
                                  Lance les comparaisons l'une après l'autre (quotas API)
  getdesign doctor                Vérifie les clés API et les modèles configurés
                                  (aucun token consommé)
      --live                      Envoie aussi une demande minuscule à chaque modèle
                                  (détecte un quota ou un crédit épuisé, coût : quelques tokens)
  getdesign import <url|fichier>… Ajoute des références au moodboard : image,
                                  titre et couleurs dominantes
      --capture / --no-capture    Forcer ou empêcher la capture d'écran de la page
                                  (par défaut : capture pour un site, image de
                                  partage pour Dribbble, Behance, Mobbin, Godly…)
      --url <lien>                Lien source d'une capture locale (Pinterest, Insta, X)
      --note "…"  --tags a,b      Note et tags de la référence
      --force                     Réimporter un lien déjà présent
  getdesign refs                  Liste les références du moodboard (id, titre, notes)
  getdesign refs set <id> --keep "…" --avoid "…" [--note "…"] [--tags a,b] [--title "…"]
                                  Remplit les notes d'une référence (début d'id accepté)
  getdesign refs remove <id>…     Retire des références (et leurs images)

Le Studio occupe son terminal tant qu'il tourne : lance-le dans un terminal à part,
pas avec « ! » dans Claude Code.

Clés API (variables d'environnement ou fichier .env à la racine) :
  ANTHROPIC_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY
`;

const BOOL_FLAGS = new Set(['capture', 'force', 'open', 'judge', 'images', 'help', 'live']);
function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--no-')) args[a.slice(5)] = false;
    else if (a.startsWith('--')) {
      const next = argv[i + 1];
      if (next && !next.startsWith('--') && !BOOL_FLAGS.has(a.slice(2))) { args[a.slice(2)] = next; i++; }
      else args[a.slice(2)] = true;
    } else args._.push(a);
  }
  return args;
}

const [cmd, ...rest] = process.argv.slice(2);
const args = parseArgs(rest);
const str = v => typeof v === 'string' ? v : undefined;
const FLAGS = {
  init: ['force'], studio: ['port', 'open'], dev: ['port', 'open'], tokens: [], doctor: ['live'],
  compare: ['only', 'judge', 'images', 'label'],
  import: ['capture', 'url', 'note', 'tags', 'force'],
  refs: ['keep', 'avoid', 'note', 'tags', 'title', 'url'], ref: ['keep', 'avoid', 'note', 'tags', 'title', 'url'],
};
// Une option inconnue était ignorée en silence (ex : compare --label avant qu'elle existe) : on le dit.
const unknown = FLAGS[cmd] ? Object.keys(args).filter(k => k !== '_' && k !== 'help' && !FLAGS[cmd].includes(k)) : [];
if (unknown.length) {
  console.error(`✖ Option inconnue pour « ${cmd} » : ${unknown.map(k => '--' + k).join(', ')}. Options possibles : ${FLAGS[cmd].map(k => ['judge', 'images', 'open'].includes(k) ? '--no-' + k : '--' + k).join(', ') || 'aucune'}.`);
  process.exit(1);
}

try {
  if (args.help || rest.includes('-h')) { console.log(HELP); process.exit(0); }
  switch (cmd) {
    case 'init':
      await init(resolve(args._[0] || '.'), { force: !!args.force });
      break;
    case 'studio':
    case 'dev': {
      const dir = findDesignDir(process.cwd());
      await startServer(dir, { port: Number(args.port) || 4321, open: args.open !== false });
      break;
    }
    case 'tokens': {
      const dir = findDesignDir(process.cwd());
      const out = await buildTokens(dir);
      console.log('Tokens générés :\n  ' + out.join('\n  '));
      break;
    }
    case 'compare': {
      const dir = findDesignDir(process.cwd());
      const task = args._.join(' ').trim();
      if (!task) throw new Error('Donne une demande, ex : getdesign compare "Hero de la landing page"');
      const only = typeof args.only === 'string' ? args.only.split(',').map(s => s.trim()) : undefined;
      const res = await compare(dir, task, {
        only, judge: args.judge !== false, images: args.images !== false, label: str(args.label),
        log: m => console.log(m),
      });
      console.log(`\nVersions écrites dans ${res.dir}`);
      break;
    }
    case 'doctor': {
      const dir = findDesignDir(process.cwd());
      loadEnv(dir);
      const models = { ...DEFAULT_MODELS, ...(readConfig(dir).models || {}) };
      console.log(`Vérification des clés et des modèles (design.config.json → models)${args.live ? ', avec une demande minuscule à chacun' : ''}…\n`);
      const res = await Promise.all(Object.keys(PROVIDERS).map(p => checkProvider(p, models[p], { live: !!args.live })));
      for (const r of res) console.log(`  ${r.ok ? '✓' : r.kind === 'missing_key' ? '–' : '✖'} ${PROVIDERS[r.provider].label.padEnd(7)} ${r.model.padEnd(24)} ${r.ok ? 'OK' : r.message}`);
      const ok = res.filter(r => r.ok).length;
      console.log(`\n${ok} modèle${ok > 1 ? 's' : ''} prêt${ok > 1 ? 's' : ''}. ${ok >= 2 ? 'La comparaison et la fusion sont possibles.' : ok === 1 ? 'Il en faut 2 pour la fusion.' : 'Ajoute au moins une clé dans .env.'}`);
      const judge = models.judge;
      if (!res.find(r => r.provider === judge)?.ok && ok) console.log(`⚠ Le juge (${judge}) n'est pas disponible : un autre modèle fera la fusion.`);
      if (!args.live && ok) console.log('Clés et modèles valides. Un quota ou un crédit épuisé ne se voit qu\'en générant : getdesign doctor --live (quelques tokens).');
      if (res.some(r => !r.ok && r.kind !== 'missing_key')) process.exitCode = 1;
      break;
    }
    case 'import': {
      const dir = findDesignDir(process.cwd());
      if (!args._.length) throw new Error('Donne au moins une URL ou un fichier, ex : getdesign import https://dribbble.com/shots/123 capture.png');
      const tags = typeof args.tags === 'string' ? args.tags.split(',').map(s => s.trim()).filter(Boolean) : undefined;
      const capture = args.capture === undefined ? 'auto' : args.capture !== false;
      const note = typeof args.note === 'string' ? args.note : undefined;
      let failed = 0;
      for (const item of args._) {
        try {
          const isUrl = /^https?:\/\//i.test(item);
          const { ref, warnings, duplicate } = isUrl
            ? await importUrl(dir, item, { capture, note, tags, force: !!args.force })
            : importFile(dir, item, { url: typeof args.url === 'string' ? args.url : undefined, note, tags });
          const colors = (ref.colors || []).map(c => c.hex).join(' ');
          console.log(`${duplicate ? '•' : '✓'} ${ref.title || item}${ref.image ? ` → moodboard/${ref.image}` : ''}${ref.via && !duplicate ? ` (${ref.via})` : ''}${colors ? `\n    ${colors}` : ''}`);
          for (const w of warnings) console.log(`    ⚠ ${w}`);
        } catch (e) {
          failed++;
          console.error(`✖ ${item}\n    ${e.message}`);
        }
      }
      if (failed) process.exitCode = 1;
      break;
    }
    case 'refs':
    case 'ref': {
      const dir = findDesignDir(process.cwd());
      const [action, ...ids] = args._;
      if (!action || action === 'list' || action === 'ls') {
        const refs = readRefs(dir).refs || [];
        if (!refs.length) { console.log('Moodboard vide. Ajoute des références avec getdesign import <url>.'); break; }
        for (const r of refs) {
          const tag = (r.tags || []).length ? `  [${r.tags.join(', ')}]` : '';
          const todo = !r.keep && !r.avoid ? '  (notes à remplir)' : '';
          console.log(`${r.id}  ${r.title || r.url || '(sans titre)'}${tag}${todo}${r.image ? `\n    moodboard/${r.image}` : ''}`);
        }
        console.log(`\n${refs.length} référence${refs.length > 1 ? 's' : ''}.`);
      } else if (action === 'set') {
        if (ids.length !== 1) throw new Error('Usage : getdesign refs set <id> --keep "…" --avoid "…" [--note "…"] [--tags a,b] [--title "…"]');
        const fields = { keep: str(args.keep), avoid: str(args.avoid), note: str(args.note), title: str(args.title), url: str(args.url) };
        if (typeof args.tags === 'string') fields.tags = args.tags.split(',').map(s => s.trim()).filter(Boolean);
        if (Object.values(fields).every(v => v === undefined)) throw new Error('Rien à modifier : donne --keep, --avoid, --note, --tags, --title ou --url.');
        const r = updateRef(dir, ids[0], fields);
        console.log(`✓ ${r.id}  ${r.title || r.url}`);
      } else if (['remove', 'rm', 'delete'].includes(action)) {
        if (!ids.length) throw new Error('Usage : getdesign refs remove <id>…');
        for (const id of ids) { const r = removeRef(dir, id); console.log(`✓ retirée : ${r.id}  ${r.title || r.url}`); }
      } else throw new Error(`Action inconnue : ${action}. Utilise getdesign refs, refs set ou refs remove.`);
      break;
    }
    default:
      console.log(HELP);
      if (cmd && cmd !== 'help' && !cmd.startsWith('-')) { console.error(`✖ Commande inconnue : ${cmd}`); process.exitCode = 1; }
  }
} catch (e) {
  console.error('✖ ' + (e.message || e));
  process.exit(1);
}
