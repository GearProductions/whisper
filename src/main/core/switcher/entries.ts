/** switcher/entries — la liste du sélecteur d'agents : par dépôt (la famille),
 *  chaque agent avec son titre (dossier principal, worktree), sa branche, son
 *  état, ses tâches de fond et, s'il attend l'utilisateur, pourquoi. Les
 *  familles : la tête, puis ses enfants, de la couleur de la tête.
 *  waitOf : ce qu'il attend et sa phrase — une demande (donnée), sinon, son tour
 *  fini, l'erreur ou sa réponse pas lue ; en plein tour, rien.
 *  Ne connaît pas : Electron, le disque, git (l'état, la branche et la question
 *  sont donnés).
 *  Utilisé par : app/controllers/agents. */
import type { AgentStatus, AgentView, AgentWait, VibeLang } from 'shared/bridge';
import type { AgentConfig } from 'core/agents';
import { agentColor, agentList, type Config } from 'core/config';
import { familyGroups } from 'core/family';

export type RobotState = { status: AgentStatus; unread: boolean };
export type Wait = { kind: AgentWait; text: string };
export type SwitcherRead = {
  state(id: string): RobotState & { tasks: number };
  branch(dir: string): string | null;
  asks(id: string): Wait | null;
};

const WAIT = {
  fr: { permission: (tool: string) => `Autorisation demandée : ${tool}`, plan: 'Un plan à approuver', question: 'L\'agent vous pose une question',
    answer: 'Une réponse à lire', error: 'Son tour a échoué' },
  en: { permission: (tool: string) => `Permission requested: ${tool}`, plan: 'A plan to approve', question: 'The agent asked you a question',
    answer: 'A reply to read', error: 'Its turn failed' },
};
export const waitPhrases = (lang: VibeLang) => WAIT[lang];

export function waitOf(st: RobotState, asks: Wait | null, lang: VibeLang): Wait | null {
  const w = WAIT[lang];
  if (st.status === 'asking') return asks ?? { kind: 'question', text: w.question };
  if (st.status === 'working') return null;   // il prévient à la fin de son tour, comme Claude Code
  if (st.status === 'error') return { kind: 'error', text: w.error };
  return st.unread ? { kind: 'answer', text: w.answer } : null;
}

export function switcherAgents(cfg: Config, read: SwitcherRead, lang: VibeLang): AgentView[] {
  const view = (a: AgentConfig, head: AgentConfig): AgentView => {
    const st = read.state(a.id);
    const wait = waitOf(st, read.asks(a.id), lang);
    return {
      id: a.id, name: a.name, color: agentColor(head, cfg), repo: head.name, title: head === a ? 'main' : 'worktree',
      branch: read.branch(a.dir), activity: wait ? 'waiting' : st.status === 'working' ? 'working' : 'idle',
      wait: wait?.kind ?? null, detail: wait?.text ?? null, parent: head === a ? null : head.id, ...(st.tasks ? { tasks: st.tasks } : {}),
    };
  };
  return familyGroups(agentList(cfg)).flatMap((g) => [g.agent, ...g.children].map((a) => view(a, g.agent)));
}
