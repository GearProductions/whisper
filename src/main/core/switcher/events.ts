/** switcher/events — ce que la liste du sélecteur signale au système quand elle
 *  change : agentEvents, un passage en attente (un autre agent que l'affiché, ou
 *  l'affiché fenêtre sans le focus ; déjà en attente : rien) ; waitingCount, le
 *  nombre d'agents qui attendent, pour l'icône de l'appli.
 *  Pur. Ne connaît pas : Electron, les notifications.
 *  Utilisé par : app/controllers/agents. */
import type { AgentEvent, AgentView } from 'shared/bridge';

export function agentEvents(before: AgentView[], after: AgentView[], shown: string | null, focused = true): AgentEvent[] {
  const events: AgentEvent[] = [];
  for (const a of after) {
    if (a.activity !== 'waiting' || (a.id === shown && focused)) continue;
    if (before.find((b) => b.id === a.id)?.activity === 'waiting') continue;
    events.push({ agentId: a.id, detail: a.detail });
  }
  return events;
}

export const waitingCount = (list: AgentView[]): number => list.filter((a) => a.activity === 'waiting').length;
