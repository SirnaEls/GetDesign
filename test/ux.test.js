// Couche UX : jobs, contextes d'usage → seuils, flux à budget de gestes, joués dans le rendu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tempDesign } from './helpers.js';
import { findBrowser } from '../lib/importer.js';
import { checkFile } from '../lib/check.js';
import { rulesFor, addJob, addContexte, addEcran, addFlux, checkUx, readUx, uxBrief, parseEtape, removeUx, formatUx } from '../lib/ux.js';
import { projectStatus } from '../lib/status.js';
import { belowBar } from '../lib/critic.js';

const CLI = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'getdesign.js');
const noBrowser = !findBrowser() && 'pas de navigateur';

const UXMD = `# UX\n\n## Les personnes\nUne personne qui révise en voiture sur le trajet du travail, 40 minutes par jour, téléphone sur un support.\n\n## Les jobs\nQuand je reprends la route, je veux reprendre ma révision là où je l'ai laissée, sans toucher plus d'une fois l'écran.\n\n## Les contextes d'usage\nEn conduite : mains sur le volant, yeux sur la route, attention partielle. Aucun texte à lire, aucune saisie.\n`;

function fill(dir) {
  writeFileSync(join(dir, 'ux.md'), UXMD);
  addJob(dir, { id: 'reprendre', qui: 'conducteur', quand: 'je reprends la route', veux: 'reprendre ma révision là où je l\'ai laissée', pour: 'ne pas perdre le fil sans quitter la route des yeux', priorite: 1 });
  addContexte(dir, { nom: 'En conduite', id: 'voiture', mains: 'occupées', yeux: 'occupés', attention: 'partielle', activer: '#voiture' });
  addEcran(dir, { nom: 'Voiture', voir: 'la sourate en cours', action: 'Reprendre' });
  return addFlux(dir, { nom: 'Reprendre en conduite', job: 'reprendre', contexte: 'voiture', etapes: ['Voiture > Reprendre'], budget: 1, succes: 'En lecture', critere: 'en conduite, reprendre l\'écoute en 1 geste, sans lire' });
}

test('ux : les contraintes d\'un contexte donnent des seuils mesurés, surchargeables', () => {
  const car = rulesFor({ mains: 'occupées', yeux: 'occupés' });
  assert.equal(car.cibleMin, 60);
  assert.equal(car.texteMin, 20);
  assert.equal(car.saisie, false);
  assert.equal(car.actionsMax, 4);
  const metro = rulesFor({ mains: 'une seule', environnement: 'en mouvement, dans le métro' });
  assert.equal(metro.pouce, true);
  assert.equal(metro.cibleMin, 52);
  assert.equal(rulesFor({ mains: 'occupées', regles: { cibleMin: 72, saisie: false } }).cibleMin, 72);
  assert.equal(rulesFor({}).cibleMin, 44, 'sans contexte : la HIG');
  assert.equal(rulesFor({ environnement: 'la nuit' }).theme, 'sombre');
});

test('ux : un job ne parle pas d\'interface, un flux a un job, un budget, un succès et un critère', () => {
  const dir = tempDesign();
  assert.throws(() => addJob(dir, { quand: 'je me lève', veux: 'ouvrir l\'app et voir l\'écran d\'accueil', pour: 'savoir quoi faire' }), /interface/);
  assert.throws(() => addJob(dir, { veux: 'réviser' }), /quand/);
  assert.throws(() => addContexte(dir, { nom: 'Partout' }), /aucune contrainte/);
  addJob(dir, { id: 'reviser', quand: 'j\'ai 5 minutes', veux: 'réviser la dernière sourate', pour: 'la garder en mémoire' });
  assert.throws(() => addFlux(dir, { nom: 'X', job: 'inconnu', etapes: ['A'], budget: 1, succes: 'ok', critere: 'c' }), /inconnu/);
  assert.throws(() => addFlux(dir, { nom: 'X', job: 'reviser', etapes: ['A', 'B', 'C'], budget: 2, succes: 'ok', critere: 'c' }), /dépasse déjà le budget/);
  assert.throws(() => addFlux(dir, { nom: 'X', job: 'reviser', etapes: ['A'] }), /budget vide[\s\S]*succès vide[\s\S]*critère vide/);
  assert.deepEqual(parseEtape('Accueil > Reprendre'), { ecran: 'Accueil', cible: 'Reprendre' });
  assert.deepEqual(parseEtape('[data-go=lecteur]'), { cible: '[data-go=lecteur]' });
});

