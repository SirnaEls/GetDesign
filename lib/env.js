// Clés API par projet. En ligne de commande, un seul projet : son .env complète process.env (comme avant).
// Dans le Studio, plusieurs projets tournent dans le même processus : le .env de chaque projet est lu
// dans une portée (AsyncLocalStorage) qui suit la requête et ses tâches (comparaison, banc…), sans jamais
// écrire dans process.env. Les clés de QuranPWA ne servent donc pas à un autre projet.
import { AsyncLocalStorage } from 'node:async_hooks';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';

const scope = new AsyncLocalStorage();

/** Fichiers .env d'un dossier design : racine de l'app, .env.local, puis design/.env. */
export function readEnvFiles(designDir) {
  const out = {};
  for (const p of [join(dirname(designDir), '.env'), join(dirname(designDir), '.env.local'), join(designDir, '.env')]) {
    if (!existsSync(p)) continue;
    for (const line of readFileSync(p, 'utf8').split('\n')) {
      const m = line.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!m || m[1] in out) continue;
      out[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  }
  return out;
}

/** Exécute fn avec les variables du projet (le shell garde la priorité, comme loadEnv). */
export const withProjectEnv = (designDir, fn) => scope.run({ dir: designDir, vars: readEnvFiles(designDir) }, fn);

/** true dans une portée de projet du Studio. */
export const inProjectScope = () => !!scope.getStore();

/** Variable d'environnement : shell, sinon .env du projet courant. */
export function getEnv(name) {
  const v = process.env[name];
  if (v) return v;
  return scope.getStore()?.vars[name] || undefined;
}
