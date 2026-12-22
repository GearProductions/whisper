/** family — les familles d'agents : un dépôt, ses worktrees. Le `parent`
 *  enregistré d'un agent, l'enfant qu'on crée, la tête d'une famille, les
 *  groupes affichés (ordre de config), les rattachements à écrire d'après les
 *  dépôts relevés par git, et, pour les commandes du projet, la famille par le
 *  `parent` enregistré : le membre qui en porte le fichier (jamais un
 *  worktree), celui où une commande tourne déjà (une seule à la fois).
 *  Ne connaît pas : Electron, git, le disque (les dépôts et isRunning sont
 *  donnés), la config (seulement AgentConfig).
 *  Utilisé par : core/config, core/switcher, app/controllers, app/menus. */
import type { AgentConfig } from 'core/agents';
import { childOf, isMain, type Repo } from './worktree';

// Le parent enregistré d'un agent ; null pour un agent sans parent, ou mal formé.
export function agentParent(agent: AgentConfig): string | null {
  const id = (agent.parent as { id?: unknown } | null | undefined)?.id;
  return typeof id === 'string' && id ? id : null;
}

// L'enfant de `parent` dans le worktree `dir` : son modèle, son effort, son mode.
export const childAgent = (parent: AgentConfig, dir: string, id: string, name: string): AgentConfig => (
  { id, dir, name, model: parent.model, effort: parent.effort, mode: parent.mode, sessionId: null, parent: { id: parent.id } });

// Le parent présent d'un agent (autre que lui) ; undefined sinon.
const parentIn = (agent: AgentConfig, agents: AgentConfig[]) => {
  const p = agentParent(agent);
  return p ? agents.find((a) => a.id === p && a.id !== agent.id) : undefined;
};

// La tête de la famille : son parent présent (lui-même sans parent présent :
// pas de chaîne), sinon lui.
export function familyHead(agent: AgentConfig, agents: AgentConfig[]): AgentConfig {
  const p = parentIn(agent, agents);
  return p && !parentIn(p, agents) ? p : agent;
}

// Les robots à afficher : chaque tête, ses enfants sous elle, dans l'ordre de
// la config ; un enfant sans parent présent est un groupe à lui.
export function familyGroups(agents: AgentConfig[]): { agent: AgentConfig; children: AgentConfig[] }[] {
  const heads = agents.map((a) => familyHead(a, agents));
  return agents.filter((a, i) => heads[i] === a)
    .map((agent) => ({ agent, children: agents.filter((c, i) => c !== agent && heads[i] === agent) }));
}

// Les rattachements à écrire, d'après le dépôt de chaque agent (null :
// inconnu, inchangé). Un enfant : la racine d'un worktree dont la copie
// principale a un agent (childOf, I-41). Un parent dont l'agent manque, ou dont
// le dépôt est inconnu : gardé. Seuls les changements.
export function familyLinks(agents: AgentConfig[], repos: Record<string, Repo | null>): { id: string; parent: string | null }[] {
  const changes: { id: string; parent: string | null }[] = [];
  for (const a of agents) {
    const own = repos[a.id];
    if (!own) continue;
    const now = agentParent(a);
    const head = agents.find((m) => {
      const r = repos[m.id];
      return m !== a && !!r && isMain(r) && r.top === m.dir && childOf(a.dir, r, own);
    });
    if (!head && now && !(agents.some((m) => m.id === now && m !== a) && repos[now])) continue;
    const next = head?.id ?? null;
    if (now !== next) changes.push({ id: a.id, parent: next });
  }
  return changes;
}

// La famille d'un agent pour les commandes du projet : son parent enregistré,
// présent ou non (après Retirer du parent, ses enfants restent ensemble),
// sinon lui.
const familyId = (agent: AgentConfig) => agentParent(agent) ?? agent.id;

// Le membre dont `agent` prend le fichier du projet : son parent présent ;
// sans parent enregistré, lui ; un enfant dont le parent est parti : null
// (un autre membre serait un worktree, dont une PR peut changer le fichier).
export function familyOwner(agent: AgentConfig, agents: AgentConfig[]): AgentConfig | null {
  const p = agentParent(agent);
  return p ? agents.find((a) => a.id === p) ?? null : agent;
}

// Le membre de la famille de `self` (autre que lui) où la commande `name`
// tourne ; null sinon. Par id : `self` peut venir d'une autre lecture de la config.
export function heldBy(name: string, self: AgentConfig, agents: AgentConfig[], isRunning: (id: string, name: string) => boolean): AgentConfig | null {
  const id = familyId(self);
  return agents.find((a) => a.id !== self.id && familyId(a) === id && isRunning(a.id, name)) ?? null;
}
