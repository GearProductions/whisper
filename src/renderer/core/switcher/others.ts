/** others — les agents vus de l'en-tête (vue C), sans le DOM : où ils sont (agentWhere : « dépôt · branche »),
 *  la marque d'arbre d'un worktree ou d'une PR sous son dossier principal (treeMark : ├ └), et tasksShown : quand
 *  montrer les tâches de fond (au repos seulement : dans l'infobulle et la palette, plus de pulsation du robot ; 0 pour un agent qui attend).
 *  Plus de bip décidé ici (note 0.16.0-un-agent-t-attend) : il vient avec la notification d'un passage en attente,
 *  décidé par le principal (AgentsState.beep).
 *  Ne connaît pas : le DOM, React, le pont. Utilisé par : app/panel/vibecoder (palette, agent-notices). */
import type { AgentView } from 'technicals/bridge';

export const agentWhere = (a: AgentView): string => (a.branch ? `${a.repo} · ${a.branch}` : a.repo);

// `list` : les agents d'un groupe dans l'ordre du relevé (le dossier principal, puis ses enfants).
// Un dossier principal : rien ; un enfant suivi d'un autre enfant du même parent : ├ ; le dernier : └.
export const treeMark = (list: AgentView[], i: number): '' | '├' | '└' => {
  const a = list[i];
  if (!a?.parent) return '';
  return list[i + 1]?.parent === a.parent ? '├' : '└';
};

// Les tâches de fond qu'on montre (l'infobulle, la palette) : seulement au repos ; au travail le robot clignote déjà,
// et un agent qui attend porte son repère (note 0.16.0-un-agent-t-attend).
export const tasksShown = (a: AgentView): number => (a.activity === 'idle' ? a.tasks ?? 0 : 0);
