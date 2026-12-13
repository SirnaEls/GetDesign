// Visual QA : les défauts de rendu IA mesurés sur la page, et la boucle de passes par captures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tempDesign } from './helpers.js';
import { findBrowser } from '../lib/importer.js';
import { checkFile } from '../lib/check.js';
import { recordPass, validateQa, readQa, nextPassDir } from '../lib/qa.js';

const noBrowser = !findBrowser() && 'pas de navigateur';
const page = body => `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>
body{margin:0;background:#0b0b0d;color:#f5f5f7;font:16px system-ui} button{font:inherit;color:inherit;background:none;border:0;min-height:44px;min-width:44px}
</style></head><body>${body}</body></html>`;

const SLOP = page(`
<div style="position:relative;padding:24px">
  <span aria-hidden="true" style="position:absolute;top:0;left:0;font-size:120px;color:rgba(255,255,255,.2);white-space:nowrap">عبد الرحمن</span>
  <button style="position:relative">Retour</button>
  <p style="position:relative;margin-top:24px">Arabie saoudite · Imam</p>
</div>
<div style="display:flex;gap:16px;padding:24px">
  <div style="width:56px;height:56px;border-radius:50%;background:linear-gradient(135deg,#2f5bdc,#a3bdff);display:grid;place-items:center">س</div>
  <h2 style="width:90px;font-size:22px;margin:0">Abdul Rahman Al-Sudais</h2>
</div>
<div style="padding:24px;display:grid;gap:8px">
  <div style="border-radius:6px;background:#222;padding:16px">a</div><div style="border-radius:10px;background:#222;padding:16px">b</div>
  <div style="border-radius:14px;background:#222;padding:16px">c</div><div style="border-radius:22px;background:#222;padding:16px">d</div>
</div>`);

const CLEAN = page(`
<header style="padding:72px 24px 8px"><h1 style="font-size:40px;margin:0">Récitateurs</h1></header>
<ul style="list-style:none;margin:0;padding:0">
  <li><button style="display:block;width:100%;text-align:left;padding:20px 24px"><span style="font-size:28px;font-weight:600;white-space:nowrap">Abdul Rahman Al-Sudais</span><br><span style="font-size:13px">Imam de La Mecque</span></button></li>
  <li><button style="display:block;width:100%;text-align:left;padding:20px 24px"><span style="font-size:28px;font-weight:600">Mishary Alafasy</span><br><span style="font-size:13px">Voix claire</span></button></li>
</ul>`);

test('Visual QA : collision de filigrane, placeholder à initiale, nom cassé, rayons en vrac', { skip: noBrowser, timeout: 120_000 }, async () => {
  const dir = tempDesign();
  const f = join(dir, 'work', 'slop.html');
  mkdirSync(join(dir, 'work'), { recursive: true });
  writeFileSync(f, SLOP);
  const r = await checkFile(f, { design: dir });
  const codes = new Set(r.problems.map(p => p.code));
  for (const c of ['collision', 'placeholder-ia', 'titre-casse', 'rayons']) assert.ok(codes.has(c), `${c} détecté (${[...codes].join(', ')})`);
  const col = r.problems.find(p => p.code === 'collision');
  assert.match(col.details.join(' '), /Retour|Arabie/);
});

test('Visual QA : un écran typographique propre ne déclenche rien', { skip: noBrowser, timeout: 120_000 }, async () => {
  const dir = tempDesign();
  const f = join(dir, 'work', 'propre.html');
  mkdirSync(join(dir, 'work'), { recursive: true });
  writeFileSync(f, CLEAN);
  const r = await checkFile(f, { design: dir });
  const visual = r.problems.filter(p => ['collision', 'placeholder-ia', 'titre-casse', 'rayons', 'point-focal'].includes(p.code));
  assert.deepEqual(visual.map(p => p.message), []);
});

