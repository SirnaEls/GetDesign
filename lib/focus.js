// Focus d'itération : avant de toucher un élément (le lecteur, une liste, un curseur…), on cherche comment les
// meilleures apps le font et on mesure sa composition sur le rendu réel. Sans ça, une itération applique le
// retour au pied de la lettre et la QA ne voit que les défauts : l'élément ne s'améliore jamais vraiment.
//
//   getdesign focus <fichier.html> "<élément>" [--selector ".ctrls"] [--clic "Al-Baqarah"]…
//     1. recherche ciblée : patterns connus de l'élément (apps à regarder, bibliothèques de composants,
//        principes), captures déjà dans le projet (design/research, moodboard) et dans la banque partagée ;
//     2. diagnostic de composition mesuré dans Chrome : rangée de contrôles sans hiérarchie, zone morte,
//        hiérarchie typographique timide, rythme irrégulier, alignements à 1-6 px près, cibles trop petites ;
//     3. fiche à remplir (design/work/focus/<nom>/fiche-NN.md) : refs regardées, pattern retenu,
//        3 à 5 améliorations priorisées dont au moins une appliquée.
//   getdesign focus valider <fichier>  : la fiche est remplie (iterate --file l'exige).
//
// inPageComposition est passée à la page par toString : aucune référence extérieure.
import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { join, basename, dirname, resolve, relative } from 'node:path';
import { createHash } from 'node:crypto';

/* ---------- 1. Catalogue de patterns par type d'élément ---------- */
// Les apps citées sont des pistes de captures à regarder, pas des vérités : on ne retient que ce qu'on a vu.
const HIG = p => ({ nom: 'Apple HIG', url: `https://developer.apple.com/design/human-interface-guidelines/${p}` });
const M3 = p => ({ nom: 'Material 3', url: `https://m3.material.io/components/${p}` });
const SHADCN = p => ({ nom: 'shadcn/ui', url: `https://ui.shadcn.com/docs/components/${p}` });