test('ux check : refuse de dessiner sans ux.md, sans job ni flux ; le job prioritaire doit être joué', () => {
  const dir = tempDesign();
  let r = checkUx(dir);
  assert.equal(r.ok, false);
  assert.ok(r.problems.some(p => /ux\.md vide/.test(p)) && r.problems.some(p => /aucun job/.test(p)) && r.problems.some(p => /aucun flux/.test(p)));
  writeFileSync(join(dir, 'ux.md'), UXMD);
  addJob(dir, { id: 'reprendre', quand: 'je reprends la route', veux: 'reprendre ma révision', pour: 'ne pas perdre le fil', priorite: 1 });
  addJob(dir, { id: 'chercher', quand: 'je prépare ma séance', veux: 'retrouver une sourate', pour: 'choisir ce que je révise' });
  r = checkUx(dir);
  assert.ok(r.problems.some(p => /aucun flux/.test(p)));
  fill(dir);
  r = checkUx(dir);
  assert.equal(r.ok, true, r.problems.join('\n'));
  assert.match(formatUx(r), /Reprendre en conduite[\s\S]*budget 1/);
  const brief = uxBrief(dir);
  assert.match(brief, /prioritaire/);
  assert.match(brief, /cibles ≥ 60 px/);
  assert.equal(removeUx(dir, 'flux', 'reprendre-en-conduite'), 1);
  assert.ok(checkUx(dir).problems.some(p => /job prioritaire « reprendre » sans flux/.test(p)));
});

test('ux : status met le travail UX en tête tant qu\'il manque ; la critique qui ne sert pas les besoins est sous le seuil', () => {
  const dir = tempDesign();
  const s = projectStatus(dir);
  assert.match(s.todo[0], /Travail UX à poser/);
  assert.equal(s.ux.ok, false);
  assert.equal(belowBar({ banal: 1, premium: 9, sert_les_besoins: false }), true);
  assert.equal(belowBar({ banal: 1, premium: 9, sert_les_besoins: true }), false);
});

const CAR_OK = `<!doctype html><html lang="fr"><meta name="viewport" content="width=device-width"><style>
body { margin: 0; font: 22px system-ui; background: #111; color: #fff; }
[data-screen] { display: none; min-height: 100vh; padding: 24px; box-sizing: border-box; }
[data-screen].on { display: block; }
button { font: inherit; min-width: 96px; min-height: 96px; background: #fff; color: #111; border: 0; border-radius: 48px; }
.small { font-size: 13px; min-width: 30px; min-height: 30px; }
</style>
<section data-screen="accueil" class="on"><h1>Révisions</h1><input placeholder="Chercher une sourate"><button class="small" onclick="go('voiture')">Mode voiture</button>
<p>Dernière révision : Al-Mulk</p><button onclick="go('voiture')">Ouvrir</button></section>
<section data-screen="voiture"><p>Al-Mulk</p><button id="rep" onclick="this.textContent='En lecture'">Reprendre</button></section>
<script>
function go(s) { document.querySelectorAll('[data-screen]').forEach(e => e.classList.toggle('on', e.dataset.screen === s)); }
function route() { if (location.hash === '#voiture') go('voiture'); }
route(); addEventListener('hashchange', route);
</script></html>`;

test('ux jouer : le flux en conduite passe en 1 geste avec une cible de 96 px', { skip: noBrowser, timeout: 120_000 }, async () => {
  const dir = tempDesign();
  fill(dir);
  const root = dirname(dir);
  writeFileSync(join(root, 'car.html'), CAR_OK);
  const r = await checkFile(join(root, 'car.html'), { design: dir, app: false, ux: readUx(dir) });
  assert.equal(r.info.ux.length, 1);
  const run = r.info.ux[0];
  assert.equal(run.gestes, 1);
  assert.equal(run.succes, true);
  assert.equal(run.ok, true, JSON.stringify(r.problems, null, 2));
});

