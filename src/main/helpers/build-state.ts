/** build-state — en développement, ce que demande ce qui a été reconstruit : le principal (et ses ponts) a
 *  changé depuis son lancement → redémarrer ; sinon les pages ont changé depuis leur dernier chargement →
 *  recharger l'interface ; sinon rien. Une dépendance que le projet demande dans une autre version que celle
 *  installée (un git pull sans npm install) passe avant ; réinstallée, il faut redémarrer. Par empreintes (null : pas de fichier construit, rien à dire).
 *  Ne connaît pas : le disque, Electron. Utilisé par : app/dev. */

export type Builds = { main: string | null; pages: string | null; deps: string | null };   // deps : les versions installées
export type BuildState = 'install' | 'restart' | 'reload' | null;

// `loaded` : ce que l'appli a chargé ; `built` : ce qu'il y a maintenant sur le disque ; `behind` : une version installée n'est pas la demandée.
export function buildState(loaded: Builds, built: Builds, behind = false): BuildState {
  const changed = (k: keyof Builds) => loaded[k] !== null && built[k] !== null && loaded[k] !== built[k];
  if (behind) return 'install';
  return changed('main') || changed('deps') ? 'restart' : changed('pages') ? 'reload' : null;
}