export const PATTERNS = [
  {
    id: 'transport', nom: 'Contrôles de lecture (transport)',
    match: /transport|contr[ôo]les? de lecture|lecteur|player|play|pause|saut|skip|15 ?s|30 ?s|avance|recul|pr[ée]c[ée]dent|suivant/i,
    refs: [
      { app: 'Apple Music', regarder: 'lecteur plein écran : 3 contrôles seulement, play nettement dominant, beaucoup d\'air entre eux' },
      { app: 'Apple Podcasts', regarder: 'sauts −15 / +30 de part et d\'autre du play ; précédent/suivant absents de la rangée' },
      { app: 'Overcast', regarder: 'sauts lisibles, vitesse et effets rangés sous la rangée principale' },
      { app: 'Pocket Casts', regarder: 'rangée principale à 3, actions secondaires dans une barre plus discrète' },
      { app: 'Spotify', regarder: 'rangée à 5 mais avec deux poids nets : play plein, les autres en glyphes fins' },
    ],
    bibliotheques: [HIG('playing-audio'), HIG('buttons')],
    principes: [
      'Au plus 3 contrôles du même rang ; au-delà, deux poids visibles (primaire / secondaire).',
      'Le play ≥ 1,6 × la taille visuelle des voisins ; secondaires en couleur atténuée.',
      'Écart entre contrôles ≥ 24 px sur mobile ; la rangée est centrée sur l\'axe du play.',
    ],
    micro: ['état pressé (échelle 0,92 + retour ressort)', 'morph play ↔ pause', 'saut : le chiffre tourne ou glisse d\'un cran'],
  },
  {
    id: 'progression', nom: 'Curseur de progression et temps',
    match: /curseur|progress|scrub|seek|slider|timeline|temps|dur[ée]e|chrono|barre de progression/i,
    refs: [
      { app: 'Apple Music', regarder: 'barre fine sans pastille au repos, qui épaissit au toucher ; temps écoulé / temps restant négatif' },
      { app: 'Apple Podcasts', regarder: 'chapitres marqués sur la barre, temps restant mis en avant' },
      { app: 'Overcast', regarder: 'temps en chiffres tabulaires, alignés aux bords de la barre' },
    ],
    bibliotheques: [HIG('sliders'), M3('sliders'), SHADCN('slider')],
    principes: [
      'Au repos, la barre est discrète (2 à 4 px) ; l\'affordance apparaît au toucher (épaisseur, pastille).',
      'Zone tactile ≥ 44 px même si la barre visible est fine.',
      'Temps en tabular-nums ; temps restant (−1:33) plus utile qu\'une durée totale.',
    ],
    micro: ['la barre s\'épaissit au toucher (ressort court)', 'le temps suit le doigt pendant le glissé', 'retour au relâché'],
  },
  {
    id: 'texte-synchro', nom: 'Texte synchronisé (paroles, versets, sous-titres)',
    match: /verset|paroles|lyrics|karaok|synchro|d[ée]fil|scroll|sous-titre|transcript|lecture guid/i,
    refs: [
      { app: 'Apple Music', regarder: 'paroles : ligne active grande et nette, suivantes atténuées et floues, défilement en ressort' },
      { app: 'Spotify', regarder: 'paroles sur fond de couleur, ligne active pleine, reprise du suivi après défilement manuel' },
      { app: 'Speechify', regarder: 'surlignage du mot en cours, bouton pour revenir à la voix' },
      { app: 'Tarteel', regarder: 'verset en cours dans le domaine, numérotation, suivi mot à mot' },
    ],
    bibliotheques: [HIG('scroll-views')],
    principes: [
      'Ligne active posée au tiers haut ; les suivantes restent lisibles (≥ 35 % d\'opacité), pas fantômes.',
      'Le texte descend jusqu\'aux contrôles : pas de bande vide entre le texte et la barre.',
      'Défilement manuel = suivi suspendu, avec un retour explicite à la voix.',
    ],
    micro: ['ligne active qui grossit/éclaircit en ressort', 'flou progressif des lignes lointaines', 'bouton « revenir » qui glisse depuis le bas'],
  },
  {
    id: 'liste', nom: 'Liste et lignes',
    match: /liste|list|ligne|rang[ée]e|sourates?|playlist|catalogue|biblioth[èe]que|r[ée]citateurs?|items?/i,
    refs: [
      { app: 'Things', regarder: 'lignes sans filets, rythme par l\'espacement, une seule métadonnée par ligne' },
      { app: 'Apple Music', regarder: 'bibliothèque : titre + sous-titre, numérotation discrète, ligne en cours marquée' },
      { app: 'Flighty', regarder: 'données denses mais hiérarchisées, chiffres tabulaires alignés à droite' },
    ],
    bibliotheques: [HIG('lists-and-tables'), M3('lists')],
    principes: ['Une ligne = 1 information forte + 1 faible ; le reste au détail.', 'Hauteur de ligne constante, alignements sur une seule colonne de départ.', 'État en cours visible sans badge fluo.'],
    micro: ['surbrillance au toucher', 'apparition en cascade courte (≤ 30 ms par ligne)', 'glisser pour action'],
  },
  {
    id: 'en-tete', nom: 'En-tête et titre',
    match: /en-?t[êe]te|header|titre|navbar|barre du haut|hero|h[ée]ros/i,
    refs: [
      { app: 'Apple Music', regarder: 'grand titre qui se replie en titre compact au défilement' },
      { app: 'Things', regarder: 'titre monumental, une seule action à droite' },
      { app: 'Flighty', regarder: 'en-tête qui porte l\'information principale, pas un décor' },
    ],
    bibliotheques: [HIG('navigation-bars'), HIG('toolbars')],
    principes: ['Le titre est le point focal ou il s\'efface : jamais entre les deux.', 'Au plus 1 action à gauche et 2 à droite.'],
    micro: ['grand titre → titre compact au défilement', 'voile qui apparaît sous la barre au défilement'],
  },
  {
    id: 'navigation', nom: 'Onglets et navigation',
    match: /onglet|tab ?bar|tabs?\b|navigation|menu|segment/i,
    refs: [
      { app: 'Apple Music', regarder: 'barre d\'onglets translucide, 4 à 5 entrées, libellés courts' },
      { app: 'Opal', regarder: 'navigation minimale, un seul état actif marqué par la couleur' },
    ],
    bibliotheques: [HIG('tab-bars'), HIG('segmented-controls'), M3('navigation-bar')],
    principes: ['3 à 5 entrées ; état actif par la couleur ou la graisse, pas par un fond plein.', 'Voile sous la barre.'],
    micro: ['indicateur qui glisse d\'un onglet à l\'autre', 'retour haptique visuel au toucher'],
  },
  {
    id: 'flottant', nom: 'Mini-lecteur et éléments flottants',
    match: /mini|flottant|floating|pilule|barre du bas|bottom bar|fab\b/i,
    refs: [
      { app: 'Apple Music', regarder: 'mini-lecteur au-dessus des onglets, pochette + titre + 2 contrôles, ouverture en ressort' },
      { app: 'Spotify', regarder: 'mini-lecteur teinté par la couleur du contenu, progression en filet' },
    ],
    bibliotheques: [HIG('materials')],
    principes: ['Toujours un voile derrière ; la liste garde une marge basse.', 'Au plus 2 contrôles dans la pilule.'],
    micro: ['transition partagée mini → plein écran', 'filet de progression en bas de la pilule'],
  },
  {
    id: 'etat-vide', nom: 'État vide, erreur, chargement',
    match: /vide|empty|erreur|error|chargement|loading|skeleton|hors[- ]ligne|offline/i,
    refs: [
      { app: 'Things', regarder: 'état vide calme : une phrase, une action, pas d\'illustration générique' },
      { app: 'Flighty', regarder: 'erreurs expliquées avec l\'action pour s\'en sortir' },
    ],
    bibliotheques: [HIG('loading'), M3('progress-indicators')],
    principes: ['Une phrase utile + une action ; jamais une illustration générique.', 'Le squelette reprend la géométrie exacte du contenu.'],
    micro: ['fondu du squelette vers le contenu', 'apparition de l\'erreur sans saut de mise en page'],
  },
  {
    id: 'fiche', nom: 'Fiche, détail, carte',
    match: /fiche|carte|card|d[ée]tail|profil|page (du |de )?/i,
    refs: [
      { app: 'Apple Music', regarder: 'page artiste : héros, action principale, puis listes' },
      { app: 'Flighty', regarder: 'fiche de vol : une donnée héroïque, le reste en grille calme' },
    ],
    bibliotheques: [HIG('layout')],
    principes: ['Un héros, une action principale, puis le détail.', 'Pas de carte dans une carte.'],
    micro: ['transition partagée depuis la ligne de liste', 'en-tête qui se replie'],
  },
  {
    id: 'feuille', nom: 'Feuille, modale, menu',
    match: /feuille|sheet|modale?|dialog|popover|menu contextuel|tiroir|drawer/i,
    refs: [
      { app: 'Apple Music', regarder: 'feuilles à poignée, détentes moyenne/grande' },
      { app: 'Things', regarder: 'menus courts, actions destructrices séparées' },
    ],
    bibliotheques: [HIG('sheets'), M3('bottom-sheets'), SHADCN('drawer')],
    principes: ['Une feuille = une tâche ; détente moyenne par défaut.', 'Fond assombri léger, coins cohérents avec le reste.'],
    micro: ['ressort d\'ouverture, geste de fermeture vers le bas', 'fond qui recule légèrement'],
  },
  {
    id: 'recherche', nom: 'Recherche et filtres',
    match: /recherche|search|filtre|filter/i,
    refs: [{ app: 'Apple Music', regarder: 'champ en haut, suggestions puis résultats groupés' }, { app: 'Things', regarder: 'recherche rapide plein écran' }],
    bibliotheques: [HIG('search-fields'), M3('search')],
    principes: ['Le champ se remplit sans saut de mise en page ; résultats groupés par type.'],
    micro: ['ouverture du champ en ressort', 'résultats qui apparaissent en fondu court'],
  },
  {
    id: 'bouton', nom: 'Bouton principal et actions',
    match: /bouton|button|cta|action principale|appel [àa] l'action/i,
    refs: [{ app: 'Opal', regarder: 'une seule action pleine par écran' }, { app: 'Things', regarder: 'actions secondaires en texte' }],
    bibliotheques: [HIG('buttons'), M3('buttons'), SHADCN('button')],
    principes: ['Une seule action pleine par écran ; les autres en texte ou en contour.'],
    micro: ['état pressé', 'chargement dans le bouton sans changer sa largeur'],
  },
  {
    id: 'donnees', nom: 'Données et graphiques',
    match: /graph|chart|stat|donn[ée]es|progression|streak|s[ée]rie|historique/i,
    refs: [{ app: 'Flighty', regarder: 'une donnée héroïque, chiffres tabulaires' }, { app: 'Opal', regarder: 'graphe minimal, une seule couleur d\'accent' }],
    bibliotheques: [HIG('charts')],
    principes: ['Une donnée héroïque ; le graphe soutient, il ne décore pas.'],
    micro: ['tracé progressif à l\'apparition', 'valeur qui suit le doigt'],
  },
];

