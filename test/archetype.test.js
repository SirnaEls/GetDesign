// Noyau + archétypes, moment signature, passe de finition prouvée, payload léger.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, readFileSync, existsSync, readdirSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tempDesign } from './helpers.js';
import { findBrowser } from '../lib/importer.js';
import { listArchetypes, findArchetype, useArchetype, clearArchetype, activeArchetype, archetypePack, archetypeLint, PACK_BUDGET } from '../lib/archetype.js';
import { validateSignature, addSignature, checkSignatures, fluxOf } from '../lib/signature.js';
import { startFinition, addCoupe, validateFinition, finitionMetrics } from '../lib/finition.js';
import { lintText } from '../lib/lint.js';
import { buildContext } from '../lib/context.js';
import { callTool } from '../lib/mcp.js';
import { checkFile } from '../lib/check.js';
import { listFamilies } from '../lib/library.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'getdesign.js');
const noBrowser = !findBrowser() && 'pas de navigateur';
const TEMPLATE_TOKENS = JSON.parse(readFileSync(join(ROOT, 'template', 'design', 'tokens.json'), 'utf8'));

function project() {
  const dir = tempDesign();
  writeFileSync(join(dir, 'tokens.json'), JSON.stringify(TEMPLATE_TOKENS, null, 2));
  writeFileSync(join(dir, 'parcours.md'), '# Parcours utilisateurs\n\n## Parcours 1 : Reprendre l\'écoute du jour\n- Étapes\n\n## Parcours 2 : Choisir une sourate\n- Étapes\n');
  return dir;
}

test('archétypes : 2 pilotes opposés, aucun par défaut, familles intactes', () => {
  const ids = listArchetypes().map(a => a.id).sort();
  assert.deepEqual(ids, ['atelier-dense', 'immersif-media']);
  const cfg = JSON.parse(readFileSync(join(ROOT, 'template', 'design', 'design.config.json'), 'utf8'));
  assert.equal(cfg.archetype, undefined, 'aucune esthétique imposée par défaut');
  assert.equal(listFamilies().length, 8, 'les 8 familles existantes ne sont pas touchées');
  for (const a of listArchetypes()) {
    for (const f of ['archetype.json', 'pack.md', 'primitives.html']) assert.ok(existsSync(join(a.dir, f)), `${a.id}/${f}`);
    const prim = readFileSync(join(a.dir, 'primitives.html'), 'utf8');
    for (const c of ['titre-long', 'vide', 'erreur']) assert.match(prim, new RegExp(`data-cas="${c}"`), `${a.id} montre le cas ${c}`);
    assert.ok(a.interdits.length >= 4 && a.mecanique && a.tokens, a.id);
    // Les primitifs respectent leurs propres interdits et les tokens.
    const tokens = structuredClone(TEMPLATE_TOKENS);
    for (const [g, v] of Object.entries(a.tokens)) Object.assign(tokens[g] ??= {}, v);
    assert.deepEqual(archetypeLint(prim, a, { tokens }).issues, [], `${a.id} : primitifs conformes`);
    assert.deepEqual(lintText(prim, tokens).issues.filter(x => x.type !== 'espacement'), [], `${a.id} : primitifs dans les tokens`);
  }
  // Les interdits changent selon l'archétype : le dégradé est interdit en dense, pas en immersif (scrim).
  const scrim = '<style>.h::after{background:linear-gradient(to top,rgb(0 0 0 / .6),transparent)}</style>';
  assert.ok(archetypeLint(scrim, findArchetype('atelier-dense')).issues.some(x => x.interdit === 'degrade'));
  assert.equal(archetypeLint(scrim, findArchetype('immersif-media')).issues.length, 0);
});

