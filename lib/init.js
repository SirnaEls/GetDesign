import { cpSync, existsSync, readFileSync, writeFileSync, appendFileSync, mkdirSync, readdirSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildTokens } from './tokens.js';
import { installMcp } from './mcp.js';
import { addSkills } from './catalog.js';

const TPL = join(dirname(fileURLToPath(import.meta.url)), '..', 'template');
const MARK = '<!-- getdesign -->';

export async function init(root, { force = false, mobbin = false, skills = true } = {}) {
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

  // Skills de design publics (Anthropic, Impeccable, Emil Kowalski, GSAP…) en bibliothèque, lus au besoin.
  // Réseau requis ; un échec n'arrête pas l'installation. Dépôts mis en cache dans ~/.getdesign/vendor.
  if (skills && !process.env.GETDESIGN_OFFLINE) {
    try {
      console.log('• Récupération des skills de design publics (GitHub)…');
      const r = addSkills(root, ['all'], { update: false });
      created.push(`.claude/skills/design-savoir-faire/externes/ (${r.installed.length} skills publics${r.failed.length ? ` ; échecs : ${r.failed.map(x => x.id).join(', ')}` : ''})`);
    } catch (e) { console.log(`⚠ Skills externes : ${e.message} (réessaie : getdesign skills add all)`); }
  }

  // Bloc CLAUDE.md : dit à Claude où vit le design et quand charger les skills
  const claudeMd = join(root, 'CLAUDE.md');
  const snippet = readFileSync(join(TPL, 'CLAUDE.design.md'), 'utf8');
  const current = existsSync(claudeMd) ? readFileSync(claudeMd, 'utf8') : '';
  if (!current.includes(MARK)) {
    appendFileSync(claudeMd, (current && !current.endsWith('\n') ? '\n' : '') + (current ? '\n' : '') + snippet);
    created.push('CLAUDE.md (section Design)');
  } else {
    const next = replaceSection(current, snippet);
    if (next !== current) { writeFileSync(claudeMd, next); created.push('CLAUDE.md (section Design mise à jour)'); }
  }

  // Serveur MCP local : la banque de design et le contexte du projet, directement dans Claude Code
  try {
    const r = installMcp(root, { mobbin });
    created.push(`.mcp.json (getdesign : banque, fontes, icônes, images, couleurs${r.added.length ? ` ; ajoutés : ${r.added.join(', ')}` : ''})`);
    if (r.added.includes('mobbin')) created.push('Mobbin : plan Pro requis, connecte-toi avec /mcp dans Claude Code');
  } catch (e) { console.log(`⚠ .mcp.json : ${e.message}`); }

  // .gitignore : clés API
  const gi = join(root, '.gitignore');
  const giText = existsSync(gi) ? readFileSync(gi, 'utf8') : '';
  const ignore = ['.env', '.claude/skills/design-savoir-faire/externes/'].filter(l => !new RegExp(`^${l.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`, 'm').test(giText));
  if (ignore.length) appendFileSync(gi, (giText && !giText.endsWith('\n') ? '\n' : '') + ignore.join('\n') + '\n');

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
  1. ${hasKey(root) ? 'Clé Gemini : trouvée ✓' : 'Ajoute ta clé dans .env :  GEMINI_API_KEY'}
  2. Lance le Studio :          getdesign studio
  3. Dans Claude Code :         "/design-brief", puis "/design-concept", puis "/design-research"
                                (recherche autonome : sites et apps hors catégorie, scrapés dans la banque)
  4. Importe tes tokens dans l'app : design/build/tokens.css (ou tailwind.css pour Tailwind v4)
`);
}

/**
 * Remplace la section getdesign de CLAUDE.md par la version courante : de <!-- getdesign --> jusqu'à
 * <!-- /getdesign --> s'il existe, sinon jusqu'au prochain titre qui n'est pas celui de la section (ou la fin).
 */
export function replaceSection(text, snippet) {
  const start = text.indexOf(MARK);
  if (start < 0) return text;
  const END = '<!-- /getdesign -->';
  let end = text.indexOf(END, start);
  if (end >= 0) end += END.length;
  else {
    const after = text.slice(start + MARK.length);
    const firstHeading = after.match(/^##\s+Design\s*$/m);
    const from = firstHeading ? firstHeading.index + firstHeading[0].length : 0;
    const next = after.slice(from).search(/^#{1,6}\s/m);
    end = next >= 0 ? start + MARK.length + from + next : text.length;
  }
  const tail = text.slice(end).replace(/^\n+/, '');
  return text.slice(0, start) + snippet.trimEnd() + '\n' + (tail ? '\n' + tail : '');
}

const hasKey = root => !!process.env.GEMINI_API_KEY || ['.env', '.env.local'].some(f => { try { return /^\s*GEMINI_API_KEY\s*=\s*\S+/m.test(readFileSync(join(root, f), 'utf8')); } catch { return false; } });