const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const slugOf = s => fold(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'element';
const appSlug = s => fold(s).replace(/[^a-z0-9]+/g, '');

/** Types d'élément concernés par la demande (« le lecteur : temps, sauts 15 s, scroll des versets » → 3 types). */
export function patternsFor(element) {
  const hit = PATTERNS.filter(p => p.match.test(element));
  return hit.length ? hit : [];
}

/** Captures déjà présentes dans le projet : design/research/<dossier>/<app>-N.jpg et moodboard. */
export function localCaptures(design, apps) {
  const out = [];
  const rdir = join(design, 'research');
  const want = new Map(apps.map(a => [appSlug(a), a]));
  if (existsSync(rdir)) for (const sub of readdirSync(rdir)) {
    const d = join(rdir, sub);
    if (!statSync(d).isDirectory()) continue;
    for (const f of readdirSync(d)) {
      if (!/\.(png|jpe?g|webp)$/i.test(f)) continue;
      const key = f.replace(/[-_]?\d*\.(png|jpe?g|webp)$/i, '').replace(/[^a-z0-9]/gi, '').toLowerCase();
      if (want.has(key)) out.push({ app: want.get(key), path: relative(dirname(design), join(d, f)) });
    }
  }
  return out;
}

/** Références du moodboard qui parlent de l'élément. */
export function moodboardMatches(design, element) {
  const p = join(design, 'moodboard', 'refs.json');
  if (!existsSync(p)) return [];
  let refs = [];
  try { refs = JSON.parse(readFileSync(p, 'utf8')).refs || []; } catch { return []; }
  const words = fold(element).split(/[^a-z0-9]+/).filter(w => w.length > 3);
  return refs.filter(r => r.image && r.verdict !== 'avoid' && words.some(w => fold(`${r.title} ${r.screen} ${r.note} ${(r.patterns || []).join(' ')} ${(r.tags || []).join(' ')}`).includes(w)))
    .slice(0, 8).map(r => ({ title: r.title, path: relative(dirname(design), join(design, 'moodboard', r.image)) }));
}

/* ---------- 2. Diagnostic de composition, mesuré dans la page ---------- */

export function inPageComposition({ selector } = {}) {
  const vw = innerWidth, vh = innerHeight;
  const root = selector ? document.querySelector(selector) : document.body;
  if (!root) return { error: `Aucun élément pour « ${selector} »` };
  const alpha = c => { const m = String(c).match(/rgba?\(([^)]+)\)/); if (!m) return 1; const p = m[1].split(/[ ,/]+/).filter(Boolean); return p.length > 3 ? parseFloat(p[3]) : 1; };
  const effOpacity = el => { let o = 1; for (let e = el; e && e.nodeType === 1; e = e.parentElement) o *= Number(getComputedStyle(e).opacity); return o; };
  const shown = el => {
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) < 0.05) return false; }
    const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0;
  };
  const onScreen = r => r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw;
  const desc = el => { const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 2) : []; return `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${cls.length ? '.' + cls.join('.') : ''}`; };
  const label = el => (el.getAttribute('aria-label') || el.innerText || el.title || desc(el)).trim().replace(/\s+/g, ' ').slice(0, 28);
  const R = root.getBoundingClientRect();
  const zone = { left: Math.max(0, R.left), top: Math.max(0, R.top), right: Math.min(vw, R.right), bottom: Math.min(vh, R.bottom) };
  const inZone = r => r.left >= zone.left - 1 && r.right <= zone.right + 1 && r.top >= zone.top - 1 && r.bottom <= zone.bottom + 1;
  const diag = [];

  // Atomes : textes, contrôles, médias visibles.
  const texts = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!n.nodeValue.trim() || !el || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|OPTION)$/.test(el.tagName) || !shown(el)) continue;
    const range = document.createRange(); range.selectNodeContents(n);
    const r = range.getBoundingClientRect();
    if (r.width < 2 || !onScreen(r)) continue;
    const s = getComputedStyle(el);
    texts.push({ el, size: parseFloat(s.fontSize), weight: Number(s.fontWeight) || 400, op: effOpacity(el) * alpha(s.color), r, text: n.nodeValue.trim().slice(0, 28) });
  }
  const CTRL = 'a[href],button,input:not([type=hidden]),select,textarea,[role=button],[role=slider],[role=tab]';
  const controls = [...document.querySelectorAll(CTRL)].filter(el => shown(el) && onScreen(el.getBoundingClientRect()));
  const media = [...document.querySelectorAll('img,svg,canvas,video,picture')].filter(el => shown(el) && !el.closest('svg svg') && (() => { const r = el.getBoundingClientRect(); return r.width >= 12 && r.height >= 12 && onScreen(r); })());

  // Poids visuel d'un contrôle : son fond s'il en a un, sinon son plus grand glyphe ou sa taille de texte.
  const weightOf = el => {
    const s = getComputedStyle(el), r = el.getBoundingClientRect();
    const filled = alpha(s.backgroundColor) > 0.15 || (s.backgroundImage !== 'none' && !/^url/.test(s.backgroundImage) ? true : false) || parseFloat(s.borderWidth) > 0;
    if (filled) return { size: Math.max(r.width, r.height), filled: true };
    const g = [...el.querySelectorAll('svg,img')].map(x => x.getBoundingClientRect()).sort((a, b) => b.width * b.height - a.width * a.height)[0];
    if (g) return { size: Math.max(g.width, g.height), filled: false };
    return { size: parseFloat(s.fontSize) * 1.2, filled: false };
  };

  // a. Rangées de contrôles : hiérarchie et respiration.
  const zc = controls.filter(el => inZone(el.getBoundingClientRect()));
  const rows = [];
  for (const el of zc.sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)) {
    const r = el.getBoundingClientRect(), cy = (r.top + r.bottom) / 2;
    if (r.width > vw * 0.6) continue; // un curseur pleine largeur n'est pas un bouton de rangée
    const row = rows.find(x => Math.abs(x.cy - cy) < 10);
    if (row) row.items.push(el); else rows.push({ cy, items: [el] });
  }
  const rowInfo = [];
  for (const row of rows.filter(x => x.items.length >= 3)) {
    const w = row.items.map(weightOf), sizes = w.map(x => x.size).sort((a, b) => b - a);
    const rects = row.items.map(e => e.getBoundingClientRect());
    const gaps = rects.slice(1).map((r, i) => Math.round(r.left - rects[i].right));
    const visGaps = row.items.slice(1).map((e, i) => { const a = weightOf(row.items[i]), b = weightOf(e); const ra = rects[i], rb = rects[i + 1]; return Math.round((rb.left + rb.width / 2 - b.size / 2) - (ra.left + ra.width / 2 + a.size / 2)); });
    const median = sizes[Math.floor(sizes.length / 2)];
    const sameWeight = w.filter(x => !x.filled && Math.abs(x.size - median) / median < 0.2).length;
    const ratio = sizes[1] ? sizes[0] / sizes[1] : 9;
    const info = { y: Math.round(row.cy), n: row.items.length, labels: row.items.map(label), sizes: w.map(x => Math.round(x.size)), filled: w.map(x => x.filled), gaps, visGaps, ratio: Math.round(ratio * 100) / 100 };
    rowInfo.push(info);
    if (row.items.length >= 4 && sameWeight >= 4) diag.push({ priorite: 1, code: 'rangee-plate', constat: `Rangée de ${row.items.length} contrôles dont ${sameWeight} au même poids visuel (${info.sizes.join(' / ')} px) : l'œil ne sait pas lesquels comptent`, piste: 'Deux poids nets : garder 3 contrôles au premier rang, passer les autres en secondaire (plus petits, couleur atténuée) ou les sortir de la rangée' });
    if (ratio < 1.5 && w.some(x => x.filled)) diag.push({ priorite: 2, code: 'primaire-timide', constat: `Le contrôle principal de la rangée n'est que ${info.ratio} × le suivant`, piste: 'Primaire ≥ 1,6 × ses voisins, ou voisins réduits' });
    const minVis = Math.min(...visGaps);
    if (minVis < 20) diag.push({ priorite: 2, code: 'rangee-serree', constat: `Glyphes de la rangée à ${minVis} px les uns des autres (marge visible)`, piste: 'Au moins 24 px d\'air visible entre glyphes, ou moins de contrôles' });
  }

  // b. Hiérarchie typographique dans la zone.
  const zt = texts.filter(t => inZone(t.r) && t.op > 0.25);
  const sizes = [...new Set(zt.map(t => Math.round(t.size)))].sort((a, b) => b - a);
  if (sizes.length >= 2) {
    const r = sizes[0] / sizes[1];
    if (r < 1.25 && zt.length > 2) diag.push({ priorite: 2, code: 'hierarchie-timide', constat: `Taille maximale ${sizes[0]} px contre ${sizes[1]} px au niveau suivant (× ${r.toFixed(2)})`, piste: 'Un niveau dominant (≥ 1,5 ×) ou une différence de graisse franche' });
  }
  if (sizes.length > 5) diag.push({ priorite: 3, code: 'trop-de-tailles', constat: `${sizes.length} tailles de texte dans la zone (${sizes.join(', ')} px)`, piste: 'Ramener à 3 ou 4 niveaux de l\'échelle' });

  // c. Zones mortes : bandes horizontales sans rien de visible (dans la vue).
  const atoms = [...texts.filter(t => t.op > 0.15).map(t => ({ r: t.r, what: `« ${t.text} »` })), ...controls.map(e => ({ r: e.getBoundingClientRect(), what: label(e) })), ...media.map(e => ({ r: e.getBoundingClientRect(), what: desc(e) }))]
    .map(a => ({ ...a, top: Math.max(0, a.r.top), bottom: Math.min(vh, a.r.bottom) })).filter(a => a.bottom > a.top).sort((a, b) => a.top - b.top);
  const dead = [];
  let cur = 0, prev = 'le haut de l\'écran';
  for (const a of atoms) {
    if (a.top - cur > vh * 0.12) dead.push({ from: Math.round(cur), to: Math.round(a.top), h: Math.round(a.top - cur), between: `${prev} et ${a.what}` });
    if (a.bottom > cur) { cur = a.bottom; prev = a.what; }
  }
  for (const d of dead) {
    const overlapsZone = d.to > zone.top - vh * 0.1 && d.from < zone.bottom + vh * 0.1;
    diag.push({ priorite: overlapsZone ? 1 : 2, code: 'zone-morte', constat: `Bande vide de ${d.h} px (${Math.round(d.h / vh * 100)} % de l'écran) entre ${d.between}`, piste: 'Donner une raison à ce vide (point focal qui respire) ou le récupérer : rapprocher, agrandir le contenu principal' });
  }
  // Texte quasi invisible (fantôme) : souvent un fondu trop fort.
  const ghosts = texts.filter(t => inZone(t.r) && t.op < 0.3 && t.op > 0.02 && t.size >= 16);
  if (ghosts.length) diag.push({ priorite: 2, code: 'texte-fantome', constat: `${ghosts.length} texte(s) lisible(s) affiché(s) sous 30 % d'opacité (ex. « ${ghosts[0].text} »)`, piste: 'Le texte qui suit reste lisible (≥ 35 %) ; atténuer par la taille ou le flou plutôt que tout éteindre' });

  // d. Rythme vertical des blocs de la zone.
  const blocks = [...root.children].filter(shown).map(e => e.getBoundingClientRect()).filter(r => r.height > 4).sort((a, b) => a.top - b.top);
  const vgaps = blocks.slice(1).map((r, i) => Math.round(r.top - blocks[i].bottom)).filter(g => g >= 0);
  const distinct = [...new Set(vgaps)];
  if (vgaps.length >= 3 && distinct.length > Math.max(3, vgaps.length * 0.7)) diag.push({ priorite: 3, code: 'rythme-irregulier', constat: `Écarts verticaux tous différents entre les blocs (${vgaps.join(', ')} px)`, piste: '2 ou 3 écarts de l\'échelle seulement : serré dans un groupe, large entre les groupes' });

  // e. Alignements à quelques pixels près.
  const lefts = [...zt.map(t => t.r.left), ...zc.map(e => e.getBoundingClientRect().left)].map(Math.round).sort((a, b) => a - b);
  const near = [];
  for (let i = 1; i < lefts.length; i++) { const d = lefts[i] - lefts[i - 1]; if (d >= 1 && d <= 5) near.push(`${lefts[i - 1]} / ${lefts[i]}`); }
  if (near.length) diag.push({ priorite: 3, code: 'alignement-approx', constat: `Bords gauches presque alignés (${[...new Set(near)].slice(0, 4).join(', ')} px)`, piste: 'Aligner exactement sur une même colonne de départ' });

  // f. Cibles tactiles dans la zone.
  const small = zc.filter(e => { const r = e.getBoundingClientRect(); return r.width < 44 || r.height < 44; });
  if (small.length && vw < 700) diag.push({ priorite: 1, code: 'cible-petite', constat: `${small.length} contrôle(s) sous 44 px (${small.slice(0, 3).map(label).join(', ')})`, piste: 'Zone tactile ≥ 44 px, même si le glyphe reste petit' });

  // g. Point focal de la zone : le plus gros élément visuel domine-t-il ?
  const masses = [...zt.map(t => ({ what: `« ${t.text} »`, m: t.size * t.size * Math.max(1, t.r.width / t.size) * (t.weight / 400) })), ...zc.map(e => { const w = weightOf(e); return { what: label(e), m: w.size * w.size * (w.filled ? 2 : 1) }; })].sort((a, b) => b.m - a.m);
  const focal = masses[0] ? { what: masses[0].what, ratio: masses[1] ? Math.round(masses[0].m / masses[1].m * 10) / 10 : 9 } : null;
  if (focal && focal.ratio < 1.3 && masses.length > 3) diag.push({ priorite: 2, code: 'focal-dilue', constat: `Aucun élément ne domine la zone (${masses[0].what} ≈ ${masses[1].what})`, piste: 'Choisir le point focal et le pousser ; réduire ce qui lui fait concurrence' });

  diag.sort((a, b) => a.priorite - b.priorite);
  return { selector: selector || 'body', zone: { x: Math.round(zone.left), y: Math.round(zone.top), width: Math.round(zone.right - zone.left), height: Math.round(zone.bottom - zone.top) }, rows: rowInfo, sizes, dead, focal, diagnostics: diag };
}

