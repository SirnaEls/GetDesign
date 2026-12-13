// Couche UX : on ne dessine pas pour dessiner. Avant tout visuel, on dit pour qui, pour faire quoi, dans quelle
// situation, et par quel chemin ; puis le rendu est JOUÉ contre ces besoins.
//
// design/ux.md   : le raisonnement en prose (utilisateurs, jobs, contextes, architecture, hiérarchie, frictions).
// design/ux.json : la spec testable.
//   {
//     "jobs":      [ { id, qui, quand, veux, pour, priorite } ],                       // jobs-to-be-done
//     "contextes": [ { id, nom, mains, yeux, attention, environnement, regles:{…}, activer } ],
//     "ecrans":    [ { id, nom, voir, action } ],                                       // hiérarchie : 1 s, 1 action
//     "flux":      [ { id, nom, job, contexte, depart, etapes:[{ecran, cible}], budget, succes, critere } ]
//   }
// Règles d'un contexte (dérivées des contraintes, surchargeables) : cibleMin (px), texteMin (px), actionsMax
// (éléments interactifs visibles à la fois), saisie (false = aucun champ à taper), pouce (cibles en bas de l'écran),
// theme (« sombre » : prefers-color-scheme: dark émulé).
// `getdesign ux jouer` (et `check --parcours`) joue chaque flux dans Chrome : un geste par étape (+1 si la cible
// est hors de l'écran), budget de gestes, taille des cibles, texte, charge, saisie, nom accessible, succès atteint.
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { readJson } from './context.js';
import { slugify } from './library.js';
import { fluxOf } from './signature.js';

const file = design => join(design, 'ux.json');
const EMPTY = { jobs: [], contextes: [], ecrans: [], flux: [] };

export function readUx(design) {
  const j = readJson(file(design), EMPTY) || EMPTY;
  return { jobs: j.jobs || [], contextes: j.contextes || [], ecrans: j.ecrans || [], flux: j.flux || [] };
}
const writeUx = (design, ux) => writeFileSync(file(design), JSON.stringify(ux, null, 2) + '\n');

/* ---------- Contextes d'usage : contraintes → règles mesurables ---------- */

const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/**
 * Règles par défaut d'un contexte, tirées de ses contraintes. Ce sont des seuils de départ (HIG : 44 pt ;
 * conduite : cibles ≥ 60 px, lecture d'un coup d'œil, aucune saisie), toujours surchargeables.
 */
export function rulesFor(c = {}) {
  const r = { cibleMin: 44, texteMin: 0, actionsMax: 0, saisie: true, pouce: false, theme: '' };
  const mains = norm(c.mains), yeux = norm(c.yeux), att = norm(c.attention), env = norm(c.environnement);
  if (/occup|aucune|0/.test(mains)) { r.cibleMin = Math.max(r.cibleMin, 60); r.saisie = false; r.actionsMax = r.actionsMax || 4; }
  if (/une|1|pouce/.test(mains)) { r.cibleMin = Math.max(r.cibleMin, 48); r.pouce = true; }
  if (/occup|coup d.?oeil|glance|route/.test(yeux)) { r.texteMin = Math.max(r.texteMin, 20); r.actionsMax = r.actionsMax ? Math.min(r.actionsMax, 4) : 4; r.saisie = false; }
  if (/partiel|interromp|distrait|faible/.test(att)) { r.actionsMax = r.actionsMax ? Math.min(r.actionsMax, 5) : 5; r.texteMin = Math.max(r.texteMin, 17); }
  if (/nuit|sombre|noir/.test(env)) r.theme = 'sombre';
  if (/soleil|lumin|exterieur|dehors/.test(env)) r.texteMin = Math.max(r.texteMin, 17);
  if (/mouvement|marche|transport|vibr/.test(env)) r.cibleMin = Math.max(r.cibleMin, 52);
  const o = c.regles || {};
  for (const k of Object.keys(r)) if (o[k] !== undefined && o[k] !== '') r[k] = typeof r[k] === 'number' ? Number(o[k]) || 0 : typeof r[k] === 'boolean' ? o[k] === true || o[k] === 'true' : String(o[k]);
  return r;
}

