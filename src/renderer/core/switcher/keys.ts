/** keys — les raccourcis du sélecteur d'agents et l'ordre des agents montrés, sans le DOM :
 *  quelle touche ouvre quoi (Ctrl+K la palette, Ctrl+Tab le dernier agent, Ctrl+N un nouvel agent,
 *  Ctrl+Maj+B les branches, Ctrl+J l'agent suivant qui attend : 'next-waiting'), la liste des agents montrés du plus
 *  récent au plus ancien.
 *  nextWaiting(agents, shown): string | null — Ctrl+J (note 0.16.0-un-agent-t-attend) : le premier agent qui attend
 *  (activity 'waiting') dans l'ordre de la barre, à partir de celui qui suit l'affiché, en boucle ; l'affiché seul à
 *  attendre : lui ; aucun : null.
 *  Ne connaît pas : le DOM, React, le pont. Utilisé par : app/panel (panel-app). */
import type { AgentView } from 'technicals/bridge';

export type Shortcut = 'palette' | 'last' | 'new-agent' | 'branches' | 'next-waiting';

const RECENT = 10;   // les agents retenus pour Ctrl+Tab

export const shortcut = (e: { key: string; ctrl: boolean; shift: boolean }): Shortcut | null => {
  if (!e.ctrl) return null;
  const key = e.key.toLowerCase();
  if (e.shift) return key === 'b' ? 'branches' : null;
  return key === 'k' ? 'palette' : key === 'tab' ? 'last' : key === 'n' ? 'new-agent' : key === 'j' ? 'next-waiting' : null;
};

// `shown` en tête de `list`, sans doublon, au plus RECENT.
export const recent = (list: string[], shown: string) => [shown, ...list.filter((id) => id !== shown)].slice(0, RECENT);

// Ctrl+Tab : le premier de `list` qui n'est pas l'agent affiché.
export const lastShown = (list: string[], shown: string | null) => list.find((id) => id !== shown) ?? null;

// `agents` dans l'ordre de la barre ; l'affiché (absent : -1) passe en dernier, pour qu'il ne soit choisi que seul.
export function nextWaiting(agents: AgentView[], shown: string | null): string | null {
  const at = agents.findIndex((a) => a.id === shown) + 1;
  return [...agents.slice(at), ...agents.slice(0, at)].find((a) => a.activity === 'waiting')?.id ?? null;
}