test('ux jouer : petite cible, saisie et texte trop petit en conduite sont des erreurs', { skip: noBrowser, timeout: 120_000 }, async () => {
  const dir = tempDesign();
  writeFileSync(join(dir, 'ux.md'), UXMD);
  addJob(dir, { id: 'reprendre', quand: 'je reprends la route', veux: 'reprendre ma révision', pour: 'ne pas perdre le fil', priorite: 1 });
  addContexte(dir, { nom: 'En conduite', id: 'voiture', mains: 'occupées', yeux: 'occupés' });
  // Sans raccourci : il faut passer par l'accueil (champ de recherche, petit bouton) puis reprendre.
  addFlux(dir, { nom: 'Reprendre en conduite', job: 'reprendre', contexte: 'voiture', etapes: ['Accueil > Mode voiture', 'Voiture > Reprendre'], budget: 2, succes: 'En lecture', critere: 'en conduite, reprendre en 2 gestes au plus' });
  addFlux(dir, { nom: 'Reprendre vite', job: 'reprendre', contexte: 'voiture', etapes: ['Ouvrir', 'Reprendre'], budget: 2, succes: '#nulle-part', critere: 'succès introuvable' });
  const root = dirname(dir);
  writeFileSync(join(root, 'car.html'), CAR_OK);
  const r = await checkFile(join(root, 'car.html'), { design: dir, app: false, ux: readUx(dir) });
  const codes = r.problems.filter(p => p.level === 'erreur').map(p => p.code);
  assert.ok(codes.includes('ux-cible'), 'Mode voiture fait 30 px');
  assert.ok(codes.includes('ux-saisie'), 'champ de recherche visible en conduite');
  assert.ok(codes.includes('ux-texte'), 'texte de 13 px');
  assert.ok(codes.includes('ux-succes'), 'succès #nulle-part');
  assert.equal(r.info.ux[0].gestes, 2);
  assert.equal(r.info.ux[0].ok, false);
});

test('CLI : getdesign ux job/contexte/flux add puis ux jouer (code 0 si les flux passent)', { skip: noBrowser, timeout: 120_000 }, () => {
  const dir = tempDesign();
  const root = dirname(dir);
  writeFileSync(join(dir, 'ux.md'), UXMD);
  const run = (...a) => spawnSync(process.execPath, [CLI, ...a], { cwd: root, encoding: 'utf8', env: { ...process.env, GETDESIGN_NO_OPEN: '1' } });
  let r = run('ux');
  assert.equal(r.status, 1);
  r = run('ux', 'job', 'add', '--id', 'reprendre', '--quand', 'je reprends la route', '--veux', 'reprendre ma révision', '--pour', 'ne pas perdre le fil', '--priorite', '1');
  assert.equal(r.status, 0, r.stderr);
  r = run('ux', 'contexte', 'add', '--nom', 'En conduite', '--id', 'voiture', '--mains', 'occupées', '--yeux', 'occupés', '--activer', '#voiture');
  assert.match(r.stdout, /cibles ≥ 60 px/);
  r = run('ux', 'flux', 'add', '--nom', 'Reprendre en conduite', '--job', 'reprendre', '--contexte', 'voiture', '--etape', 'Voiture > Reprendre', '--budget', '1', '--succes', 'En lecture', '--critere', 'en conduite, 1 geste');
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.equal(run('ux').status, 0);
  writeFileSync(join(root, 'car.html'), CAR_OK);
  r = run('ux', 'jouer', 'car.html');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /✓ Reprendre en conduite : 1\/1/);
  assert.ok(existsSync(join(dir, 'work', 'ux', 'dernier.json')));
  assert.equal(projectStatus(dir).ux.dernier.runs[0].ok, true);
});
