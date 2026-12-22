/** theme-vars — le thème de la page tel que le navigateur le résout : sombre ou
 *  clair (color-scheme), et la valeur de chaque variable d'un préfixe.
 *  Ne connaît pas : les panneaux, le pont. Utilisé par : app/panel/vibecoder
 *  (panel-frame). */
export const themeName = (): 'dark' | 'light' => (getComputedStyle(document.documentElement).colorScheme === 'light' ? 'light' : 'dark');

export function themeVars(prefix: string): Record<string, string> {
  const root = document.documentElement;
  const style = getComputedStyle(root);
  // un style calculé parcouru ne liste pas les variables ; computedStyleMap, si.
  const names = [...root.computedStyleMap().keys()].filter((k) => k.startsWith(prefix));
  return Object.fromEntries(names.map((k) => [k, style.getPropertyValue(k).trim()]));
}