/* ---------- 3. Lancer un focus : rendu, clics, mesures, captures, fiche ---------- */

const keyOf = file => basename(file).replace(/\.html?$/i, '');
export const focusDir = (design, file) => join(design, 'work', 'focus', keyOf(file));
const hashOf = file => createHash('sha1').update(readFileSync(file)).digest('hex').slice(0, 12);

function fichesOf(design, file) {
  const d = focusDir(design, file);
  if (!existsSync(d)) return [];
  return readdirSync(d).filter(f => /^fiche-\d+\.md$/.test(f)).sort();
}

/** Clique un élément par sélecteur CSS ou par texte / aria-label (le plus petit élément cliquable qui commence par ce texte). */
function inPageClick(target) {
  let el = null;
  try { el = document.querySelector(target); } catch {}
  if (!el) {
    const t = target.trim().toLowerCase();
    const cands = [...document.querySelectorAll('a,button,[role=button],[onclick],[data-go],[data-a],li,[tabindex]')].filter(e => {
      const r = e.getBoundingClientRect(); if (!r.width || !r.height) return false;
      const s = getComputedStyle(e); if (s.visibility === 'hidden' || s.display === 'none') return false;
      const txt = (e.getAttribute('aria-label') || e.innerText || '').trim().toLowerCase().replace(/\s+/g, ' ');
      return txt.startsWith(t) || txt.includes(t);
    });
    // Un vrai contrôle avant son conteneur (cliquer un <li> ne déclenche pas le bouton qu'il contient).
    const ctl = e => e.matches('a,button,[role=button]') ? 0 : 1;
    el = cands.sort((a, b) => ctl(a) - ctl(b) || (a.innerText || '').length - (b.innerText || '').length)[0] || null;
  }
  if (!el) return false;
  el.scrollIntoView({ block: 'center' });
  el.click();
  return true;
}