/* ---------- Ajouts validés ---------- */

const fail = (what, problems) => { const e = new Error(`${what} refusé :\n- ${problems.join('\n- ')}`); e.problems = problems; throw e; };
const upsert = (list, x) => [...list.filter(y => y.id !== x.id), x];

export function addJob(design, j) {
  const job = { id: slugify(j.id || j.veux || ''), qui: String(j.qui || '').trim(), quand: String(j.quand || '').trim(), veux: String(j.veux || '').trim(), pour: String(j.pour || '').trim(), priorite: Number(j.priorite) || 2 };
  const p = [];
  for (const k of ['quand', 'veux', 'pour']) if (!job[k]) p.push(`« ${k} » vide : un job s'écrit « Quand <situation>, je veux <action>, pour <bénéfice> »`);
  if (job.veux && /\b(app|application|ecran|bouton|interface|page|menu|onglet)\b/i.test(norm(job.veux))) p.push('« veux » décrit l\'interface : un job dit ce que la personne veut accomplir dans sa vie, pas l\'écran qu\'on va lui donner');
  if (job.pour && job.pour.length < 8) p.push('« pour » trop court : quel bénéfice, quel progrès ?');
  if (p.length) fail('Job', p);
  const ux = readUx(design);
  ux.jobs = upsert(ux.jobs, job);
  writeUx(design, ux);
  return job;
}

export function addContexte(design, c) {
  const ctx = { id: slugify(c.id || c.nom || ''), nom: String(c.nom || '').trim(), ...(c.mains ? { mains: c.mains } : {}), ...(c.yeux ? { yeux: c.yeux } : {}), ...(c.attention ? { attention: c.attention } : {}), ...(c.environnement ? { environnement: c.environnement } : {}), ...(c.activer ? { activer: c.activer } : {}), ...(c.note ? { note: c.note } : {}) };
  const regles = {};
  for (const k of ['cibleMin', 'texteMin', 'actionsMax', 'saisie', 'pouce', 'theme']) if (c[k] !== undefined) regles[k] = c[k];
  if (Object.keys(regles).length) ctx.regles = regles;
  const p = [];
  if (!ctx.nom) p.push('nom vide (« En conduite », « Debout dans le métro », « Au bureau, concentré »…)');
  if (!ctx.mains && !ctx.yeux && !ctx.attention && !ctx.environnement && !ctx.regles) p.push('aucune contrainte : dis ce qui est occupé ou limité (--mains, --yeux, --attention, --environnement) ou donne des règles');
  if (p.length) fail('Contexte', p);
  const ux = readUx(design);
  ux.contextes = upsert(ux.contextes, ctx);
  writeUx(design, ux);
  return { ...ctx, effectives: rulesFor(ctx) };
}

export function addEcran(design, e) {
  const ec = { id: slugify(e.id || e.nom || ''), nom: String(e.nom || '').trim(), voir: String(e.voir || '').trim(), action: String(e.action || '').trim() };
  const p = [];
  if (!ec.nom) p.push('nom vide');
  if (!ec.voir) p.push('« voir » vide : ce que la personne doit saisir en 1 seconde sur cet écran');
  if (!ec.action) p.push('« action » vide : LA action principale de l\'écran (libellé ou aria-label de son bouton)');
  if (p.length) fail('Écran', p);
  const ux = readUx(design);
  ux.ecrans = upsert(ux.ecrans, ec);
  writeUx(design, ux);
  return ec;
}

/** « Accueil > Reprendre » → { ecran: 'Accueil', cible: 'Reprendre' } ; « Reprendre » → { cible }. */
export const parseEtape = s => {
  if (s && typeof s === 'object') return { ...(s.ecran ? { ecran: String(s.ecran) } : {}), cible: String(s.cible || '') };
  const m = String(s).split(/\s+>\s+/);
  return m.length > 1 ? { ecran: m[0].trim(), cible: m.slice(1).join(' > ').trim() } : { cible: m[0].trim() };
};

