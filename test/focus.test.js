// Focus d'itération : recherche ciblée de l'élément touché + composition mesurée, et la fiche qui bloque iterate.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tempDesign } from './helpers.js';
import { findBrowser } from '../lib/importer.js';
import { runFocus, validateFocus, patternsFor, localCaptures } from '../lib/focus.js';

const noBrowser = !findBrowser() && 'pas de navigateur';
const btn = (label, size, extra = '') => `<button aria-label="${label}" style="width:44px;height:44px;border:0;background:none;color:#fff;display:grid;place-items:center;${extra}"><svg width="${size}" height="${size}" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="currentColor"/></svg></button>`;
const PLAYER = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>
body{margin:0;background:#0b0b0d;color:#f5f5f7;font:16px system-ui;height:100vh;display:flex;flex-direction:column}
.lyrics{padding:120px 28px 0}.lyrics p{margin:0 0 24px}.ctrls{margin-top:auto;display:flex;justify-content:center;gap:4px;padding:0 0 40px}
</style></head><body>
<div class="lyrics"><p style="font-size:28px">Verset en cours</p><p style="font-size:24px;opacity:.15">Verset suivant fantôme</p></div>
<div class="ctrls">${btn('Précédent', 28)}${btn('Reculer de 15 secondes', 30)}${btn('Lecture', 30)}${btn('Avancer de 15 secondes', 30)}${btn('Suivant', 28)}</div>
</body></html>`;

test('patterns : « le lecteur : temps, sauts 15 s, scroll des versets » → transport, progression, texte synchro', () => {
  const ids = patternsFor('le lecteur : temps, sauts 15 s, scroll des versets').map(p => p.id);
  for (const id of ['transport', 'progression', 'texte-synchro']) assert.ok(ids.includes(id), id);
  assert.deepEqual(patternsFor('zzz'), []);
});

test('captures du projet retrouvées par nom d\'app (design/research/refs-*/applemusic-3.jpg)', () => {
  const dir = tempDesign();
  mkdirSync(join(dir, 'research', 'refs-2026-12'), { recursive: true });
  for (const f of ['applemusic-3.jpg', 'speechify-2.jpg', 'tarteel-1.jpg', 'things-1.jpg']) writeFileSync(join(dir, 'research', 'refs-2026-12', f), 'x');
  const got = localCaptures(dir, ['Apple Music', 'Speechify', 'Overcast']).map(c => c.app).sort();
  assert.deepEqual(got, ['Apple Music', 'Speechify']);
});

test('focus : rangée plate, air serré, texte fantôme, zone morte mesurés ; fiche obligatoire avant iterate --file', { skip: noBrowser, timeout: 120_000 }, async () => {
  const dir = tempDesign();
  const project = dirname(dir);
  mkdirSync(join(dir, 'research', 'refs'), { recursive: true });
  for (const f of ['applemusic-1.jpg', 'applemusic-2.jpg', 'speechify-1.jpg']) writeFileSync(join(dir, 'research', 'refs', f), 'x');
  const f = join(dir, 'work', 'lecteur.html');
  mkdirSync(dirname(f), { recursive: true });
  writeFileSync(f, PLAYER);
  const r = await runFocus(dir, f, 'transport du lecteur et versets', { selector: 'body' });
  const codes = r.data.composition.diagnostics.map(d => d.code);
  for (const c of ['rangee-plate', 'rangee-serree', 'texte-fantome', 'zone-morte']) assert.ok(codes.includes(c), `${c} dans ${codes}`);
  assert.equal(r.data.composition.diagnostics[0].priorite, 1);
  assert.ok(existsSync(join(r.dir, 'ecran-01.png')) && existsSync(join(r.dir, 'zone-01.png')));
  assert.equal(r.data.local.length, 3);
  const md = readFileSync(r.fiche, 'utf8');
  assert.match(md, /Apple Podcasts/); assert.match(md, /developer\.apple\.com/); assert.match(md, /rangee-plate/);

  // Fiche vide : refusée, et iterate --file aussi.
  let v = validateFocus(dir, f);
  assert.equal(v.ok, false);
  assert.ok(v.why.some(w => /3/.test(w)) && v.why.some(w => /Pattern/.test(w)) && v.why.some(w => /appliquée/.test(w)));
  // Remplie mais fichier inchangé : refusée.
  writeFileSync(r.fiche, md
    .replace(/## Refs regardées\n/, `## Refs regardées\n- [x] design/research/refs/applemusic-1.jpg : trois contrôles, play dominant, air large\n- [x] design/research/refs/applemusic-2.jpg : barre fine sans pastille au repos\n- [x] design/research/refs/speechify-1.jpg : bouton revenir à la voix\n- [x] design/research/refs/inexistant.jpg : ne compte pas\n`)
    .replace(/## Pattern retenu\n/, '## Pattern retenu\nRangée à deux poids : sauts et play au premier rang, précédent/suivant en secondaire.\n')
    .replace(/## Améliorations \(3 à 5, priorisées\)\n/, '## Améliorations (3 à 5, priorisées)\n1. [appliquée] deux poids dans la rangée\n2. [proposée] barre fine\n3. [proposée] versets suivants lisibles\n'));
  v = validateFocus(dir, f);
  assert.deepEqual(v.why, ['Le fichier n\'a pas changé depuis le focus : applique au moins une amélioration avant de valider']);
  writeFileSync(f, PLAYER.replace('gap:4px', 'gap:24px'));
  v = validateFocus(dir, f);
  assert.equal(v.ok, true, v.why.join(' / '));
  assert.equal(v.refs.length, 3);
  assert.equal(v.items.length, 3);
  assert.ok(project);
});
