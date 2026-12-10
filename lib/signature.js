// Moment signature : une spec technique stricte, pas une intention.
//
// design/signatures.json : { "signatures": [ { id, flux, declencheur, mecanique, physique, reduced_motion } ] }
// - au plus 1 moment par flux clé (flux = un parcours de parcours.md) ;
// - 4 champs fixes : déclencheur, mécanique exacte, physique/durée (ressort ou courbe précise + durée),
//   fallback prefers-reduced-motion ;
// - dans le HTML : data-signature="<id>" sur l'élément animé, data-signature-trigger="<id>" sur ce qui le déclenche.
// `getdesign check` joue le déclencheur avec prefers-reduced-motion: reduce et vérifie que rien ne se déplace.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readJson } from './context.js';
import { slugify } from './library.js';

export const SIGNATURE_FIELDS = {
  declencheur: 'Déclencheur (geste ou événement précis : « appui sur une ligne de la liste », « la voix atteint un verset »)',
  mecanique: 'Mécanique exacte (transition partagée, geste suivi au doigt, réponse au scroll… : quoi bouge, de où à où)',
  physique: 'Physique et durée : ressort (raideur/amortissement ou linear() des tokens) ou cubic-bezier précise + durée en ms',
  reduced_motion: 'Fallback prefers-reduced-motion : ce qui remplace le mouvement (fondu ≤ 200 ms, changement instantané…)',
};

const file = design => join(design, 'signatures.json');

export function readSignatures(design) {
  return readJson(file(design), { signatures: [] }).signatures || [];
}

