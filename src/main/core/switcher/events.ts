/** switcher/events — ce que la liste du sélecteur signale au système quand elle change (note 0.16.0-un-agent-t-attend).
 *  agentEvents(before, after, shown, focused?): AgentEvent[] — un passage en attente (activity 'waiting' qui ne
 *  l'était pas, ou un agent nouveau qui attend) d'un autre agent que l'affiché, ou de l'affiché fenêtre sans le focus
 *  (focused false) : un événement 'waiting', detail sa phrase ; un agent qui attendait déjà, même pour une autre
 *  raison (une autre question) : aucun ; l'affiché, fenêtre qui a le focus : aucun.
 *  waitingCount(list): number — les agents qui attendent (le compteur sur l'icône de l'appli).
 *  movedOthers(before, after, shown): string[] — les agents autres que l'affiché dont l'état du robot a bougé (sa
 *  conversation, son signal de courses : un tour fini, une course finie, le questionnaire écrit ; pas ses tâches de
 *  fond), à relever ; un agent absent de before : relevé.
 *  Ne connaît pas : Electron, la fenêtre, les relevés.
 *  Utilisé par : app/controllers/agents. */
import type { AgentEvent, AgentView } from 'shared/bridge';
import type { RobotState } from './entries';

const KIND = { asking: 'asking', failed: 'error' } as const;

export function agentEvents(before: AgentView[], after: AgentView[], shown: string | null, _focused?: boolean): AgentEvent[] {
  const events: AgentEvent[] = [];
  for (const a of after) {
    if (a.id === shown) continue;
    const was = before.find((b) => b.id === a.id)?.activity ?? 'idle';
    if (a.activity === was || !(a.activity in KIND)) continue;
    events.push({ agentId: a.id, kind: KIND[a.activity as keyof typeof KIND], detail: a.detail });
  }
  return events;
}

export function waitingCount(list: AgentView[]): number {
  void list;
  throw new Error('not implemented');
}

export function movedOthers(before: Record<string, RobotState>, after: Record<string, RobotState>, shown: string | null): string[] {
  void before; void after; void shown;
  throw new Error('not implemented');
}