export function addFlux(design, f) {
  const ux = readUx(design);
  const flux = {
    id: slugify(f.id || f.nom || ''), nom: String(f.nom || '').trim(), job: slugify(f.job || ''), ...(f.contexte ? { contexte: slugify(f.contexte) } : {}),
    ...(f.depart ? { depart: String(f.depart) } : {}), etapes: [].concat(f.etapes || []).filter(Boolean).map(parseEtape),
    budget: Number(f.budget) || 0, succes: String(f.succes || '').trim(), critere: String(f.critere || '').trim(),
  };
  const p = validateFlux(flux, ux);
  if (p.length) fail('Flux', p);
  ux.flux = upsert(ux.flux, flux);
  writeUx(design, ux);
  return flux;
}

function validateFlux(f, ux) {
  const p = [];
  if (!f.nom) p.push('nom vide');
  if (!f.job) p.push('job vide : à quel besoin ce flux répond-il ? (getdesign ux job add …)');
  else if (!ux.jobs.some(j => j.id === f.job)) p.push(`job « ${f.job} » inconnu (${ux.jobs.map(j => j.id).join(', ') || 'aucun job'})`);
  if (f.contexte && !ux.contextes.some(c => c.id === f.contexte)) p.push(`contexte « ${f.contexte} » inconnu (${ux.contextes.map(c => c.id).join(', ') || 'aucun contexte'})`);
  if (!f.etapes.length || f.etapes.some(e => !e.cible)) p.push('étapes : au moins 1, chacune avec sa cible (« Écran > libellé du bouton » ou sélecteur CSS)');
  if (!(f.budget > 0)) p.push('budget vide : le nombre de gestes au-delà duquel le flux échoue (--budget 2)');
  else if (f.etapes.length > f.budget) p.push(`${f.etapes.length} étapes pour un budget de ${f.budget} geste(s) : le chemin dépasse déjà le budget, simplifie-le ou assume un budget plus large`);
  if (!f.succes) p.push('succès vide : ce qui doit être visible à la fin (texte affiché ou sélecteur, ex. [data-ux-succes="reprise"])');
  if (!f.critere) p.push('critère vide : la phrase testable (« en conduite, reprendre l\'écoute en 1 geste, sans lire »)');
  return p;
}

export function removeUx(design, kind, id) {
  const key = { job: 'jobs', jobs: 'jobs', contexte: 'contextes', contextes: 'contextes', ecran: 'ecrans', ecrans: 'ecrans', flux: 'flux' }[kind];
  if (!key) throw new Error('Type inconnu : job, contexte, ecran ou flux');
  const ux = readUx(design);
  const n = ux[key].length;
  ux[key] = ux[key].filter(x => x.id !== id);
  writeUx(design, ux);
  return n - ux[key].length;
}

/* ---------- Complétude du travail UX ---------- */

