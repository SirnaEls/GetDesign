import { cpSync, existsSync, readFileSync, writeFileSync, appendFileSync, mkdirSync, readdirSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildTokens } from './tokens.js';

const TPL = join(dirname(fileURLToPath(import.meta.url)), '..', 'template');
const MARK = '<!-- getdesign -->';

export async function init(root, { force = false } = {}) {
  mkdirSync(root, { recursive: true });
  const design = join(root, 'design');
  const created = [];

  if (existsSync(join(design, 'tokens.json')) && !force) {
    console.log('• design/ existe déjà : conservé (utilise --force pour réécrire les fichiers modèles manquants).');
  }
  // Copie sans écraser : on ne détruit jamais le travail existant.
  cpSync(join(TPL, 'design'), design, { recursive: true, force: false, errorOnExist: false });
  created.push('design/');

  // Skills Claude Code (mis à jour à chaque init : ce sont des fichiers du framework)
  const skillsDst = join(root, '.claude', 'skills');
  mkdirSync(skillsDst, { recursive: true });
  for (const s of readdirSync(join(TPL, 'skills'))) {
    cpSync(join(TPL, 'skills', s), join(skillsDst, s), { recursive: true, force: true });
    created.push(`.claude/skills/${s}/`);
  }

  // Bloc CLAUDE.md : dit à Claude où vit le design et quand charger les skills
  const claudeMd = join(root, 'CLAUDE.md');
  const snippet = readFileSync(join(TPL, 'CLAUDE.design.md'), 'utf8');
  const current = existsSync(claudeMd) ? readFileSync(claudeMd, 'utf8') : '';
  if (!current.includes(MARK)) {
    appendFileSync(claudeMd, (current && !current.endsWith('\n') ? '\n' : '') + (current ? '\n' : '') + snippet);
    created.push('CLAUDE.md (section Design)');
  }

  // .gitignore : clés API
  const gi = join(root, '.gitignore');
  const giText = existsSync(gi) ? readFileSync(gi, 'utf8') : '';
  if (!/^\.env$/m.test(giText)) appendFileSync(gi, (giText && !giText.endsWith('\n') ? '\n' : '') + '.env\n');

  // Script npm pratique
  const pkg = join(root, 'package.json');
  if (existsSync(pkg)) {
    try {
      const p = JSON.parse(readFileSync(pkg, 'utf8'));
      p.scripts ??= {};
      if (!p.scripts.design) { p.scripts.design = 'getdesign studio'; writeFileSync(pkg, JSON.stringify(p, null, 2) + '\n'); created.push('package.json (script "design")'); }
    } catch {}
  }

  await buildTokens(design);
  console.log('\n✓ getdesign installé dans ' + (relative(process.cwd(), root) || '.'));
  for (const c of created) console.log('  + ' + c);
  console.log(`
Prochaines étapes :
  1. Ajoute tes clés dans .env : ANTHROPIC_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY
  2. Lance le Studio :          getdesign studio
  3. Dans Claude Code :         "/design-brief" pour poser la vision, puis "/design-moodboard"
  4. Importe tes tokens dans l'app : design/build/tokens.css (ou tailwind.css pour Tailwind v4)
`);
}