test('Visual QA : 2 passes au moins, une note par correction, fichier inchangé depuis la dernière passe', () => {
  const dir = tempDesign();
  mkdirSync(join(dir, 'work'), { recursive: true });
  const f = join(dir, 'work', 'ecran.html');
  writeFileSync(f, CLEAN);
  const ok = { problems: [], states: [{ label: 'Ouverture', file: 'etat-00.png' }] };
  assert.match(nextPassDir(dir, f).dir, /passe-01$/);
  recordPass(dir, f, { problems: [{ level: 'erreur', code: 'collision', message: 'x' }], states: [] });
  assert.equal(validateQa(dir, f).ok, false, 'une seule passe, avec une erreur');
  assert.throws(() => recordPass(dir, f, ok, { note: 'corrigé' }), /n'a pas changé/);
  writeFileSync(f, CLEAN.replace('Voix claire', 'Voix claire, mélodique'));
  assert.throws(() => recordPass(dir, f, ok), /--note/);
  recordPass(dir, f, ok, { note: 'filigrane retiré' });
  const v = validateQa(dir, f);
  assert.equal(v.ok, true, v.why.join(' ; '));
  writeFileSync(f, CLEAN + '<!-- retouche -->');
  assert.equal(validateQa(dir, f).ok, false, 'un changement après validation demande une nouvelle passe');
  assert.equal(readQa(dir, f).passes.length, 2);
});

const rows = n => Array.from({ length: n }, (_, i) => `<li style="padding:16px 24px;font-size:17px">Sourate numéro ${i + 1}</li>`).join('');
const mini = (scrim, btn, filled = true) => `${scrim ? '<div style="position:fixed;left:0;right:0;bottom:0;height:160px;pointer-events:none;background:linear-gradient(transparent,#0b0b0d 60%)"></div>' : ''}
<div style="position:fixed;left:16px;right:16px;bottom:16px;height:64px;border-radius:20px;background:#1c1c20;display:flex;align-items:center;justify-content:space-between;padding:0 8px 0 20px">
  <span style="font-size:15px">Al-Kahf</span>
  <button aria-label="Pause" style="width:${btn}px;height:${btn}px;border-radius:50%;${filled ? 'background:#f5f5f7;color:#0b0b0d' : ''}">❚❚</button>
</div>`;
const fade = end => `<div style="position:fixed;inset:0;display:flex;flex-direction:column">
  <div style="flex:1;overflow:auto;-webkit-mask-image:linear-gradient(transparent,#000 15%,#000 70%,transparent ${end}%);mask-image:linear-gradient(transparent,#000 15%,#000 70%,transparent ${end}%)">
    ${Array.from({ length: 12 }, (_, i) => `<p style="font-size:30px;text-align:center;margin:24px">ذَٰلِكَ ٱلْكِتَٰبُ لَا رَيْبَ ${i}</p>`).join('')}
  </div>
  <div style="height:120px;display:flex;justify-content:center;align-items:center"><button aria-label="Lecture" style="width:60px;height:60px;border-radius:50%;background:#e8e8ec;color:#0b0b0d">▶</button></div>
</div>`;

const visualOf = async (html, codes) => {
  const dir = tempDesign();
  mkdirSync(join(dir, 'work'), { recursive: true });
  const f = join(dir, 'work', 'p.html');
  writeFileSync(f, page(html));
  const r = await checkFile(f, { design: dir });
  return r.problems.filter(p => codes.includes(p.code));
};

test('Visual QA : flottant sans voile et bouton surdimensionné dans une pilule', { skip: noBrowser, timeout: 120_000 }, async () => {
  const codes = ['flottant-sans-voile', 'bouton-surdimensionne'];
  const bad = await visualOf(`<ul style="list-style:none;margin:0;padding:0">${rows(40)}</ul>${mini(false, 60)}`, codes);
  assert.deepEqual([...new Set(bad.map(p => p.code))].sort(), codes.slice().sort());
  const good = await visualOf(`<ul style="list-style:none;margin:0;padding:0 0 136px">${rows(40)}</ul>${mini(true, 48, false)}`, codes);
  assert.deepEqual(good.map(p => p.message), []);
});

test('Visual QA : un fondu qui laisse passer du texte au ras des contrôles', { skip: noBrowser, timeout: 120_000 }, async () => {
  const bad = await visualOf(fade(100), ['fondu-qui-fuit']);
  assert.equal(bad.length, 1);
  const good = await visualOf(fade(86), ['fondu-qui-fuit']);
  assert.deepEqual(good.map(p => p.message), []);
});
