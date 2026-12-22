/** agent-notices — les robots des agents, tout à gauche de l'en-tête, dans l'ordre
 *  du relevé (chaque worktree après son dossier principal, plus petit). Chacun à
 *  sa couleur éclaircie : il clignote au travail, porte le repère (--vc-wait)
 *  quand il t'attend ; l'affiché est une pastille allumée, avec son nom. Clic :
 *  le montrer (l'affiché : onOpen, la palette) ; clic droit : son menu.
 *  Infobulle : l'agent, son état, ses tâches de fond au repos, pourquoi il
 *  attend. Puis + : Nouvel agent.
 *  Ne connaît pas : le pont (que des rappels). Utilisé par : panel-app. */
import type { CSSProperties } from 'react';
import { agentWhere, tasksShown } from 'core/switcher';
import type { Strings } from 'core/vibecoder';
import type { AgentView } from 'technicals/bridge';
import { Robot } from './icons';
import './agent-notices.css';

type Props = {
  agents: AgentView[]; shown: string | null; t: Strings;
  onShow(agentId: string): void; onOpen(): void; onMenu(agentId: string): void; onAdd(): void;
};

export function AgentNotices({ agents, shown, t, onShow, onOpen, onMenu, onAdd }: Props) {
  const tip = (a: AgentView) => [
    `${agentWhere(a)}${a.parent ? ` (${t.agentTitle[a.title]})` : ''} — ${t.activity[a.activity]}`,
    tasksShown(a) ? t.tasksWatch(tasksShown(a)) : null, a.detail, a.id === shown ? t.pickerClick : null, t.pickerMenu,
  ].filter(Boolean).join('\n');
  return (
    <div className="vc-agents" role="group" aria-label={t.agentsLabel}>
      {agents.map((a) => {
        const here = a.id === shown;
        return (
          <button key={a.id} type="button" className="vc-agent" data-activity={a.activity} data-child={a.parent ? true : undefined}
            aria-pressed={here} aria-label={tip(a)} title={tip(a)} style={{ '--vc-agent': a.color } as CSSProperties}
            onClick={() => (here ? onOpen() : onShow(a.id))} onContextMenu={(e) => { e.preventDefault(); onMenu(a.id); }}>
            <span className="vc-agent-robot" aria-hidden="true"><Robot />{a.activity === 'waiting' ? <span className="vc-agent-mark" /> : null}</span>
            {here ? <span className="vc-agent-name">{a.repo}</span> : null}
            {here && a.parent ? <span className="vc-agent-title">{t.agentTitle[a.title]}</span> : null}
          </button>
        );
      })}
      <button type="button" className="vc-agent-add" aria-label={t.addAgent} title={t.addAgent} onClick={onAdd}>+</button>
    </div>
  );
}