const uxMdFilled = design => {
  const p = join(design, 'ux.md');
  if (!existsSync(p)) return false;
  const t = readFileSync(p, 'utf8').replace(/<!--[\s\S]*?-->/g, '').replace(/^>.*$/gm, '').replace(/^#.*$/gm, '').replace(/^_.*_\s*$/gm, '').replace(/^\s*-\s*[^:\n]*:\s*$/gm, '');
  return t.replace(/\s+/g, ' ').trim().length > 200;
};

/** Le travail UX est-il assez posé pour dessiner ? Problèmes bloquants (avant tout visuel) et conseils. */
export function checkUx(design) {
  const ux = readUx(design);
  const problems = [], tips = [];
  if (!uxMdFilled(design)) problems.push('design/ux.md vide : utilisateurs, situations, architecture et hiérarchie ne sont pas écrits (/design-ux)');
  if (!ux.jobs.length) problems.push('aucun job : pour qui et pour quoi on dessine (getdesign ux job add --quand … --veux … --pour …)');
  if (!ux.flux.length) problems.push('aucun flux testable (getdesign ux flux add …)');
  for (const f of ux.flux) for (const m of validateFlux({ ...f, etapes: (f.etapes || []).map(parseEtape) }, ux)) problems.push(`flux ${f.id} : ${m}`);
  for (const j of ux.jobs.filter(j => (Number(j.priorite) || 2) === 1)) if (!ux.flux.some(f => f.job === j.id)) problems.push(`job prioritaire « ${j.id} » sans flux : le besoin n° 1 doit être joué`);
  for (const c of ux.contextes) if (!ux.flux.some(f => f.contexte === c.id)) tips.push(`contexte « ${c.nom} » déclaré mais aucun flux ne s'y joue : ses règles ne seront jamais vérifiées`);
  if (!ux.contextes.length) tips.push('aucun contexte d\'usage : où est la personne, qu\'est-ce qui est occupé (mains, yeux, attention) ? Sans ça, les seuils restent ceux d\'un bureau');
  if (!ux.ecrans.length) tips.push('aucun écran avec sa hiérarchie (getdesign ux ecran add --nom … --voir … --action …)');
  const parcours = fluxOf(design).map(slugify);
  if (parcours.length) for (const f of ux.flux) if (!parcours.some(p => p === f.id || p.includes(f.id) || f.id.includes(p))) tips.push(`flux « ${f.nom} » absent des titres de parcours.md : garde les deux alignés (un ## par flux)`);
  return { ux, ok: !problems.length, problems, tips };
}

export function formatUx(r) {
  const { ux } = r, L = [];
  const ctx = id => ux.contextes.find(c => c.id === id);
  L.push(`Jobs (${ux.jobs.length})`);
  for (const j of [...ux.jobs].sort((a, b) => (a.priorite || 2) - (b.priorite || 2))) L.push(`  ${j.priorite === 1 ? '★' : '•'} ${j.id}${j.qui ? ` (${j.qui})` : ''} : quand ${j.quand}, je veux ${j.veux}, pour ${j.pour}`);
  L.push(`Contextes (${ux.contextes.length})`);
  for (const c of ux.contextes) { const g = rulesFor(c); L.push(`  • ${c.id} « ${c.nom} »${[c.mains && `mains ${c.mains}`, c.yeux && `yeux ${c.yeux}`, c.attention && `attention ${c.attention}`, c.environnement].filter(Boolean).map(x => ` · ${x}`).join('')}\n      règles : cibles ≥ ${g.cibleMin} px${g.texteMin ? ` · texte ≥ ${g.texteMin} px` : ''}${g.actionsMax ? ` · ${g.actionsMax} actions max à l'écran` : ''}${g.saisie ? '' : ' · aucune saisie'}${g.pouce ? ' · cibles à portée du pouce' : ''}${g.theme ? ` · thème ${g.theme}` : ''}${c.activer ? ` · activé par ${c.activer}` : ''}`); }
  L.push(`Écrans (${ux.ecrans.length})`);
  for (const e of ux.ecrans) L.push(`  • ${e.nom} : en 1 s → ${e.voir} · action principale → « ${e.action} »`);
  L.push(`Flux (${ux.flux.length})`);
  for (const f of ux.flux) L.push(`  • ${f.id} « ${f.nom} » → job ${f.job}${f.contexte ? ` · ${ctx(f.contexte)?.nom || f.contexte}` : ''} · budget ${f.budget} geste(s)\n      ${(f.etapes || []).map(parseEtape).map(e => `${e.ecran ? `${e.ecran} › ` : ''}${e.cible}`).join(' → ')} ⇒ ${f.succes}\n      critère : ${f.critere}`);
  if (r.problems.length) { L.push(`\n${r.problems.length} manque(s) avant de dessiner :`); for (const p of r.problems) L.push(`  ✖ ${p}`); }
  for (const t of r.tips) L.push(`  · ${t}`);
  if (r.ok) L.push(`\n✓ Travail UX posé. Le rendu sera joué contre ces flux : getdesign ux jouer <fichier.html> (ou check --parcours).`);
  return L.join('\n');
}

/** Texte court du travail UX pour les modèles (critique, contexte). */
export function uxBrief(design) {
  const ux = readUx(design);
  if (!ux.jobs.length && !ux.flux.length) return '';
  const ctx = id => ux.contextes.find(c => c.id === id);
  return [
    ux.jobs.length && `Jobs :\n${ux.jobs.map(j => `- ${j.priorite === 1 ? '(prioritaire) ' : ''}Quand ${j.quand}, ${j.qui || 'la personne'} veut ${j.veux}, pour ${j.pour}`).join('\n')}`,
    ux.contextes.length && `Contextes d'usage :\n${ux.contextes.map(c => { const g = rulesFor(c); return `- ${c.nom} : ${[c.mains && `mains ${c.mains}`, c.yeux && `yeux ${c.yeux}`, c.attention && `attention ${c.attention}`, c.environnement].filter(Boolean).join(', ')} → cibles ≥ ${g.cibleMin} px${g.texteMin ? `, texte ≥ ${g.texteMin} px` : ''}${g.actionsMax ? `, ${g.actionsMax} actions max` : ''}${g.saisie ? '' : ', aucune saisie'}`; }).join('\n')}`,
    ux.ecrans.length && `Hiérarchie des écrans :\n${ux.ecrans.map(e => `- ${e.nom} : voir en 1 s « ${e.voir} », action principale « ${e.action} »`).join('\n')}`,
    ux.flux.length && `Flux testés :\n${ux.flux.map(f => `- ${f.nom}${f.contexte ? ` (${ctx(f.contexte)?.nom || f.contexte})` : ''} : ${f.critere} (budget ${f.budget} geste(s))`).join('\n')}`,
  ].filter(Boolean).join('\n\n');
}

/* ---------- Jouer les flux dans le rendu ---------- */

/** Dans la page : trouve la cible d'une étape (sélecteur CSS, aria-label, texte, title), sans cliquer. */
export function inPageUxFind({ cible }) {
  const shown = el => { for (let e = el; e && e.nodeType === 1; e = e.parentElement) { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) < 0.05) return false; } const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const nameOf = el => (el.getAttribute('aria-label') || (el.getAttribute('aria-labelledby') && document.getElementById(el.getAttribute('aria-labelledby'))?.innerText) || el.innerText || el.value || el.title || el.querySelector?.('img[alt]')?.alt || el.querySelector?.('svg title')?.textContent || '').trim().replace(/\s+/g, ' ');
  document.querySelectorAll('[data-gd-ux]').forEach(e => e.removeAttribute('data-gd-ux'));
  let el = null;
  if (/^[#.[]|^[a-z]+[#.[]/i.test(cible)) { try { el = [...document.querySelectorAll(cible)].find(shown) || null; } catch {} }
  if (!el) {
    const SEL = 'button, a[href], [role=button], [role=tab], [role=link], [role=menuitem], [role=switch], [role=slider], [role=option], input, select, textarea, summary, label, [onclick], [data-go], [data-target], [data-screen-target], [data-signature-trigger], [tabindex]:not([tabindex="-1"])';
    const all = [...document.querySelectorAll(SEL)].filter(shown);
    const want = norm(cible);
    el = all.find(e => norm(nameOf(e)) === want) || all.find(e => norm(nameOf(e)).startsWith(want)) || all.find(e => norm(nameOf(e)).includes(want)) || null;
    // Dernier recours : un élément visible portant ce texte, et son ancêtre cliquable.
    if (!el) {
      const t = [...document.querySelectorAll('body *')].filter(e => e.children.length === 0 && shown(e) && norm(e.textContent) === want)[0];
      el = t ? (t.closest(SEL) || t) : null;
    }
  }
  if (!el) return { found: false };
  el.setAttribute('data-gd-ux', '1');
  const r = el.getBoundingClientRect();
  return { found: true, name: nameOf(el).slice(0, 60), w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight, inView: r.top >= 0 && r.bottom <= innerHeight, tag: el.tagName.toLowerCase() };
}

/** Dans la page : ce qu'un écran demande à la personne (charge, cibles, texte, saisie, noms accessibles). */
export function inPageUxScreen({ regles, action }) {
  const shown = el => { for (let e = el; e && e.nodeType === 1; e = e.parentElement) { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) < 0.05) return false; } const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; };
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const nameOf = el => (el.getAttribute('aria-label') || (el.getAttribute('aria-labelledby') && document.getElementById(el.getAttribute('aria-labelledby'))?.innerText) || el.innerText || el.value || el.title || el.querySelector?.('img[alt]')?.alt || el.querySelector?.('svg title')?.textContent || '').trim().replace(/\s+/g, ' ');
  const SEL = 'button, a[href], [role=button], [role=tab], [role=link], [role=menuitem], [role=switch], [role=slider], input:not([type=hidden]), select, textarea, summary, [onclick]';
  // Un élément interactif dans un autre (bouton dans un lien) compte une fois.
  const inter = [...document.querySelectorAll(SEL)].filter(shown).filter((e, _, a) => !a.some(o => o !== e && o.contains(e)));
  const small = inter.map(e => ({ e, r: e.getBoundingClientRect() })).filter(({ r }) => Math.min(r.width, r.height) < regles.cibleMin).map(({ e, r }) => `« ${nameOf(e).slice(0, 30) || e.tagName.toLowerCase()} » ${Math.round(r.width)}×${Math.round(r.height)} px`);
  const unnamed = inter.filter(e => !nameOf(e) && !e.getAttribute('placeholder')).map(e => `${e.tagName.toLowerCase()}${e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/)[0] : ''}`);
  const inputs = inter.filter(e => /^(input|textarea)$/i.test(e.tagName) && !/^(range|checkbox|radio|button|submit)$/i.test(e.type || '') || e.isContentEditable).map(e => e.getAttribute('aria-label') || e.placeholder || e.name || e.tagName.toLowerCase());
  const smallText = [];
  if (regles.texteMin) {
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const t = n.textContent.trim();
      if (t.length < 2 || !n.parentElement || !shown(n.parentElement)) continue;
      const fs = parseFloat(getComputedStyle(n.parentElement).fontSize);
      if (fs < regles.texteMin) smallText.push(`« ${t.slice(0, 30)} » ${Math.round(fs)} px`);
    }
  }
  let primary = null;
  if (action) {
    const want = norm(action);
    const el = inter.find(e => norm(nameOf(e)) === want) || inter.find(e => norm(nameOf(e)).includes(want));
    if (el) {
      const area = e => { const r = e.getBoundingClientRect(); return r.width * r.height; };
      const bigger = inter.filter(e => e !== el && area(e) > area(el) * 1.15 && !e.closest('nav,[role=tablist]')).map(e => nameOf(e).slice(0, 30) || e.tagName.toLowerCase());
      primary = { found: true, bigger: bigger.slice(0, 4) };
    } else primary = { found: false };
  }
  return { actions: inter.length, small: [...new Set(small)].slice(0, 8), unnamed: [...new Set(unnamed)].slice(0, 6), inputs: inputs.slice(0, 4), smallText: [...new Set(smallText)].slice(0, 8), primary };
}

const VISIBLE_SCREENS = `(() => { const out = new Set(); for (const [x, y] of [[0.5, 0.3], [0.5, 0.6]]) for (const e of document.elementsFromPoint(innerWidth * x, innerHeight * y)) { const s = e.closest('[data-screen]'); if (s) { out.add(s.getAttribute('data-screen')); break; } } return [...out]; })()`;
const same = (a, b) => slugify(a) && (slugify(a) === slugify(b) || slugify(a).includes(slugify(b)) || slugify(b).includes(slugify(a)));

/**
 * Joue chaque flux sur une page déjà ouverte. load(url) recharge la page à zéro.
 * @returns {Promise<{problems:object[], runs:object[]}>}
 */
export async function playFlows(p, { url, ux, load, sleep, settle, mobile = true, log = () => {} }) {
  const problems = [], runs = [];
  const evalFn = (fn, arg) => p.eval(`(${fn})(${JSON.stringify(arg)})`, 20_000);
  for (const f of ux.flux || []) {
    const c = ux.contextes.find(x => x.id === f.contexte) || null;
    const regles = rulesFor(c || {});
    if (!mobile) regles.cibleMin = Math.min(regles.cibleMin, 24), regles.pouce = false;
    const at = `flux « ${f.nom} »${c ? ` (${c.nom})` : ''}`;
    const run = { id: f.id, nom: f.nom, contexte: c?.nom || '', budget: f.budget, gestes: 0, etapes: [], ok: true };
    const said = new Set();
    const push = (level, code, message, details) => { const k = `${code}|${message.replace(/ sur « [^»]+ »/, '')}|${(details || []).map(d => d.replace(/«[^»]*»/, '')).join(',')}`; if (code !== 'ux-succes' && code !== 'ux-budget' && said.has(k)) return; said.add(k); problems.push({ level, code, message: `${message} : ${at}`, ...(details?.length ? { details } : {}) }); if (level !== 'avertissement') run.ok = false; };
    const depart = [f.depart, c?.activer].filter(Boolean);
    const hash = depart.find(d => /^[#?]/.test(d)) || '';
    await p.send('Emulation.setEmulatedMedia', { features: regles.theme === 'sombre' ? [{ name: 'prefers-color-scheme', value: 'dark' }] : [] }).catch(() => {});
    await load(hash ? url.replace(/[#?].*$/, '') + hash : url);
    // Activation du contexte par un clic (« Mode voiture ») : ce geste ne compte pas dans le budget du flux.
    for (const d of depart.filter(d => !/^[#?]/.test(d))) {
      const t = await evalFn(inPageUxFind, { cible: d }).catch(() => ({ found: false }));
      if (!t.found) { push('erreur', 'ux-contexte', `Impossible d'entrer dans le contexte : « ${d} » introuvable`); break; }
      await p.eval(`document.querySelector('[data-gd-ux]')?.click()`).catch(() => {});
      await sleep(600); await p.eval(settle, 10_000).catch(() => {});
    }
    if (!run.ok) { runs.push(run); continue; }
    const etapes = (f.etapes || []).map(parseEtape);
    const seenScreens = new Set();
    const screenCheck = async label => {
      const s = await evalFn(inPageUxScreen, { regles, action: ux.ecrans.find(e => (label && same(e.nom, label)))?.action || '' }).catch(() => null);
      if (!s) return;
      const k = label || `étape ${run.etapes.length + 1}`;
      if (seenScreens.has(k)) return;
      seenScreens.add(k);
      const where = label ? ` sur « ${label} »` : '';
      if (s.small.length) push(c ? 'erreur' : 'avertissement', 'ux-cible', `${s.small.length} cible(s) sous ${regles.cibleMin} px${where}`, s.small);
      if (regles.texteMin && s.smallText.length) push('erreur', 'ux-texte', `${s.smallText.length} texte(s) sous ${regles.texteMin} px${where}, illisibles d'un coup d'œil`, s.smallText);
      if (regles.actionsMax && s.actions > regles.actionsMax) push('erreur', 'ux-charge', `${s.actions} éléments interactifs visibles à la fois${where} (contexte : ${regles.actionsMax} au plus)`);
      if (!regles.saisie && s.inputs.length) push('erreur', 'ux-saisie', `Champ à taper${where} alors que le contexte l'interdit`, s.inputs);
      if (s.unnamed.length) push('erreur', 'ux-nom', `${s.unnamed.length} contrôle(s) sans nom accessible${where} (lecteur d'écran, commande vocale)`, s.unnamed);
      if (s.primary && !s.primary.found) push('avertissement', 'ux-hierarchie', `Action principale de l'écran introuvable dans la vue${where}`);
      else if (s.primary?.bigger.length) push('avertissement', 'ux-hierarchie', `L'action principale n'est pas la cible la plus forte${where} : plus gros qu'elle`, s.primary.bigger);
    };
    for (const [i, e] of etapes.entries()) {
      if (e.ecran) {
        const shown = await p.eval(VISIBLE_SCREENS).catch(() => []);
        if (shown.length && !shown.some(s => same(s, e.ecran))) push('avertissement', 'ux-ecran', `Étape ${i + 1} : on attendait l'écran « ${e.ecran} », on voit ${shown.join(', ')}`);
      }
      await screenCheck(e.ecran || '');
      const t = await evalFn(inPageUxFind, { cible: e.cible }).catch(() => ({ found: false }));
      if (!t.found) { push('erreur', 'ux-chemin', `Étape ${i + 1} : « ${e.cible} » introuvable, le flux s'arrête là`); run.etapes.push({ cible: e.cible, trouve: false }); break; }
      run.gestes += 1;
      if (!t.inView) { run.gestes += 1; push('avertissement', 'ux-defilement', `Étape ${i + 1} : « ${t.name || e.cible} » hors de l'écran, il faut défiler (1 geste de plus)`); }
      if (Math.min(t.w, t.h) < regles.cibleMin) push('erreur', 'ux-cible', `Étape ${i + 1} : « ${t.name || e.cible} » fait ${t.w}×${t.h} px, le contexte demande ${regles.cibleMin} px`);
      if (regles.pouce && t.inView && t.bottom < t.vh * 0.4) push('avertissement', 'ux-pouce', `Étape ${i + 1} : « ${t.name || e.cible} » dans le haut de l'écran, hors de portée du pouce`);
      run.etapes.push({ cible: e.cible, trouve: true, nom: t.name, taille: `${t.w}×${t.h}` });
      await p.eval(`(() => { const el = document.querySelector('[data-gd-ux]'); el.scrollIntoView({ block: 'center' }); el.click(); })()`).catch(() => {});
      await sleep(700); await p.eval(settle, 10_000).catch(() => {});
    }
    if (run.etapes.length === etapes.length && run.etapes.every(x => x.trouve)) {
      await screenCheck('fin');
      const s = f.succes;
      const okEnd = /^[#.[]|^[a-z]+[#.[]/i.test(s)
        ? await p.eval(`(() => { try { const el = document.querySelector(${JSON.stringify(s)}); if (!el) return false; const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden'; } catch { return false; } })()`).catch(() => false)
        : await p.eval(`(document.body.innerText || '').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase().includes(${JSON.stringify(norm(s))})`).catch(() => false);
      run.succes = !!okEnd;
      if (!okEnd) push('erreur', 'ux-succes', `Succès non atteint (« ${s} » absent à la fin)`);
    }
    if (run.gestes > f.budget) push('erreur', 'ux-budget', `${run.gestes} geste(s) pour un budget de ${f.budget}`);
    log(`  ${run.ok ? '✓' : '✖'} ${f.nom} : ${run.gestes}/${f.budget} geste(s)${run.succes === false ? ', succès non atteint' : ''}`);
    runs.push(run);
  }
  await p.send('Emulation.setEmulatedMedia', { features: [] }).catch(() => {});
  return { problems, runs };
}

/** Garde le dernier résultat joué (pour le Studio et status). */
export function saveRun(design, fileLabel, runs) {
  const d = join(design, 'work', 'ux');
  mkdirSync(d, { recursive: true });
  writeFileSync(join(d, 'dernier.json'), JSON.stringify({ file: fileLabel, at: new Date().toISOString(), runs }, null, 2) + '\n');
}
export const lastRun = design => readJson(join(design, 'work', 'ux', 'dernier.json'), null);
