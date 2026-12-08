#!/usr/bin/env node
import { resolve } from 'node:path';
import { init } from '../lib/init.js';
import { startServer } from '../lib/server.js';
import { buildTokens } from '../lib/tokens.js';
import { compare } from '../lib/compare.js';
import { findDesignDir } from '../lib/context.js';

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

Clés API (variables d'environnement ou fichier .env à la racine) :
  ANTHROPIC_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY
`;

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--no-')) args[a.slice(5)] = false;
    else if (a.startsWith('--')) {
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) { args[a.slice(2)] = next; i++; }
      else args[a.slice(2)] = true;
    } else args._.push(a);
  }
  return args;
}

const [cmd, ...rest] = process.argv.slice(2);
const args = parseArgs(rest);

try {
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
        only, judge: args.judge !== false, images: args.images !== false,
        log: m => console.log(m),
      });
      console.log(`\nVersions écrites dans ${res.dir}`);
      break;
    }
    default:
      console.log(HELP);
  }
} catch (e) {
  console.error('✖ ' + (e.message || e));
  process.exit(1);
}