/**
 * Focus sur un élément d'un rendu.
 * @param {string} design dossier design/
 * @param {string} file fichier HTML
 * @param {string} element ce qu'on améliore (« transport du lecteur », « curseur de progression »…)
 * @param {{selector?: string, clicks?: string[], viewport?: object, log?: Function}} opts
 */
export async function runFocus(design, file, element, { selector, clicks = [], viewport = { width: 390, height: 844 }, waitMs = 900, log = () => {}, bankSearch } = {}) {
  if (!element?.trim()) throw new Error('Dis quel élément tu améliores : getdesign focus <fichier> "transport du lecteur"');
  const abs = resolve(file);
  if (!existsSync(abs)) throw new Error(`Fichier introuvable : ${file}`);
  const { serveForCheck } = await import('./check.js');
  const { launchBrowser } = await import('./cdp.js');
  const { setViewport, goto, SETTLE, sleep } = await import('./scrape.js');
  const dir = focusDir(design, abs);
  mkdirSync(dir, { recursive: true });
  const n = String(fichesOf(design, abs).length + 1).padStart(2, '0');
  const srv = await serveForCheck({ root: dirname(abs), design });
  const browser = await launchBrowser();
  let comp, shots = {};
  try {
    const p = await browser.page();
    await setViewport(p, { ...viewport, mobile: viewport.width < 700, deviceScaleFactor: 2 });
    await goto(p, `${srv.url}/${encodeURIComponent(basename(abs))}`, { waitMs: 300, timeoutMs: 45_000 });
    await p.eval(SETTLE, 20_000).catch(() => {});
    await sleep(500);
    for (const c of clicks) {
      // L'élément peut arriver après un chargement de données : on réessaie jusqu'à 6 s.
      let ok = false;
      for (let t = 0; t < 12 && !ok; t++) { ok = await p.eval(`(${inPageClick})(${JSON.stringify(c)})`).catch(() => false); if (!ok) await sleep(500); }
      if (!ok) throw new Error(`Clic impossible : rien ne correspond à « ${c} » (sélecteur CSS, texte ou aria-label)`);
      log(`  • clic : ${c}`);
      await sleep(waitMs);
      await p.eval(SETTLE, 10_000).catch(() => {});
    }
    comp = await p.eval(`(${inPageComposition})(${JSON.stringify({ selector })})`, 30_000);
    if (comp.error) throw new Error(comp.error);
    const full = await p.send('Page.captureScreenshot', { format: 'png' }, 30_000);
    writeFileSync(join(dir, `ecran-${n}.png`), Buffer.from(full.data, 'base64'));
    shots.ecran = `ecran-${n}.png`;
    if (selector && comp.zone.width > 0 && comp.zone.height > 0) {
      const z = await p.send('Page.captureScreenshot', { format: 'png', clip: { ...comp.zone, scale: 1 } }, 30_000);
      writeFileSync(join(dir, `zone-${n}.png`), Buffer.from(z.data, 'base64'));
      shots.zone = `zone-${n}.png`;
    }
  } finally { await browser.close?.(); await srv.close(); }

  const kinds = patternsFor(element);
  const apps = [...new Set(kinds.flatMap(k => k.refs.map(r => r.app)))];
  const local = localCaptures(design, apps);
  const mood = moodboardMatches(design, element);
  let bank = [];
  if (bankSearch) { try { bank = bankSearch(element); } catch { bank = []; } }
  const data = { n: Number(n), at: new Date().toISOString(), file: relative(design, abs), hash: hashOf(abs), element, selector: selector || '', clicks, kinds: kinds.map(k => k.id), shots, composition: comp, local, moodboard: mood, bank };
  writeFileSync(join(dir, `mesures-${n}.json`), JSON.stringify(data, null, 2));
  const fiche = join(dir, `fiche-${n}.md`);
  writeFileSync(fiche, ficheTemplate(data, kinds));
  return { dir, fiche, data, kinds };
}

