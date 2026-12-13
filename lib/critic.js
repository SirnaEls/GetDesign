// Critique visuelle : repère le banal AVANT que l'utilisateur voie les propositions.
//
// Deux niveaux :
//   1. slopSignals(html) : des signaux mécaniques, sans appel modèle (dégradé violet, Inter partout,
//      emoji en guise d'icônes, hero centré + 3 cartes, formules marketing creuses…).
//   2. critiqueProposal() : un modèle regarde la capture et juge UNE proposition contre SA propre lecture
//      et les pièges de SA famille. Jamais contre les autres propositions, jamais contre un idéal unique :
//      une proposition étrange, clivante ou audacieuse n'est pas un défaut. Le juge ne rapproche donc pas
//      les directions entre elles ; il dit seulement si celle-ci est interchangeable.
import { generate } from './models.js';
import { findFamily } from './library.js';
import { knowhowBrief, KNOWHOW_TOPICS } from './knowhow.js';

const DEFAULT_FONTS = /^(inter|roboto|arial|helvetica|helvetica neue|system-ui|-apple-system|blinkmacsystemfont|segoe ui|sans-serif|ui-sans-serif|open sans)$/i;
const HYPE = /\b(boost(ez)?|unlock|seamless(ly)?|supercharge|game[- ]changer|next[- ]level|r[ée]volutionn\w*|en quelques clics|tout[- ]en[- ]un|all[- ]in[- ]one|elevate your|take your \w+ to the next|transform(ez)? votre|lorem ipsum)\b/gi;
const PURPLE = /(#(?:6366f1|4f46e5|7c3aed|8b5cf6|a855f7|9333ea|6d28d9|818cf8|a78bfa|c084fc)|\b(?:indigo|violet|purple)\b)/i;

/** Signaux mécaniques de banalité dans un HTML. Renvoie une liste de constats (chaînes). */
export function slopSignals(html = '') {
  const s = String(html);
  const css = [...s.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map(m => m[1]).join('\n') + '\n' + [...s.matchAll(/style="([^"]*)"/gi)].map(m => m[1]).join(';');
  const text = s.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ');
  const out = [];

  const families = [...css.matchAll(/font-family\s*:\s*([^;}]+)/gi)].flatMap(m => m[1].split(',')).map(f => f.trim().replace(/^['"]|['"]$/g, '')).filter(f => f && !f.startsWith('var('));
  const linkFonts = [...s.matchAll(/fonts\.googleapis\.com\/css2?\?([^"']+)/gi)].flatMap(m => [...m[1].matchAll(/family=([^:&]+)/g)].map(x => decodeURIComponent(x[1].replace(/\+/g, ' '))));
  const all = [...families, ...linkFonts];
  if (all.length && all.every(f => DEFAULT_FONTS.test(f))) out.push('Typo par défaut (Inter / police système) sans parti pris');

  const gradients = [...css.matchAll(/(linear|radial|conic)-gradient\(([^;]+)/gi)].map(m => m[2]);
  if (gradients.some(g => PURPLE.test(g))) out.push('Dégradé violet-indigo (cliché « SaaS IA »)');

  const emoji = text.match(/\p{Extended_Pictographic}/gu) || [];
  if (emoji.length >= 3) out.push(`Emoji utilisés comme icônes (${emoji.length})`);

  const hype = [...new Set((text.match(HYPE) || []).map(x => x.toLowerCase()))];
  if (hype.length) out.push(`Formules creuses ou texte de remplissage : ${hype.slice(0, 4).join(', ')}`);

  if (/repeat\(\s*3\s*,/.test(css) && /text-align\s*:\s*center/i.test(css) && /<(section|header)[^>]*class="[^"]*hero/i.test(s)) out.push('Hero centré + grille de 3 cartes (gabarit de landing)');

  const blur = (css.match(/backdrop-filter\s*:\s*blur/gi) || []).length;
  if (blur >= 3) out.push(`Effet verre dépoli répété (${blur} fois)`);

  const root = (css.match(/:root\s*\{[^}]*\}/g) || []).join('');
  const hexOutside = (css.replace(root, '').match(/#[0-9a-f]{6}\b/gi) || []).length;
  if (hexOutside > 12) out.push(`${hexOutside} couleurs en dur hors :root (tokens ignorés)`);

  if (/(animation|transition)\s*:/i.test(css) && !/prefers-reduced-motion/i.test(s)) out.push('Animations sans prefers-reduced-motion');

  const radii = [...new Set((css.match(/border-radius\s*:\s*([^;}]+)/gi) || []).map(x => x.split(':')[1].trim()))];
  const eyebrows = (css.match(/text-transform\s*:\s*uppercase[^}]*letter-spacing\s*:\s*0?\.\d+em|letter-spacing\s*:\s*0?\.\d+em[^}]*text-transform\s*:\s*uppercase/gi) || []).length;
  if (eyebrows >= 3) out.push(`Étiquettes en capitales espacées répétées (${eyebrows} règles) : tic « eyebrow »`);
  const arrows = (s.match(/<(a|button)\b[^>]*>[^<]*(→|&rarr;)\s*<\/(a|button)>/gi) || []).length;
  if (arrows >= 3) out.push(`« → » ajouté au texte de ${arrows} liens ou boutons`);
  const brackets = [...new Set(text.match(/\[\s?[A-ZÀ-Ü0-9][A-ZÀ-Ü0-9 ·:\/._-]{0,24}\s?\]/g) || [])];
  if (brackets.length >= 2) out.push(`Étiquettes entre crochets (${brackets.slice(0, 3).join(', ')}) : tic de maquette générée`);
  if (/transition\s*:\s*all\b/i.test(css)) out.push('transition: all (courbes et propriétés non choisies)');
  if (/#f[45]f[0-2]e[6-9a]/i.test(css) && /#d9775|#c96442|#cc785c|#d97757/i.test(css)) out.push('Crème + terracotta (silhouette IA la plus fréquente)');
  if (radii.length === 1 && /^(1[2-9]|2\d)px$/.test(radii[0]) && (css.match(/box-shadow/gi) || []).length >= 3) out.push(`Cartes arrondies ${radii[0]} + ombres partout (look « template »)`);
  return out;
}

const CRITIC_SYSTEM = `Tu es un détecteur de banal. On te montre UNE proposition d'interface (capture et code), la lecture que son designer s'était fixée, et la famille de design qu'il a choisie.

Ta seule question : cette proposition est-elle interchangeable, du « déjà-vu généré par IA », ou porte-t-elle vraiment sa lecture ?
- Juge-la contre SA lecture et les pièges de SA famille, pas contre ton goût ni contre un style idéal.
- Une proposition audacieuse, étrange, clivante, très dense ou très vide n'est PAS un défaut si elle est voulue par sa lecture. Ne la pousse jamais vers un design plus sage ou plus standard.
- Le banal, c'est : gabarit générique, choix par défaut non assumés, copy creuse, signature de la lecture absente du rendu, pièges listés de la famille.

Tu as aussi le concept du projet et « la version à battre » (ce qu'un simple prompt produirait). Une proposition qui lui ressemble est banale, même propre.
La liste anti-slop jointe décrit les choix par défaut de l'IA : un trait de la liste n'est un défaut que s'il arrive par réflexe, pas si la lecture l'appelle.
Sois exigeant : 3/10 de banalité est déjà beaucoup. Le niveau attendu est celui d'un studio primé, pas d'un gabarit soigné.
Pour une app, juge aussi le NIVEAU PRODUIT face aux écrans d'apps publiées joints : navigation, élément persistant, images, profondeur, transitions, contenu vivant. Une proposition propre mais plate, austère ou « maquette de site » n'est pas premium. Le verre d'une barre ou d'un lecteur flottant, de grandes images et une couleur tirée du contenu sont des codes produit, pas des tics d'IA.

Réponds uniquement par un bloc \`\`\`json :
{
  "banal": 0,            // 0 = singulière et fidèle à sa lecture, 10 = interchangeable
  "premium": 0,          // 0 = gabarit, 10 = niveau studio primé (typo, composition, matière, mouvement, finitions)
  "plus_fort_que_prompt_froid": true, // un simple prompt aurait-il donné aussi bien ?
  "moment_signature_visible": true,
  "niveau_vs_refs": 0,   // si des références de niveau sont jointes : 10 = tient la comparaison avec elles, 0 = amateur à côté
  "ecart_avec_refs": ["ce que les références font et que la proposition ne fait pas encore, précis (typo, rythme, matière, détail)"],
  "signes": ["zone : constat précis"],
  "sert_les_besoins": true, // si des besoins utilisateur sont joints : le rendu sert-il ces jobs, dans leurs contextes, sans geste ni lecture de trop ?
  "frictions": ["étape ou écran : ce qui coûte à la personne (geste en trop, action principale noyée, texte à lire en mouvement…)"],
  "fidele_a_la_lecture": true,
  "signature_visible": true,
  "domaines_faibles": ["1 à 3 domaines où l'exécution pèche, parmi : typographie, couleur, mise-en-page, mouvement, images, mobile, finitions, niveau-produit"],
  "ce_qui_est_propre": "ce qui la distingue, à préserver",
  "correctif": "2 à 4 corrections précises qui la rendraient plus elle-même (pas plus sage)"
}`;

export function parseCritique(text = '') {
  const raw = text.match(/```json\s*([\s\S]*?)```/i)?.[1] || text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  try {
    const j = JSON.parse(raw.replace(/\/\/[^\n]*/g, ''));
    if (j && typeof j === 'object' && 'banal' in j) return { ...j, domaines_faibles: [].concat(j.domaines_faibles || []).map(x => String(x).toLowerCase().trim()).filter(x => KNOWHOW_TOPICS.includes(x)), banal: Math.max(0, Math.min(10, Number(j.banal) || 0)), ...(j.niveau_vs_refs !== undefined && j.niveau_vs_refs !== null ? { niveau_vs_refs: Math.max(0, Math.min(10, Number(j.niveau_vs_refs) || 0)) } : {}), ...('premium' in j ? { premium: Math.max(0, Math.min(10, Number(j.premium) || 0)) } : {}) };
  } catch {}
  return null;
}

/**
 * Critique d'une proposition par un modèle (capture jointe si disponible).
 * @returns {Promise<{banal:number, signes:string[], correctif:string, signals:string[]}|null>}
 */
export async function critiqueProposal(provider, { html, png, reading, task, model, concept = '', rules = '', asked = [], refs = [], states = [], ux = '', uxRuns = [], options = {} }) {
  const signals = slopSignals(html);
  const fam = findFamily(reading?.famille);
  const prompt = `${concept.trim() ? `# Concept du projet\n\n${concept.trim()}\n\n` : ''}${rules.trim() ? `# Règles du projet (décisions de l'utilisateur : ne propose JAMAIS de correctif qui les contredise)\n\n${rules.trim().slice(0, 6000)}\n\n` : ''}${asked.length ? `# Corrections déjà demandées aux passes précédentes (appliquées : ne demande pas de les défaire)\n\n${asked.map(x => `- ${x}`).join('\n')}\n\n` : ''}# Demande\n\n${task}\n\n# Lecture que le designer s'était fixée\n\n\`\`\`json\n${JSON.stringify(reading || {}, null, 2)}\n\`\`\`\n\n` +
    (fam ? `# Famille choisie : ${fam.name}\n\n${fam.body}\n\n` : '') +
    (signals.length ? `# Signaux mécaniques relevés dans le code\n\n${signals.map(x => `- ${x}`).join('\n')}\n\n` : '') +
    `${knowhowBrief(['anti-slop'], { title: 'Liste anti-slop (repères, pas des interdits)' })}\n\n` +
    `# Code\n\n\`\`\`html\n${String(html).slice(0, 60_000)}\n\`\`\``;
  const refNote = refs.length ? `\n\n# Références de niveau (jointes en images)\n\nCe sont les meilleurs écrans d'apps publiées et sites trouvés par la recherche pour ce projet. Elles ne sont PAS un style à copier : elles fixent le niveau d'exécution attendu (typographie, rythme, matière, détails) et, pour les apps, le niveau PRODUIT : navigation, lecteur, densité, profondeur, images, finitions d'une vraie app de 2026. Une proposition austère, plate ou « maquette » face à elles n'est pas au niveau, même si elle est propre. Pose-toi la question : posée à côté d'elles, la proposition tient-elle ? Note-le dans niveau_vs_refs et liste précisément les écarts.\n${refs.map(r => `- ${r.label}`).join('\n')}` : '';
  const stateNote = states.length ? `\n\n# Parcours joué (${states.length} états capturés)\n\nLe prototype a été manipulé comme un utilisateur : les captures « État du parcours » montrent chaque écran, fiche, tiroir ou lecteur atteint. Juge l'ENSEMBLE du parcours, pas seulement l'ouverture : le moment signature est souvent dans un de ces états, et les défauts aussi.\n${states.map(s => `- ${s.label}`).join('\n')}` : '';
  const uxNote = ux.trim() ? `\n\n# Besoins utilisateur (travail UX du projet)\n\nLe design doit d'abord servir ces besoins, dans ces situations. Un écran beau qui ajoute un geste, cache l'action principale ou demande de lire quand les yeux sont occupés n'est PAS au niveau. Dis dans sert_les_besoins si le rendu sert ces jobs dans leurs contextes, et liste les frictions précises (étape, écran, ce qui coûte).\n\n${ux.trim().slice(0, 5000)}${uxRuns.length ? `\n\nFlux joués dans Chrome :\n${uxRuns.map(r => `- ${r.nom} : ${r.gestes}/${r.budget} geste(s)${r.ok ? '' : ', en échec'}`).join('\n')}` : ''}` : '';
  const text = await generate(provider, { system: CRITIC_SYSTEM, prompt: prompt + refNote + stateNote + uxNote, images: [...(png ? [{ ...png, label: 'Capture du rendu (la proposition jugée)' }] : []), ...states.map(s => ({ mime: s.mime, data: s.data, label: s.label })), ...refs.map(r => ({ ...r, label: `Référence de niveau : ${r.label}` }))], model, ...options });
  const c = parseCritique(text);
  return c ? { ...c, signals } : { banal: signals.length >= 3 ? 7 : signals.length * 2, signes: signals, correctif: '', signals, illisible: true };
}

/** Consigne de reprise : garder la lecture, corriger ce qui la rend banale. */
/**
 * La proposition passe-t-elle le seuil ? Banalité sous le seuil, niveau premium suffisant, et meilleure qu'un
 * prompt à froid. design.config.json → generation.criticThreshold (banal, défaut 4), generation.premiumMin (défaut 7).
 */
export function belowBar(c, { banal = 4, premium = 7, refs = 7 } = {}) {
  if (!c) return false;
  return c.banal >= banal || (c.premium !== undefined && c.premium < premium) || c.plus_fort_que_prompt_froid === false || c.sert_les_besoins === false
    || (c.niveau_vs_refs !== undefined && c.niveau_vs_refs !== null && Number(c.niveau_vs_refs) < refs);
}

/** Correctifs du critique sous forme de retour d'itération (pour les passes de finition). */
export const polishFeedback = c => [
  'Passe de finition demandée par le critique.',
  c.correctif && `Corrige : ${c.correctif}`,
  (c.ecart_avec_refs || []).length && `Écarts avec les références de niveau : ${c.ecart_avec_refs.join(' ; ')}`,
  (c.frictions || []).length && `Frictions pour l'utilisateur (à régler d'abord) : ${c.frictions.join(' ; ')}`,
  (c.signes || []).length && `Signes de banalité : ${c.signes.join(' ; ')}`,
  c.ce_qui_est_propre && `À préserver absolument : ${c.ce_qui_est_propre}`,
  (c.domaines_faibles || []).length && `Domaines à travailler : ${c.domaines_faibles.join(', ')}`,
].filter(Boolean).join('\n');

export const retryBrief = c => `\n\n# Retour du critique avant présentation\n\nTa première version n'est pas au niveau (banalité ${c.banal}/10${c.premium !== undefined ? `, niveau premium ${c.premium}/10` : ''}${c.plus_fort_que_prompt_froid === false ? ', pas meilleure qu\'un simple prompt' : ''}${c.moment_signature_visible === false ? ', moment signature absent' : ''}${c.niveau_vs_refs !== undefined ? `, niveau face aux références ${c.niveau_vs_refs}/10` : ''}) :${(c.ecart_avec_refs || []).length ? `\nÉcarts avec les références de niveau :\n${c.ecart_avec_refs.map(x => `- ${x}`).join('\n')}` : ''}\n${[...(c.signes || []), ...(c.signals || [])].map(x => `- ${x}`).join('\n')}\n\nÀ préserver : ${c.ce_qui_est_propre || 'ta lecture'}\nÀ corriger : ${c.correctif || 'les points ci-dessus'}\n\nGarde ta lecture et ta famille. Rends-la PLUS elle-même, pas plus sage.${knowhowBrief((c.domaines_faibles || []).slice(0, 2))}`;
