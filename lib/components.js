// Composants de l'app tirés de la direction retenue : un modèle découpe la proposition adoptée en composants
// réutilisables (design/components/<nom>.html), chacun rendu avec les tokens du projet. L'onglet Composants
// du Studio montre alors les vrais composants de l'app, plus des exemples génériques.
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { readConfig, readJson, loadEnv, isTemplateComponent } from './context.js';
import { generate, DEFAULT_MODELS, PROVIDERS, availableProviders } from './models.js';
import { generationOptions } from './compare.js';

const SYSTEM = `Tu es designer système. On te donne l'interface retenue pour une app (HTML). Tu en extrais les composants réutilisables, tels qu'ils y sont dessinés : tu ne les redessines pas, tu ne les rends pas plus « standards ».

Pour chaque composant (5 à 10 : boutons, champs, cartes, éléments de liste, navigation, lecteur, badges… selon ce que l'écran contient vraiment) :
- un titre de niveau 3 : ### nom-en-kebab-case
- une ligne : à quoi il sert
- un bloc \`\`\`html autonome qui montre le composant et ses états utiles (repos, survol/focus, actif, désactivé, vide…) avec la vraie copy de l'app.

Chaque bloc commence par <link rel="stylesheet" href="/tokens.css">, utilise les variables CSS des tokens (var(--color-…), var(--font-…), var(--radius-…), var(--spacing-…)) et son propre <style> scopé. Pas de valeur en dur si un token existe.`;

export const slug = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

/** Découpe la réponse en composants { name, purpose, html }. */
export function parseComponents(text = '') {
  const out = [];
  for (const part of String(text).split(/^###\s+/m).slice(1)) {
    const name = slug(part.split('\n')[0]);
    const html = part.match(/```html\s*([\s\S]*?)```/i)?.[1]?.trim();
    const purpose = part.split('\n').slice(1).find(l => l.trim() && !l.startsWith('```'))?.trim() || '';
    if (name && html) out.push({ name, purpose, html: /\/tokens\.css/.test(html) ? html : `<link rel="stylesheet" href="/tokens.css">\n${html}` });
  }
  return out;
}

/**
 * Extrait les composants de la proposition donnée (par défaut : celle de direction.json).
 * N'écrase pas un composant existant du même nom sauf force.
 */
export async function extractComponents(dir, { version, file, force = false, log = () => {} } = {}) {
  loadEnv(dir);
  const d = readJson(join(dir, 'direction.json'), {});
  const v = version || d.version, f = file || d.file;
  if (!v || !f) throw new Error('Aucune direction retenue : adopte une proposition et fais-en la direction du projet, ou donne <version> <fichier>.');
  const p = join(dir, 'versions', v, f);
  if (!existsSync(p)) throw new Error(`Proposition introuvable : ${v}/${f}`);
  const config = readConfig(dir);
  const models = { ...DEFAULT_MODELS, ...(config.models || {}) };
  const ready = availableProviders();
  const by = [models.judge, 'claude', 'gpt', 'gemini'].find(x => ready.includes(x));
  if (!by) throw new Error('Aucune clé API disponible pour extraire les composants.');
  log(`→ Extraction des composants de ${v}/${f} par ${PROVIDERS[by].label}…`);
  const text = await generate(by, { system: SYSTEM, model: models[by], prompt: `# Interface retenue\n\n\`\`\`html\n${readFileSync(p, 'utf8')}\n\`\`\``, ...generationOptions(config, by, log) });
  const comps = parseComponents(text);
  if (!comps.length) throw new Error('Aucun composant reconnu dans la réponse.');
  const cdir = join(dir, 'components');
  mkdirSync(cdir, { recursive: true });
  const written = [], skipped = [];
  for (const c of comps) {
    const out = join(cdir, `${c.name}.html`);
    if (existsSync(out) && !force && !isTemplateComponent(dir, `${c.name}.html`)) { skipped.push(c.name); continue; }
    writeFileSync(out, `<!doctype html>\n<!-- ${c.purpose.replace(/--/g, '-')} · extrait de ${v}/${f} -->\n${c.html}\n`);
    written.push(c.name);
  }
  log(`✓ ${written.length} composant(s) dans design/components/${skipped.length ? ` · déjà présents (--force pour remplacer) : ${skipped.join(', ')}` : ''}`);
  return { written, skipped, source: { version: v, file: f } };
}
