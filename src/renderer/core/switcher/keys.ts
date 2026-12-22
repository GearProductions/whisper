/** keys — les raccourcis du sélecteur d'agents et l'ordre des agents montrés, sans le DOM : quelle
 *  touche ouvre quoi (Ctrl+K la palette, Ctrl+Tab le dernier agent, Ctrl+N un nouvel agent, Ctrl+J le
 *  suivant qui attend, Ctrl+B les espaces, Ctrl+Maj+B les branches ; Ctrl+1…9 le bloc de ce rang : digitOf), les agents
 *  montrés du plus récent au plus ancien.
 *  Ne connaît pas : le DOM, React, le pont. Utilisé par : app/panel (panel-app). */
import type { AgentView } from 'technicals/bridge';

export type Shortcut = 'palette' | 'last' | 'new-agent' | 'branches' | 'next-waiting' | 'spaces';

const RECENT = 10;   // les agents retenus pour Ctrl+Tab

export const shortcut = (e: { key: string; ctrl: boolean; shift: boolean }): Shortcut | null => {
  if (!e.ctrl) return null;
  const key = e.key.toLowerCase();
  if (e.shift) return key === 'b' ? 'branches' : null;
  return key === 'k' ? 'palette' : key === 'tab' ? 'last' : key === 'n' ? 'new-agent' : key === 'j' ? 'next-waiting' : key === 'b' ? 'spaces' : null;
};

// Ctrl+1…9, par la touche (sur un clavier AZERTY, le chiffre est sous Maj) ; sinon null.
export const digitOf = (e: { code: string; ctrlKey: boolean; altKey: boolean; metaKey: boolean }): number | null => {
  const m = e.ctrlKey && !e.altKey && !e.metaKey ? /^(?:Digit|Numpad)([1-9])$/.exec(e.code) : null;
  return m ? Number(m[1]) : null;
};

// `shown` en tête de `list`, sans doublon, au plus RECENT.
export const recent = (list: string[], shown: string) => [shown, ...list.filter((id) => id !== shown)].slice(0, RECENT);

// Ctrl+Tab : le premier de `list` qui n'est pas l'agent affiché.
export const lastShown = (list: string[], shown: string | null) => list.find((id) => id !== shown) ?? null;

// Ctrl+J : le premier qui attend, dans l'ordre de la barre, à partir de celui qui suit l'affiché, en boucle ; lui-même
// s'il est seul à attendre.
export function nextWaiting(agents: AgentView[], shown: string | null): string | null {
  const at = agents.findIndex((a) => a.id === shown) + 1;
  return [...agents.slice(at), ...agents.slice(0, at)].find((a) => a.activity === 'waiting')?.id ?? null;
}
