/** others — les agents vus des espaces et de la palette, sans le DOM : où ils sont (agentWhere : « dépôt · branche »), la
 *  marque d'arbre d'un worktree sous son dossier principal (treeMark : ├ └), leurs tâches de fond
 *  montrées au repos seulement (tasksShown).
 *  Ne connaît pas : le DOM, React, le pont. Utilisé par : app/panel/vibecoder (palette, spaces). */
import type { AgentView } from 'technicals/bridge';

export const agentWhere = (a: AgentView): string => (a.branch ? `${a.repo} · ${a.branch}` : a.repo);

// `list` : les agents d'un groupe dans l'ordre du relevé (le dossier principal, puis ses enfants).
// Un dossier principal : rien ; un enfant suivi d'un autre enfant du même parent : ├ ; le dernier : └.
export const treeMark = (list: AgentView[], i: number): '' | '├' | '└' => {
  const a = list[i];
  if (!a?.parent) return '';
  return list[i + 1]?.parent === a.parent ? '├' : '└';
};

// Au travail, le robot clignote déjà ; en attente, il porte son repère.
export const tasksShown = (a: AgentView): number => (a.activity === 'idle' ? a.tasks ?? 0 : 0);
