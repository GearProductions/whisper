/** switcher/entries — la liste du sélecteur d'agents : par dépôt (la famille),
 *  chaque agent avec son titre (dossier principal, worktree, PR), sa branche,
 *  son étape, son état, ses tâches de fond et, s'il attend l'utilisateur, pourquoi. Les familles : la tête,
 *  puis ses enfants, de la couleur de la tête.
 *  Un agent t'attend (note 0.16.0-un-agent-t-attend) : waitOf(st, question, view): string | null — la phrase de son
 *  attente, la première qui vaut : sa conversation ou une course demande une réponse (la question donnée, une
 *  autorisation ; sinon wait.question) ; en plein tour (la conversation au travail) rien : il prévient à la fin de son
 *  tour, comme Claude Code, même si la ligne d'état attend déjà l'utilisateur ; son tour fini, la réponse pas lue
 *  (wait.answer : vraie sans attendre le relevé, que le tour a pu périmer ; lue, la ligne d'état reprend) ; la ligne
 *  d'état de son dernier relevé attend l'utilisateur (waitingLine : « Demandez la note » et « Choisissez la PR »
 *  n'attendent personne) ; sa conversation ou une course non vue en échec (wait.error, wait.failed) ; sinon null. Une action finie seule (signal 'done'), sans échec ni question, n'attend personne.
 *  Les phrases dans la langue de son relevé (français sans relevé).
 *  activityOf(st & { wait? }): AgentActivity — deux états : 'working' (son tour, ou une course qui travaille, et rien
 *  qui l'attende), 'waiting' (wait), sinon 'idle' ; 'asking', 'done' et 'failed' partent. detail : la phrase de wait.
 *  SwitcherRead.view : son dernier relevé (lastView), requis une fois agents.ts repris.
 *  Ne connaît pas : Electron, le disque, git, gh (l'état, l'étape, la branche, la
 *  question et le relevé sont donnés).
 *  Utilisé par : app/controllers/agents. */
import type { AgentActivity, AgentStatus, AgentView, RunSignal, VibeStepId, VibeView } from 'shared/bridge';
import type { AgentConfig } from 'core/agents';
import { agentColor, agentList, type Config } from 'core/config';
import { agentParent, familyGroups } from 'core/family';
import { phrases, waitingLine } from 'shared/status-line';

export type SwitcherRead = {
  state(id: string): { status: AgentStatus; unread: boolean; signal: RunSignal | null; tasks: number };
  step(id: string): VibeStepId | null;
  branch(dir: string): string | null;
  question(id: string): string | null;
  view?(id: string): VibeView | null;
};

export type RobotState = { status: AgentStatus; unread: boolean; signal: RunSignal | null };

export function waitOf(st: RobotState, question: string | null, view: VibeView | null): string | null {
  const p = phrases(view?.lang ?? 'fr').wait;
  if (st.status === 'asking' || st.signal === 'asking') return question || p.question;
  if (st.status === 'working') return null;   // en plein tour : il prévient à la fin, comme Claude Code
  if (st.unread) return p.answer;   // le tour vient de finir : vrai sans attendre le relevé, que le tour a pu périmer
  const line = view && waitingLine(view);
  if (line) return line;
  if (st.status === 'error') return p.error;
  if (st.signal === 'failed') return p.failed;
  return null;
}

// Ce que l'agent fait : il t'attend (wait), il travaille (son tour, ou une course), sinon il est au repos.
export function activityOf(st: RobotState & { wait?: string | null }): AgentActivity {
  if (st.wait) return 'waiting';
  return st.status === 'working' || st.signal === 'working' ? 'working' : 'idle';
}

export function switcherAgents(cfg: Config, read: SwitcherRead): AgentView[] {
  const view = (a: AgentConfig, head: AgentConfig, repo: string): AgentView => {
    const pr = head === a ? null : agentParent(a)?.pr ?? null;
    const st = read.state(a.id);
    const wait = waitOf(st, read.question(a.id), read.view?.(a.id) ?? null);
    const activity = activityOf({ ...st, wait });
    return {
      id: a.id, name: a.name, color: agentColor(head, cfg), repo,
      title: head === a ? 'main' : pr ? 'pr' : 'worktree', ...(pr ? { pr } : {}),
      branch: read.branch(a.dir), step: read.step(a.id), activity, ...(st.tasks ? { tasks: st.tasks } : {}),
      detail: wait, parent: head === a ? null : head.id,
    };
  };
  return familyGroups(agentList(cfg)).flatMap((g) => [view(g.agent, g.agent, g.agent.name), ...g.children.map((c) => view(c, g.agent, g.agent.name))]);
}
