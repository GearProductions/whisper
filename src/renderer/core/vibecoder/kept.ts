/** kept — ce que l'écran retient d'un agent (onglets actifs, réponses en cours,
 *  modifications non enregistrées, défilements, pliages), rendu quand on y
 *  revient : l'écran est recréé à chaque changement d'agent. En mémoire
 *  seulement, comme les brouillons de la conversation.
 *  Ne connaît pas : le DOM, le pont.
 *  Utilisé par : app/panel (panel-app, vibe-coder, kept-scope). */

export type Kept = ReturnType<typeof createKept>;

export function createKept() {
  const saved = new Map<string, Record<string, unknown>>();
  return {
    get<T>(agent: string, key: string, initial: T): T {
      const v = saved.get(agent)?.[key];
      return v === undefined ? initial : v as T;
    },
    set(agent: string, key: string, value: unknown) {
      saved.set(agent, { ...saved.get(agent), [key]: value });
    },
  };
}

export type Scoped = ReturnType<typeof scoped>;

/** Ce qu'un agent garde pour une partie de l'écran (un bloc) : la clé devient « <scope>:<key> ». */
export function scoped(kept: Kept, agent: string, scope: string) {
  return {
    get<T>(key: string, initial: T): T { return kept.get(agent, `${scope}:${key}`, initial); },
    set(key: string, value: unknown) { kept.set(agent, `${scope}:${key}`, value); },
  };
}
