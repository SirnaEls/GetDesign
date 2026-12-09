// Profil de goût, propre à chaque projet (choix de Nassir : rien ne passe d'un projet à l'autre).
//
// Chaque Garder / Rejeter du Studio, avec sa raison en une phrase, est noté dans design/taste/journal.json.
// taste.md en est dérivé (sans appel modèle), rangé par famille de design : ce qui a plu en « éditorial »
// ne dit rien sur le « brutaliste ».
//
// Anti-enfermement :
//   - le goût est envoyé comme indication, jamais comme consigne, et seulement aux lectures « dans le goût » ;
//   - une lecture par comparaison est une piste d'exploration : elle ne reçoit pas le goût appris et doit
//     choisir une famille différente de celles déjà favorisées ;
//   - on ne retient que les dernières raisons (le goût évolue), et on montre ce qui n'a pas encore été exploré.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readJson } from './context.js';
import { findFamily, listFamilies } from './library.js';

const journalPath = dir => join(dir, 'taste', 'journal.json');
export const readJournal = dir => readJson(journalPath(dir), { events: [] });

/** Note un verdict. Un même fichier d'une même version ne compte qu'une fois (le dernier verdict gagne). */
export function recordVerdict(dir, { version, file, verdict, reason = '', family, provider, reading, task }) {
  const j = readJournal(dir);
  j.events = (j.events || []).filter(e => !(e.version === version && e.file === file));
  if (verdict === 'keep' || verdict === 'reject') {
    const fam = findFamily(family)?.id || (family ? String(family) : undefined);
    j.events.push({
      at: new Date().toISOString(), version, file, verdict, reason: String(reason || '').trim().slice(0, 400),
      ...(fam ? { family: fam } : {}), ...(provider ? { provider } : {}), ...(task ? { task: String(task).slice(0, 200) } : {}),
      ...(reading ? { reading: { nom: reading.nom, archetype: reading.structure?.archetype, signature: reading.signature } } : {}),
    });
  }
  mkdirSync(join(dir, 'taste'), { recursive: true });
  writeFileSync(journalPath(dir), JSON.stringify(j, null, 2) + '\n');
  writeTasteMd(dir, j);
  return j;
}

/** Bilan par famille : gardées, rejetées, raisons récentes. */
export function tasteProfile(dir, { recent = 8 } = {}) {
  const events = readJournal(dir).events || [];
  const byFamily = new Map();
  for (const e of events) {
    const k = e.family || 'sans-famille';
    if (!byFamily.has(k)) byFamily.set(k, { family: k, keep: 0, reject: 0, likes: [], dislikes: [] });
    const g = byFamily.get(k);
    g[e.verdict]++;
    const line = [e.reason, e.reading?.signature && `signature : ${e.reading.signature}`].filter(Boolean).join(' · ');
    if (line) (e.verdict === 'keep' ? g.likes : g.dislikes).push(line);
  }
  for (const g of byFamily.values()) { g.likes = g.likes.slice(-recent); g.dislikes = g.dislikes.slice(-recent); }
  const families = [...byFamily.values()].sort((a, b) => (b.keep - b.reject) - (a.keep - a.reject) || b.keep - a.keep);
  return { count: events.length, families };
}

/** Familles que le goût favorise déjà (au moins une proposition gardée, plus de gardées que de rejetées). */
export function favoredFamilies(dir, n = 2) {
  return tasteProfile(dir).families.filter(g => g.family !== 'sans-famille' && g.keep > 0 && g.keep >= g.reject).slice(0, n).map(g => g.family);
}

const famName = id => findFamily(id)?.name || id;

/** Écrit design/taste.md : lisible par Nassir, éditable, et lu par Claude dans les skills. */
export function writeTasteMd(dir, journal = readJournal(dir)) {
  const p = tasteProfile(dir);
  const seen = new Set(p.families.map(g => g.family));
  const unexplored = listFamilies().filter(f => !seen.has(f.id)).map(f => f.name);
  const md = `# Goût appris (ce projet)

<!-- Généré par getdesign à chaque Garder / Rejeter du Studio, depuis design/taste/journal.json. Ne pas éditer à la main : donne plutôt une raison en gardant ou rejetant. -->

Indications, pas des règles. Une lecture par comparaison ignore volontairement ce profil pour explorer.

${p.families.length ? p.families.map(g => `## ${g.family === 'sans-famille' ? 'Sans famille' : famName(g.family)} · ${g.keep} gardée${g.keep > 1 ? 's' : ''}, ${g.reject} rejetée${g.reject > 1 ? 's' : ''}
${g.likes.length ? `\nCe qui a plu :\n${g.likes.map(l => `- ${l}`).join('\n')}\n` : ''}${g.dislikes.length ? `\nCe qui a été refusé :\n${g.dislikes.map(l => `- ${l}`).join('\n')}\n` : ''}`).join('\n') : 'Rien encore : garde ou rejette des propositions dans le Studio (onglet Versions), avec une phrase de raison.\n'}
${unexplored.length ? `\n## Pas encore exploré\n\n${unexplored.join(', ')}\n` : ''}`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'taste.md'), md);
  return md;
}

/**
 * Bloc de goût pour une lecture « dans le goût ». Vide tant qu'il y a moins de minEvents verdicts.
 * Les refus sont donnés par famille : un refus en « ludique » ne s'applique pas au « minimal ».
 */
export function tasteForPrompt(dir, { minEvents = 2 } = {}) {
  const p = tasteProfile(dir, { recent: 6 });
  if (p.count < minEvents) return '';
  const blocks = p.families.filter(g => g.likes.length || g.dislikes.length).map(g =>
    `### ${g.family === 'sans-famille' ? 'Sans famille' : famName(g.family)} (${g.keep} gardée(s), ${g.reject} rejetée(s))\n` +
    (g.likes.length ? `Plu : ${g.likes.join(' | ')}\n` : '') + (g.dislikes.length ? `Refusé : ${g.dislikes.join(' | ')}\n` : ''));
  if (!blocks.length) return '';
  return `## Goût appris sur ce projet (indicatif)\n\nCe que l'utilisateur a gardé ou rejeté jusqu'ici, avec ses raisons, par famille de design. Tiens compte des refus dans la famille concernée ; ne t'en sers pas pour copier ce qui a plu ni pour choisir une famille par défaut.\n\n${blocks.join('\n')}`;
}

/**
 * Consigne de la piste d'exploration : ignorer le goût appris, choisir une famille hors de celles favorisées
 * et hors de celles des lectures précédentes.
 */
export function explorationBrief(dir, takenFamilies = []) {
  const avoid = [...new Set([...favoredFamilies(dir), ...takenFamilies.map(f => findFamily(f)?.id || f).filter(Boolean)])];
  return `\n\n# Tu es la piste d'exploration\n\nLes autres lectures tiennent compte du goût déjà exprimé ; toi non. Choisis une famille de design ${avoid.length ? `autre que : ${avoid.map(famName).join(', ')}` : 'que le projet n\'a pas encore essayée'}, qui reste défendable pour ce brief et ces références (ou une famille hors catalogue, « autre : nom »). Le but est d'ouvrir une piste que l'utilisateur n'aurait pas demandée, pas d'être bizarre.`;
}

export const hasTaste = dir => existsSync(journalPath(dir)) && (readJournal(dir).events || []).length > 0;