/** Noms des parcours (« Parcours 1 : Reprendre l'écoute du jour » → « Reprendre l'écoute du jour »). */
export function fluxOf(design) {
  const t = existsSync(join(design, 'parcours.md')) ? readFileSync(join(design, 'parcours.md'), 'utf8') : '';
  return [...t.matchAll(/^##\s+(?:Parcours\s*\d*\s*[:.–-]\s*)?(.+)$/gim)].map(m => m[1].trim()).filter(x => !/^parcours utilisateurs$/i.test(x));
}

const GENERIC = /^\s*(ease|linear|ease-in|ease-out|ease-in-out|smooth|douce?|fluide|rapide|lente?|naturelle?)\s*\.?$/i;

/** Valide une signature. Renvoie la liste des problèmes (vide = conforme). */
export function validateSignature(s, { flux = [] } = {}) {
  const out = [];
  for (const k of ['id', 'flux', ...Object.keys(SIGNATURE_FIELDS)]) if (!String(s?.[k] ?? '').trim()) out.push(`champ « ${k} » vide`);
  if (out.length) return out;
  const phys = String(s.physique);
  const curve = /spring|ressort|raideur|stiffness|amortissement|damping|cubic-bezier\(|linear\(|steps\(|var\(--ease-/i.test(phys);
  const duration = /\d+\s*ms\b|\d+(\.\d+)?\s*s\b|var\(--duration-|raideur|stiffness/i.test(phys);
  if (GENERIC.test(phys) || !curve) out.push('physique : nomme un ressort (raideur/amortissement, linear() des tokens) ou une cubic-bezier précise, pas un adjectif ni ease/linear');
  if (!duration) out.push('physique : donne une durée (ms) ou les paramètres du ressort');
  if (/\b(ease-in-out|ease)\b(?![-(])/.test(phys.replace(/cubic-bezier\([^)]*\)|var\([^)]*\)/g, ''))) out.push('physique : easing générique (ease / ease-in-out) interdit pour un moment signature');
  if (String(s.mecanique).trim().length < 20) out.push('mécanique : décris exactement ce qui bouge, de où à où (20 caractères au moins)');
  if (/^(aucun|rien|none|n\/a|-)$/i.test(String(s.reduced_motion).trim())) out.push('reduced_motion : un fallback est obligatoire (fondu court, changement d\'état sans déplacement)');
  if (flux.length && !flux.some(f => slugify(f) === slugify(s.flux) || slugify(f).includes(slugify(s.flux)) || slugify(s.flux).includes(slugify(f)))) out.push(`flux « ${s.flux} » absent de parcours.md (${flux.join(' · ')})`);
  return out;
}

/** Valide tout le fichier : champs, au plus 1 par flux, ids uniques. */
export function checkSignatures(design) {
  const list = readSignatures(design);
  const flux = fluxOf(design);
  const problems = [];
  const byFlux = new Map(), ids = new Set();
  for (const s of list) {
    for (const p of validateSignature(s, { flux })) problems.push({ id: s.id || '?', message: p });
    if (ids.has(s.id)) problems.push({ id: s.id, message: 'id en double' });
    ids.add(s.id);
    const k = slugify(s.flux);
    if (byFlux.has(k)) problems.push({ id: s.id, message: `deuxième moment signature pour le flux « ${s.flux} » (déjà : ${byFlux.get(k)}) : 1 au plus par flux clé` });
    else byFlux.set(k, s.id);
  }
  return { signatures: list, flux, problems, ok: !problems.length };
}

/** Ajoute ou remplace (même id) une signature, après validation. */
export function addSignature(design, s) {
  const sig = { id: slugify(s.id || s.flux), flux: s.flux, declencheur: s.declencheur, mecanique: s.mecanique, physique: s.physique, reduced_motion: s.reduced_motion };
  const problems = validateSignature(sig, { flux: fluxOf(design) });
  const list = readSignatures(design).filter(x => x.id !== sig.id);
  const other = list.find(x => slugify(x.flux) === slugify(sig.flux));
  if (other) problems.push(`le flux « ${sig.flux} » a déjà un moment signature (${other.id}) : 1 au plus par flux clé (retire-le d'abord)`);
  if (problems.length) { const e = new Error(`Moment signature refusé :\n- ${problems.join('\n- ')}`); e.problems = problems; throw e; }
  list.push(sig);
  writeFileSync(file(design), JSON.stringify({ signatures: list }, null, 2) + '\n');
  return sig;
}

export function removeSignature(design, id) {
  const list = readSignatures(design);
  const next = list.filter(x => x.id !== id);
  writeFileSync(file(design), JSON.stringify({ signatures: next }, null, 2) + '\n');
  return list.length - next.length;
}

export function formatSignatures(r) {
  const lines = [];
  if (!r.signatures.length) lines.push('Aucun moment signature spécifié (design/signatures.json). `getdesign signature add --flux "…" …`');
  for (const s of r.signatures) lines.push(`• ${s.id} — flux « ${s.flux} »\n    déclencheur : ${s.declencheur}\n    mécanique   : ${s.mecanique}\n    physique    : ${s.physique}\n    reduced     : ${s.reduced_motion}`);
  if (r.problems.length) { lines.push(`\n${r.problems.length} problème(s) :`); for (const p of r.problems) lines.push(`  ⚠ ${p.id} : ${p.message}`); }
  else if (r.signatures.length) lines.push('\n✓ Spec conforme (4 champs, 1 au plus par flux). Le fallback est vérifié dans le rendu par `getdesign check`.');
  return lines.join('\n');
}

/**
 * Script exécuté dans la page (prefers-reduced-motion: reduce déjà émulé) : joue chaque déclencheur et
 * regarde pendant ~1,2 s si quelque chose se DÉPLACE (transform, position, taille, clip-path) dans
 * l'élément signature ou ailleurs. Opacité et couleur sont permises (fondu).
 * Renvoie { marked: [ids], triggers: [ids], moved: [{id, what}] }.
 */
export const inPageSignatureReduced = async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const marked = [...new Set([...document.querySelectorAll('[data-signature]')].map(e => e.getAttribute('data-signature')))];
  const triggers = [...new Set([...document.querySelectorAll('[data-signature-trigger]')].map(e => e.getAttribute('data-signature-trigger')))];
  const moved = [];
  const MOVING = /^(transform|translate|scale|rotate|clip-path|inset|top|left|right|bottom|width|height|offset.*|margin.*)$/;
  const geo = el => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return `${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.width)},${Math.round(r.height)}|${cs.transform}|${cs.clipPath}`; };
  for (const id of triggers) {
    const t = document.querySelector(`[data-signature-trigger="${CSS.escape(id)}"]`);
    if (!t) continue;
    const seen = new Set();
    t.scrollIntoView({ block: 'center' });
    await sleep(50);
    t.click();
    // Échantillons : premier à 40 ms (l'état « après » d'un changement instantané), puis toutes les 60 ms.
    await sleep(40);
    const targets = () => [...document.querySelectorAll(`[data-signature="${CSS.escape(id)}"]`)];
    let last = targets().map(geo).join(';');
    for (let i = 0; i < 18; i++) {
      for (const a of document.getAnimations()) {
        const eff = a.effect;
        if (!eff || a.playState !== 'running') continue;
        const kf = eff.getKeyframes?.() || [];
        const props = [...new Set(kf.flatMap(k => Object.keys(k)).filter(k => !['offset', 'easing', 'composite', 'computedOffset'].includes(k)).map(k => k.replace(/[A-Z]/g, c => '-' + c.toLowerCase())))];
        const dur = eff.getTiming?.().duration;
        const mov = props.filter(p => MOVING.test(p));
        const pseudo = eff.pseudoElement || '';
        const isVT = /view-transition/.test(pseudo);
        if ((mov.length || isVT && !props.every(p => p === 'opacity')) && (typeof dur !== 'number' || dur > 60)) {
          const k = `${a.animationName || a.transitionProperty || 'animation'}${pseudo}`;
          if (!seen.has(k)) { seen.add(k); moved.push({ id, what: `${k} anime ${mov.join(', ') || props.join(', ') || 'un déplacement'} pendant ${Math.round(dur || 0)} ms` }); }
        }
      }
      await sleep(60);
      const now = targets().map(geo).join(';');
      // Un déplacement image par image (ressort en JS, rAF) : la géométrie change encore après le premier instant.
      if (now !== last && i > 0 && !seen.has('js')) { seen.add('js'); moved.push({ id, what: 'la géométrie de l\'élément signature change image par image (animation JS ?) : matchMedia(\'(prefers-reduced-motion: reduce)\') doit la court-circuiter' }); }
      last = now;
    }
    // Remet l'état : un second clic referme souvent ce que le premier a ouvert ; sinon le rechargement suivant s'en charge.
  }
  return { marked, triggers, moved };
};

/** Problèmes de contrôle à partir du résultat de la page et des signatures déclarées. */
export function signatureProblems(page, declared = []) {
  const out = [];
  const ids = new Set(declared.map(s => s.id));
  for (const id of page.marked) if (declared.length && !ids.has(id)) out.push({ level: 'erreur', code: 'signature', message: `data-signature="${id}" sans spec dans design/signatures.json (déclencheur, mécanique, physique, fallback)` });
  if (!declared.length && page.marked.length) out.push({ level: 'erreur', code: 'signature', message: `${page.marked.length} moment(s) signature marqué(s) sans spec : getdesign signature add` });
  for (const id of page.marked) if (!page.triggers.includes(id)) out.push({ level: 'avertissement', code: 'signature-non-jouee', message: `Moment « ${id} » : aucun data-signature-trigger="${id}", le fallback reduced-motion n'a pas pu être joué` });
  for (const m of page.moved) out.push({ level: 'erreur', code: 'signature-reduced-motion', message: `Moment « ${m.id} » : ça bouge encore avec prefers-reduced-motion: reduce`, details: [m.what] });
  return out;
}