/** Fiche à remplir : la recherche proposée, le diagnostic mesuré, puis ce que Claude a vu et décidé. */
export function ficheTemplate(d, kinds) {
  const L = [];
  L.push(`# Focus ${String(d.n).padStart(2, '0')} : ${d.element}`, '', `Fichier : ${d.file} · ${d.at.slice(0, 16).replace('T', ' ')}${d.selector ? ` · zone \`${d.selector}\`` : ''}`, '');
  L.push(`Captures du rendu : ${[d.shots.ecran, d.shots.zone].filter(Boolean).join(', ')} (dans ce dossier)`, '');
  L.push('## Recherche proposée (à regarder AVANT de toucher au code)', '');
  if (!kinds.length) L.push('Aucun type d\'élément reconnu : cherche toi-même 3 apps qui font ce geste au plus haut niveau.', '');
  for (const k of kinds) {
    L.push(`### ${k.nom}`);
    for (const r of k.refs) L.push(`- ${r.app} : ${r.regarder}`);
    L.push(`- Bibliothèques : ${k.bibliotheques.map(b => `[${b.nom}](${b.url})`).join(' · ')}`);
    L.push(`- Principes : ${k.principes.join(' ')}`);
    L.push(`- Micro-interactions à envisager : ${k.micro.join(' ; ')}`, '');
  }
  if (d.local.length) { L.push('Captures déjà dans le projet :'); for (const c of d.local) L.push(`- ${c.path} (${c.app})`); L.push(''); }
  if (d.moodboard.length) { L.push('Moodboard :'); for (const c of d.moodboard) L.push(`- ${c.path} (${c.title})`); L.push(''); }
  if (d.bank.length) { L.push('Banque partagée :'); for (const b of d.bank) L.push(`- ${b}`); L.push(''); }
  if (!d.local.length) L.push('Aucune capture de ces apps dans le projet : `getdesign apps search "<app>"` puis `getdesign apps add <id> --why "…"`, ou `getdesign scrape <url>` pour une bibliothèque de composants. Si le réseau de la session bloque, lance-le sur la machine de l\'utilisateur (Remote Control) et range les fichiers dans design/research/refs-<date>/.', '');
  L.push('## Diagnostic de composition (mesuré)', '');
  const dg = d.composition.diagnostics || [];
  if (!dg.length) L.push('Rien de mesurable : regarde quand même la capture (hiérarchie, espacement, point focal, micro-interactions).');
  for (const x of dg) L.push(`- [P${x.priorite}] ${x.code} : ${x.constat}. Piste : ${x.piste}.`);
  for (const r of d.composition.rows || []) L.push(`- Rangée y=${r.y} : ${r.labels.join(' · ')} — tailles ${r.sizes.join('/')} px, air visible ${r.visGaps.join('/')} px`);
  L.push('', '<!-- À REMPLIR : la validation lit les trois sections ci-dessous. -->', '');
  L.push('## Refs regardées', '', '<!-- Une ligne par capture VUE : - [x] chemin/vers/capture.jpg : ce que j\'y prends (au moins 3, chemins réels) -->', '');
  L.push('## Pattern retenu', '', '<!-- La mécanique empruntée, transposée à la base visuelle actuelle (sans changer de direction). -->', '');
  L.push('## Améliorations (3 à 5, priorisées)', '', '<!-- 1. [appliquée] … (au moins une appliquée par défaut) ; 2. [proposée] … -->', '');
  return L.join('\n');
}

