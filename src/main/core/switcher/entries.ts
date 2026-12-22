/** switcher/entries — la liste du sélecteur d'agents : par dépôt (la famille),
 *  chaque agent avec son titre (dossier principal, worktree), sa branche, son
 *  état, ses tâches de fond et, s'il attend l'utilisateur, pourquoi. Les
 *  familles : la tête, puis ses enfants, de la couleur de la tête.
 *  waitOf : la phrase de l'attente — une demande (sa question donnée), sinon,
 *  son tour fini, sa réponse pas lue, ou l'erreur ; en plein tour, rien.
 *  Ne connaît pas : Electron, le disque, git (l'état, la branche et la question
 *  sont donnés).
 *  Utilisé par : app/controllers/agents. */
import type { AgentStatus, AgentView, VibeLang } from 'shared/bridge';
import type { AgentConfig } from 'core/agents';
import { agentColor, agentList, type Config } from 'core/config';
import { familyGroups } from 'core/family';

export type RobotState = { status: AgentStatus; unread: boolean };
export type SwitcherRead = {
  state(id: string): RobotState & { tasks: number };
  branch(dir: string): string | null;
  question(id: string): string | null;
};

const WAIT = {
  fr: { permission: (tool: string) => `Autorisation demandée : ${tool}`, question: 'L\'agent vous pose une question',
    answer: 'L\'agent a fini : lisez sa réponse', error: 'La conversation est en erreur' },
  en: { permission: (tool: string) => `Permission requested: ${tool}`, question: 'The agent asked you a question',
    answer: 'The agent is done: read its reply', error: 'The conversation hit an error' },
};
export const waitPhrases = (lang: VibeLang) => WAIT[lang];

export function waitOf(st: RobotState, question: string | null, lang: VibeLang): string | null {
  const w = WAIT[lang];
  if (st.status === 'asking') return question || w.question;
  if (st.status === 'working') return null;   // il prévient à la fin de son tour, comme Claude Code
  if (st.unread) return w.answer;
  return st.status === 'error' ? w.error : null;
}

export function switcherAgents(cfg: Config, read: SwitcherRead, lang: VibeLang): AgentView[] {
  const view = (a: AgentConfig, head: AgentConfig): AgentView => {
    const st = read.state(a.id);
    const wait = waitOf(st, read.question(a.id), lang);
    return {
      id: a.id, name: a.name, color: agentColor(head, cfg), repo: head.name, title: head === a ? 'main' : 'worktree',
      branch: read.branch(a.dir), activity: wait ? 'waiting' : st.status === 'working' ? 'working' : 'idle',
      detail: wait, parent: head === a ? null : head.id, ...(st.tasks ? { tasks: st.tasks } : {}),
    };
  };
  return familyGroups(agentList(cfg)).flatMap((g) => [g.agent, ...g.children].map((a) => view(a, g.agent)));
}