test('archetype use : seul le pack actif est copié, tokens de structure reportés, couleurs intactes ; off remet tout', () => {
  const dir = project();
  const before = readFileSync(join(dir, 'tokens.json'), 'utf8');
  const r = useArchetype(dir, 'immersif');
  assert.equal(r.archetype.id, 'immersif-media');
  assert.deepEqual(readdirSync(join(dir, 'archetype')).sort(), ['archetype.json', 'pack.md', 'primitives.html', 'tokens.avant.json']);
  const tok = JSON.parse(readFileSync(join(dir, 'tokens.json'), 'utf8'));
  assert.match(tok.ease.spring.$value, /^linear\(/);
  assert.equal(tok.radius.xl.$value, '32px');
  assert.deepEqual(tok.color, TEMPLATE_TOKENS.color, 'couleurs du projet intactes');
  assert.deepEqual(tok.font, TEMPLATE_TOKENS.font);
  assert.equal(activeArchetype(dir).id, 'immersif-media');
  // Changer d'archétype puis off rend les tokens d'ORIGINE.
  useArchetype(dir, 'atelier-dense');
  assert.equal(JSON.parse(readFileSync(join(dir, 'tokens.json'), 'utf8')).radius.lg.$value, '8px');
  assert.ok(!readdirSync(join(dir, 'archetype')).includes('immersif-media'));
  clearArchetype(dir);
  assert.equal(readFileSync(join(dir, 'tokens.json'), 'utf8'), before);
  assert.equal(activeArchetype(dir), null);
  assert.ok(!existsSync(join(dir, 'archetype')));
  // Projet qui a déjà sa direction : ses valeurs gardées, seuls les tokens manquants ajoutés (sauf force).
  const own = structuredClone(TEMPLATE_TOKENS);
  own.radius.lg.$value = '14px'; own.duration.base.$value = '200ms'; own.color.accent.$value = '#D2A24C';
  writeFileSync(join(dir, 'tokens.json'), JSON.stringify(own));
  const k = useArchetype(dir, 'immersif-media');
  const t2 = JSON.parse(readFileSync(join(dir, 'tokens.json'), 'utf8'));
  assert.equal(t2.radius.lg.$value, '14px');
  assert.equal(t2.duration.base.$value, '200ms');
  assert.match(t2.ease.spring.$value, /^linear\(/, 'le ressort manquant est ajouté');
  assert.ok(k.tokensKept.some(x => /^radius\.lg \(projet 14px, archétype 20px\)/.test(x)));
  useArchetype(dir, 'immersif-media', { force: true });
  assert.equal(JSON.parse(readFileSync(join(dir, 'tokens.json'), 'utf8')).radius.lg.$value, '20px');
});

test('payload léger : noyau + pack actif sous le budget, rien de l\'autre archétype', async () => {
  const dir = project();
  const none = archetypePack(dir);
  assert.equal(none.archetype, null);
  assert.ok(none.bytes < 3000, `sans archétype : ${none.bytes} octets`);
  for (const id of ['atelier-dense', 'immersif-media']) {
    useArchetype(dir, id);
    const pk = archetypePack(dir);
    assert.ok(pk.bytes <= PACK_BUDGET, `${id} : ${pk.bytes} octets > ${PACK_BUDGET}`);
    const other = id === 'atelier-dense' ? 'Immersif média' : 'Atelier dense';
    assert.ok(!pk.text.includes(other), `${id} : le pack de ${other} n'est pas servi`);
    assert.ok(!/<!--/.test(pk.text), 'commentaires retirés');
    const ctx = buildContext(dir);
    assert.ok(ctx.includes(`Archétype : ${pk.archetype.name}`) && !ctx.includes(`Archétype : ${other}`));
    for (const fam of listFamilies()) assert.ok(!ctx.includes(fam.body.slice(0, 60)), 'aucune famille injectée par l\'archétype');
  }
  const [mcp] = await callTool('design_context', { dir: dirname(dir) });
  assert.match(mcp.text, /Noyau getdesign/);
  assert.match(mcp.text, /Archétype : Immersif média/);
  const cli = spawnSync(process.execPath, [CLI, 'pack', '--json'], { cwd: dirname(dir), encoding: 'utf8' });
  const j = JSON.parse(cli.stdout);
  assert.equal(j.archetype, 'immersif-media');
  assert.ok(j.bytes <= j.budget);
});

test('interdits vérifiables : immersif (easing générique, halo littéral, délai, boucle) et dense (dégradé, ombre, rayon, corps)', () => {
  const im = findArchetype('immersif-media');
  const html = `<style>:root{--d:400ms}
.card{transition:transform var(--d) ease}
.sheet{transition:transform .5s}
.ok{transition:opacity .3s ease, transform var(--d) var(--ease-spring)}
.fade{transition:opacity .2s linear}
button{transition:background .2s ease .1s}
.halo{background:radial-gradient(circle,#d2a24c33,transparent)}
.amb{background:radial-gradient(circle,var(--media-ambient),transparent)}
.dot{animation:pulse 2s infinite}
@media (prefers-reduced-motion:reduce){.card{transition:opacity .15s linear}}
</style><script>el.animate(k,{duration:400,easing:"ease-in-out"})</script>`;
  const got = archetypeLint(html, im).issues.map(x => `${x.interdit}|${x.value.split(' :')[0]}`);
  assert.deepEqual(got.sort(), ['action-retardee|button', 'easing-generique|.card', 'easing-generique|.sheet', 'easing-generique|animate() avec easing « ease-in-out »', 'halo-decoratif|.halo', 'rebonds-partout|.dot'].sort());
  const ad = findArchetype('atelier-dense');
  const r = lintText('<style>.card{box-shadow:0 20px 40px rgba(0,0,0,.2);border-radius:16px;background:linear-gradient(#fff,#eee)} body{font-size:16px} .m{-webkit-mask-image:linear-gradient(#000,transparent)} .pill{border-radius:999px}</style>', {}, { archetype: ad });
  assert.deepEqual(r.issues.map(x => x.interdit).sort(), ['corps-gonfle', 'degrade', 'gros-rayons', 'ombre-lourde']);
  assert.ok(r.manual.some(x => x.id === 'cartes-kpi'), 'les interdits non mécaniques sont rappelés');
});

test('moment signature : 4 champs, physique précise, 1 au plus par flux de parcours.md', () => {
  const dir = project();
  assert.deepEqual(fluxOf(dir), ['Reprendre l\'écoute du jour', 'Choisir une sourate']);
  const ok = { id: 'verset-lueur', flux: 'Reprendre l\'écoute du jour', declencheur: 'la voix atteint le verset suivant (timeupdate)', mecanique: 'la lueur ambrée remonte du bas du verset actif (clip-path inset 100% → 0), le sens apparaît 80 ms après', physique: 'cubic-bezier(0.16, 1, 0.3, 1) sur 900 ms', reduced_motion: 'la lueur apparaît en fondu d\'opacité de 150 ms, sans déplacement' };
  assert.deepEqual(validateSignature(ok, { flux: fluxOf(dir) }), []);
  assert.ok(validateSignature({ ...ok, physique: 'douce' }).some(p => /ressort|cubic-bezier/.test(p)));
  assert.ok(validateSignature({ ...ok, physique: 'ease-in-out 400ms' }).some(p => /générique|ressort/.test(p)));
  assert.ok(validateSignature({ ...ok, physique: 'ressort raideur 260 amortissement 26' }).length === 0, 'un ressort sans ms est accepté');
  assert.ok(validateSignature({ ...ok, reduced_motion: '' }).some(p => /reduced_motion/.test(p)));
  assert.ok(validateSignature({ ...ok, reduced_motion: 'aucun' }).some(p => /obligatoire/.test(p)));
  assert.ok(validateSignature({ ...ok, mecanique: 'ça bouge' }).some(p => /mécanique/.test(p)));
  assert.ok(validateSignature({ ...ok, flux: 'Payer' }, { flux: fluxOf(dir) }).some(p => /parcours\.md/.test(p)));
  addSignature(dir, ok);
  assert.throws(() => addSignature(dir, { ...ok, id: 'autre-moment' }), /1 au plus par flux/);
  addSignature(dir, { ...ok, physique: 'cubic-bezier(0.32, 0.72, 0, 1) 700 ms' }); // même id : remplace
  addSignature(dir, { ...ok, id: 'carte-fiche', flux: 'Choisir une sourate', declencheur: 'appui sur une ligne de la liste' });
  const r = checkSignatures(dir);
  assert.ok(r.ok, JSON.stringify(r.problems));
  assert.equal(r.signatures.length, 2);
  assert.match(archetypePack(dir).text, /verset-lueur.*cubic-bezier\(0\.32/);
  // Un fichier édité à la main avec 2 moments sur le même flux est refusé au contrôle.
  writeFileSync(join(dir, 'signatures.json'), JSON.stringify({ signatures: [ok, { ...ok, id: 'b' }] }));
  assert.ok(checkSignatures(dir).problems.some(p => /deuxième moment/.test(p.message)));
  const cli = spawnSync(process.execPath, [CLI, 'signature', 'add', '--flux', 'Choisir une sourate', '--declencheur', 'x', '--mecanique', 'la ligne grandit jusqu\'à devenir l\'en-tête', '--physique', 'rapide', '--reduced', 'fondu'], { cwd: dirname(dir), encoding: 'utf8' });
  assert.notEqual(cli.status, 0);
  assert.match(cli.stderr + cli.stdout, /refusé/);
});

const PROTO = `<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>
body{margin:0;font:14px/1.4 sans-serif}
.wrap{padding:16px}
.card{border:1px solid #ddd;box-shadow:0 1px 2px rgba(0,0,0,.1);padding:16px}
.card .inner{border:1px solid #eee}
.badge{background:linear-gradient(#fff,#eee)}
h1{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;font-size:18px}
</style></head><body><div class="wrap"><div class="card"><div class="inner">
<h1 data-cas="titre-long">Sourate Al-Baqara (La Vache) — verset 255, Ayat al-Kursi, récitation de Mishary Alafasy</h1>
<p>Bienvenue ! Ici vous pouvez écouter le Coran facilement et simplement, où que vous soyez.</p>
<span class="badge">Nouveau</span>
</div></div>
<div data-cas="vide"><p>Aucun favori pour l'instant : touche l'étoile d'un verset pour le retrouver ici.</p><button>Parcourir les sourates</button></div>
<div data-cas="erreur" role="alert"><p>Récitation indisponible hors ligne. Télécharge la sourate ou reconnecte-toi.</p><button>Réessayer</button></div>
</div></body></html>`;

function cut(html) {
  return html
    .replace('<div class="card"><div class="inner">', '').replace('</div></div>\n<div data-cas="vide">', '\n<div data-cas="vide">')
    .replace('.card{border:1px solid #ddd;box-shadow:0 1px 2px rgba(0,0,0,.1);padding:16px}\n.card .inner{border:1px solid #eee}\n', '')
    .replace('<p>Bienvenue ! Ici vous pouvez écouter le Coran facilement et simplement, où que vous soyez.</p>\n', '');
}

test('passe de finition : refusée sans changement, sans coupes prouvées, sans cas limites ; validée sinon', async () => {
  const dir = project();
  const f = join(dirname(dir), 'design', 'work', 'proto.html');
  mkdirSync(dirname(f), { recursive: true });
  writeFileSync(f, PROTO);
  startFinition(dir, f);
  let r = await validateFinition(dir, f);
  assert.equal(r.ok, false);
  assert.ok(r.reasons.some(x => /n'a pas changé/.test(x)));
  assert.ok(r.reasons.some(x => /0 coupe\(s\) vérifiée/.test(x)));
  // Le modèle prétend avoir coupé, sans toucher au code : refusé.
  addCoupe(dir, null, { type: 'conteneur', quoi: 'carte autour du titre' });
  addCoupe(dir, null, { type: 'bordure', quoi: 'deux filets' });
  addCoupe(dir, null, { type: 'bordure', quoi: 'filet intérieur' });
  writeFileSync(f, PROTO.replace('Nouveau', 'Nouveautés'));
  r = await validateFinition(dir, f);
  assert.equal(r.ok, false);
  assert.ok(r.reasons.some(x => /« bordure » déclarée\(s\), mais le code n'en montre que 0/.test(x)), r.reasons.join('\n'));
  // Vraies coupes : 2 conteneurs, 2 bordures (+ 1 ombre), un paragraphe creux.
  writeFileSync(f, cut(PROTO));
  const m0 = finitionMetrics(PROTO), m1 = finitionMetrics(cut(PROTO));
  assert.ok(m0.conteneur - m1.conteneur >= 2 && m0.bordure - m1.bordure === 2 && m0.ombre - m1.ombre === 1 && m0.texte - m1.texte > 40);
  addCoupe(dir, null, { type: 'texte', quoi: 'phrase d\'accueil creuse' });
  r = await validateFinition(dir, f);
  assert.ok(r.ok, r.reasons.join('\n'));
  assert.equal(r.verified.length, 4);
  // Sans cas limites : refusée.
  startFinition(dir, f);
  writeFileSync(f, cut(PROTO).replace(/data-cas="vide"/, '').replace('<span class="badge">Nouveau</span>', '').replace('.badge{background:linear-gradient(#fff,#eee)}', '').replace('<h1 data-cas="titre-long">', '<h1>'));
  for (const q of ['badge', 'dégradé du badge', 'cas']) addCoupe(dir, null, { type: 'decor', quoi: q });
  r = await validateFinition(dir, f);
  assert.ok(r.reasons.some(x => /data-cas="titre-long", data-cas="vide"/.test(x)), r.reasons.join('\n'));
  // Avec un archétype actif, ses interdits bloquent la validation.
  useArchetype(dir, 'atelier-dense');
  startFinition(dir, f);
  writeFileSync(f, cut(PROTO));
  r = await validateFinition(dir, f);
  assert.ok(r.reasons.some(x => /interdit\(s\) de l'archétype atelier-dense : degrade/.test(x)), r.reasons.join('\n'));
});

test('passe de finition dans une version : notée dans meta.json ; CLI refuse avec code 1', async () => {
  const dir = project();
  const vdir = join(dir, 'versions', '2026-12-10-proto');
  mkdirSync(vdir, { recursive: true });
  writeFileSync(join(vdir, 'meta.json'), '{"task":"x","order":["claude-1"]}');
  writeFileSync(join(vdir, 'v2.html'), PROTO);
  const cli = (...a) => spawnSync(process.execPath, [CLI, ...a], { cwd: dirname(dir), encoding: 'utf8' });
  assert.equal(cli('finition', 'start', join(vdir, 'v2.html')).status, 0);
  const refused = cli('finition', 'valider', '--no-check');
  assert.equal(refused.status, 1);
  assert.match(refused.stdout, /REFUSÉE/);
  writeFileSync(join(vdir, 'v2.html'), cut(PROTO));
  for (const [t, q] of [['conteneur', 'carte'], ['conteneur', 'cadre intérieur'], ['bordure', 'filet de carte'], ['ombre', 'ombre de carte']]) assert.equal(cli('finition', 'coupe', '--type', t, '--quoi', q).status, 0);
  const ok = cli('finition', 'valider', '--no-check');
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  assert.match(ok.stdout, /validée/);
  const meta = JSON.parse(readFileSync(join(vdir, 'meta.json'), 'utf8'));
  assert.equal(meta.finition['v2.html'].coupes.length, 4);
  const st = cli('status');
  assert.match(st.stdout, /Passe de finition : versions\/2026-12-10-proto\/v2\.html · 4 coupe\(s\) · validée/);
});

test('check : le moment signature est joué en reduced-motion ; cas limites mesurés', { skip: noBrowser }, async () => {
  const dir = project();
  addSignature(dir, { id: 'ouvrir', flux: 'Choisir une sourate', declencheur: 'appui sur la ligne', mecanique: 'la ligne glisse et grandit jusqu\'à devenir la fiche', physique: 'cubic-bezier(0.32, 0.72, 0, 1) 600 ms', reduced_motion: 'fondu de 150 ms' });
  const page = fallback => `<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>
body{margin:0;font:16px/1.4 sans-serif;color:#111;background:#fff}
.sheet{transform:translateY(0);transition:transform 600ms cubic-bezier(0.32,0.72,0,1),opacity 150ms}
body.open .sheet{transform:translateY(-200px)}
button{min-height:48px;min-width:48px}
${fallback ? '@media (prefers-reduced-motion:reduce){.sheet{transition:opacity 150ms}}' : ''}
.t{width:200px;white-space:nowrap;overflow:hidden}
</style></head><body><div style="height:300px"></div>
<button data-signature-trigger="ouvrir" onclick="document.body.classList.toggle('open')">Al-Fatiha</button>
<div class="sheet" data-signature="ouvrir">Fiche de la sourate</div>
<p class="t" data-cas="titre-long" data-cas-texte="Sourate Al-Baqara (La Vache) — verset 255, Ayat al-Kursi, récitation complète">Al-Baqara</p>
<div data-cas="vide" hidden>Rien</div>
<div data-cas="erreur"><p>Récitation indisponible hors ligne, reconnecte-toi.</p></div>
<div data-signature="orpheline">x</div>
</body></html>`;
  const f = join(dirname(dir), 'p.html');
  writeFileSync(f, page(false));
  let r = await checkFile(f, { design: dir });
  const codes = r.problems.map(p => `${p.code}:${p.message}`);
  assert.ok(codes.some(c => /^signature-reduced-motion:Moment « ouvrir »/.test(c)), codes.join('\n'));
  assert.ok(codes.some(c => /^signature:data-signature="orpheline" sans spec/.test(c)), codes.join('\n'));
  assert.ok(codes.some(c => /^cas-limite:L'intitulé long déborde/.test(c)), codes.join('\n'));
  assert.ok(codes.some(c => /^cas-limite:État vide sans phrase utile/.test(c)), 'un état caché est rendu visible pour la mesure');
  assert.ok(codes.some(c => /^cas-limite:Erreur ni annoncée/.test(c)), codes.join('\n'));
  writeFileSync(f, page(true));
  r = await checkFile(f, { design: dir });
  assert.ok(!r.problems.some(p => p.code === 'signature-reduced-motion'), r.problems.map(p => p.message).join('\n'));
  assert.deepEqual(r.info.signatures.played, ['ouvrir']);
});

test('check : un moment signature dans un écran atteint par navigation est trouvé et joué ; ::before compte', { skip: noBrowser }, async () => {
  const dir = project();
  addSignature(dir, { id: 'lueur', flux: 'Reprendre l\'écoute du jour', declencheur: 'appui sur un verset', mecanique: 'la lueur remonte du bas du verset (clip-path inset 100% → 0)', physique: 'cubic-bezier(0.16, 1, 0.3, 1) sur 900 ms', reduced_motion: 'fondu 150 ms sans déplacement' });
  const page = fix => `<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>
body{margin:0;font:16px/1.4 sans-serif;color:#111;background:#fff}
button{min-height:48px;min-width:48px}
.v{position:relative;padding:12px}
.v::before{content:'';position:absolute;inset:0;background:#fde68a;clip-path:inset(100% 0 0 0);transition:clip-path 900ms cubic-bezier(.16,1,.3,1)}
.v.on::before{clip-path:inset(0)}
@media (prefers-reduced-motion:reduce){${fix ? '*,*::before,*::after' : '*'}{transition-duration:1ms!important}}
</style></head><body><nav><button data-go="lecteur" onclick="open_()">Lecteur</button></nav><main id="m"><p>Accueil de l'application.</p></main>
<script>function open_(){document.getElementById('m').innerHTML='<div class="v" data-signature="lueur" data-signature-trigger="lueur" onclick="this.classList.add(\\'on\\')">Verset 1 : Au nom de Dieu</div>'}</script></body></html>`;
  const f = join(dirname(dir), 'nav.html');
  writeFileSync(f, page(false));
  let r = await checkFile(f, { design: dir });
  assert.deepEqual(r.info.signaturePath, ['Lecteur']);
  assert.ok(r.problems.some(p => p.code === 'signature-reduced-motion' && /clip-path/.test(p.details[0])), r.problems.map(p => p.message).join('\n'));
  writeFileSync(f, page(true));
  r = await checkFile(f, { design: dir });
  assert.ok(!r.problems.some(p => /^signature/.test(p.code)), r.problems.map(p => p.message).join('\n'));
});