const section = (md, title) => {
  const m = md.split(/^## /m).find(s => fold(s).startsWith(fold(title)));
  return m ? m.slice(m.indexOf('\n') + 1).replace(/<!--[\s\S]*?-->/g, '').trim() : '';
};

/** Lit la dernière fiche d'un fichier et vérifie qu'elle est remplie. */
export function validateFocus(design, file) {
  const abs = resolve(file);
  const fiches = fichesOf(design, abs);
  if (!fiches.length) return { ok: false, why: [`Pas de focus pour ${basename(abs)} : getdesign focus ${relative(process.cwd(), abs)} "<élément touché>" (sur la version de départ)`], fiche: null };
  const fiche = join(focusDir(design, abs), fiches.at(-1));
  const md = readFileSync(fiche, 'utf8');
  const project = dirname(design);
  const why = [];
  const refs = section(md, 'Refs regardées').split('\n').map(l => l.match(/^\s*-\s*\[x\]\s*(\S+)\s*:\s*(.+)$/i)).filter(Boolean);
  const real = refs.filter(m => [resolve(project, m[1]), resolve(design, m[1]), resolve(m[1]), resolve(dirname(fiche), m[1])].some(existsSync) && m[2].trim().length >= 10);
  if (real.length < 3) why.push(`${real.length} capture(s) regardée(s) avec un chemin réel et une note (« - [x] chemin : ce que j'y prends ») : il en faut 3`);
  const pattern = section(md, 'Pattern retenu');
  if (pattern.length < 20) why.push('Pattern retenu vide : quelle mécanique empruntes-tu, et comment elle se transpose ici ?');
  const items = section(md, 'Améliorations').split('\n').filter(l => /^\s*(\d+[.)]|-)\s+/.test(l));
  if (items.length < 3 || items.length > 5) why.push(`${items.length} amélioration(s) listée(s) : il en faut 3 à 5, priorisées`);
  if (!items.some(l => /\[appliqu[ée]e\]/i.test(l))) why.push('Aucune amélioration marquée [appliquée] : applique au moins la première par défaut');
  const mes = join(focusDir(design, abs), fiches.at(-1).replace('fiche-', 'mesures-').replace(/\.md$/, '.json'));
  const before = existsSync(mes) ? JSON.parse(readFileSync(mes, 'utf8')).hash : null;
  if (before && before === hashOf(abs)) why.push('Le fichier n\'a pas changé depuis le focus : applique au moins une amélioration avant de valider');
  return { ok: !why.length, why, fiche, refs: real.map(m => m[1]), pattern, items: items.map(l => l.replace(/^\s*(\d+[.)]|-)\s+/, '').trim()) };
}

export function formatFocus(r) {
  const d = r.data, L = [`Focus ${String(d.n).padStart(2, '0')} : ${d.element} (${d.file})`];
  L.push(`Types reconnus : ${r.kinds.map(k => k.nom).join(', ') || 'aucun'}`);
  const dg = d.composition.diagnostics || [];
  L.push(`Diagnostic de composition : ${dg.length} point(s)`);
  for (const x of dg) L.push(`  [P${x.priorite}] ${x.constat}`);
  if (d.local.length) L.push(`Captures du projet à regarder : ${d.local.length} (${[...new Set(d.local.map(c => c.app))].join(', ')})`);
  else L.push('Aucune capture de ces apps dans le projet : à récupérer (voir la fiche).');
  return L.join('\n');
}
