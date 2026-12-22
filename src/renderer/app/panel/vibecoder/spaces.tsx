/** spaces — les espaces, à gauche de la fenêtre : chaque projet, ses worktrees
 *  dessous, dans l'ordre du relevé. Un agent dit ce qu'il fait : son robot
 *  clignote au travail ; quand il attend, ce qu'il attend s'écrit sous son nom
 *  (une question, une autorisation, une réponse à lire, une erreur) ; au repos,
 *  ses tâches de fond. Clic : le montrer ; ⋯ ou clic droit : son menu. En tête,
 *  combien attendent (clic : le prochain) et + : Nouvel agent.
 *  Réduite (open : false) : les robots seuls, le détail en infobulle.
 *  Ne connaît pas : le pont (que des rappels). Utilisé par : panel-app. */
import type { CSSProperties } from 'react';
import { agentWhere, nextWaiting, tasksShown } from 'core/switcher';
import type { Strings } from 'core/vibecoder';
import { ui } from 'shared/guide';
import type { AgentView } from 'technicals/bridge';
import { Robot } from './icons';
import './spaces.css';

type Props = {
  agents: AgentView[]; shown: string | null; open: boolean; t: Strings;
  onShow(agentId: string): void; onMenu(agentId: string): void; onAdd(): void; onOpen(open: boolean): void;
};

export function Spaces({ agents, shown, open, t, onShow, onMenu, onAdd, onOpen }: Props) {
  const waiting = agents.filter((a) => a.activity === 'waiting').length;
  const fold = open ? t.spacesFold : t.spacesUnfold;
  return (
    <nav className="vc-spaces" {...ui('spaces')} data-open={open || undefined} aria-label={t.spaces}>
      <div className="vc-spaces-top">
        {open ? <b>{t.spaces}</b> : null}
        {open && waiting ? (
          <button type="button" className="vc-spaces-wait" title={t.spacesNext} onClick={() => onShow(nextWaiting(agents, shown)!)}>{t.spacesWaiting(waiting)}</button>
        ) : null}
        <button type="button" className="vc-icon" {...ui('spaces.fold')} title={fold} aria-label={fold} aria-expanded={open} onClick={() => onOpen(!open)}>
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true"><rect x="1.5" y="2.5" width="13" height="11" rx="1.5" /><path d="M6 2.5v11" /></svg>
        </button>
      </div>
      <div className="vc-spaces-list scroll">
        {agents.map((a) => <Space key={a.id} a={a} here={a.id === shown} t={t} onShow={() => onShow(a.id)} onMenu={() => onMenu(a.id)} />)}
        <button type="button" className="vc-spaces-add" {...ui('spaces.add')} title={t.addAgent} aria-label={t.addAgent} onClick={onAdd}><span aria-hidden="true">+</span><span>{t.addAgent}</span></button>
      </div>
    </nav>
  );
}

function Space({ a, here, t, onShow, onMenu }: { a: AgentView; here: boolean; t: Strings; onShow(): void; onMenu(): void }) {
  const tasks = tasksShown(a);
  const state = a.detail ?? (a.activity === 'working' ? t.activity.working : tasks ? t.tasksWatch(tasks) : null);
  const tip = [`${agentWhere(a)}${a.parent ? ` (${t.agentTitle[a.title]})` : ''} — ${t.activity[a.activity]}`, a.detail ?? (tasks ? state : null)].filter(Boolean).join('\n');
  return (
    <div className="vc-space" data-activity={a.activity} data-wait={a.wait ?? undefined} data-child={a.parent ? '' : undefined} data-here={here || undefined}
      style={{ '--vc-agent': a.color } as CSSProperties} onContextMenu={(e) => { e.preventDefault(); onMenu(); }}>
      <button type="button" className="vc-space-go" aria-current={here || undefined} aria-label={tip} title={tip} onClick={onShow}>
        <span className="vc-space-robot" aria-hidden="true"><Robot />{a.wait ? <span className="vc-space-mark" /> : null}</span>
        <span className="vc-space-text">
          {a.parent ? null : <b>{a.repo}</b>}
          {a.branch || a.parent ? <span className="vc-space-branch">{a.branch ?? a.name}</span> : null}
          {state ? <span className="vc-space-state">{state}</span> : null}
        </span>
      </button>
      <button type="button" className="vc-space-menu" {...(here ? ui('spaces.menu') : {})} title={t.agentMenu} aria-label={t.agentMenu} onClick={onMenu}>⋯</button>
    </div>
  );
}
