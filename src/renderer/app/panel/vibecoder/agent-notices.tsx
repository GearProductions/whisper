/** agent-notices — les robots des agents, tout à gauche de l'en-tête de VibeCoder (ceux de l'ancienne icône,
 *  F-55) : tous les agents, dans l'ordre du relevé (la configuration, chaque enfant après son parent) — en
 *  montrer un autre ne les déplace pas. Chacun son robot à sa couleur éclaircie, plus petit pour un worktree
 *  ou une PR. Deux états seulement (note 0.16.0-un-agent-t-attend) : il clignote au travail ; il porte le repère
 *  quand il t'attend (activity 'waiting'), dans la seule couleur réservée à ça (--vc-wait), qui remplace les
 *  pastilles « ? », verte et « ! » (F-55, T-14, T-18) ; plus de pulsation au repos (T-13) : ses tâches de fond
 *  sont dans l'infobulle.
 *  L'agent affiché, à sa place, en pastille allumée : son robot et son nom (le titre d'un worktree ou
 *  d'une PR en étiquette), le repère aussi s'il attend ; clic : onOpen (la
 *  palette, portée Agents). Un autre : clic → onShow (il est affiché). Clic droit sur n'importe lequel :
 *  onMenu (son menu, F-56). Infobulle : l'agent, son titre s'il est un enfant, son état, ses tâches de fond au repos,
 *  et s'il attend la phrase de son attente (detail : celle de sa ligne d'état, la même que la notification).
 *  Puis, après les robots et avant + (note 0.16.0-mes-pr), une seule icône Mes PR (onPrs : ouvrir ou fermer la vue ;
 *  prsOpen : enfoncée quand elle est ouverte) ; elle porte le repère --vc-wait quand une PR t'attend (prsWaiting de
 *  core/switcher), son infobulle le nombre ; sans onPrs, pas d'icône.
 *  À côté d'elle (note 0.16.0-a-faire), l'icône À faire (onTodo : ouvrir ou fermer la vue ; todoOpen : enfoncée quand
 *  elle est ouverte ; todo : le nombre d'éléments du projet de l'agent affiché, dans son infobulle) ; sans onTodo, pas
 *  d'icône.
 *  Puis + : Nouvel agent (onAdd).
 *  Ne connaît pas : le pont (que des rappels), le bip (panel-app). Utilisé par : panel-app (dans l'en-tête de vibe-coder). */
import type { CSSProperties } from 'react';
import { agentWhere, prsWaiting, tasksShown } from 'core/switcher';
import type { Strings } from 'core/vibecoder';
import type { AgentView, MyPr } from 'technicals/bridge';
import { Icon, Robot } from './icons';
import './agent-notices.css';

type Props = {
  agents: AgentView[]; shown: string | null; t: Strings;
  onShow(agentId: string): void; onOpen(): void; onMenu(agentId: string): void; onAdd(): void;
  prs?: MyPr[]; prsOpen?: boolean; onPrs?(): void;
  todo?: number; todoOpen?: boolean; onTodo?(): void;
};

export function AgentNotices({ agents, shown, t, onShow, onOpen, onMenu, onAdd, prs, prsOpen, onPrs, todo, todoOpen, onTodo }: Props) {
  const tip = (a: AgentView) => [
    `${agentWhere(a)}${a.parent ? ` (${t.agentTitle(a.title, a.pr)})` : ''} — ${t.activity[a.activity]}`,
    tasksShown(a) ? t.tasksWatch(tasksShown(a)) : null, a.detail, a.id === shown ? t.pickerClick : null, t.pickerMenu,
  ].filter(Boolean).join('\n');
  const waiting = prsWaiting(prs);
  const prsTip = [prsOpen ? t.myPrs.close : t.myPrs.open, waiting ? t.myPrs.waiting(waiting) : null].filter(Boolean).join('\n');
  const todoTip = [todoOpen ? t.todo.close : t.todo.open, todo === undefined ? null : t.todo.count(todo)].filter(Boolean).join('\n');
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
            {here && a.parent ? <span className="vc-agent-title">{t.agentTitle(a.title, a.pr)}</span> : null}
          </button>
        );
      })}
      {onPrs ? (
        <button type="button" className="vc-agent-prs" aria-pressed={!!prsOpen} aria-label={`${t.myPrs.title}\n${prsTip}`} title={prsTip} onClick={onPrs}>
          <span className="vc-agent-robot" aria-hidden="true"><Icon name="pr" />{waiting ? <span className="vc-agent-mark" /> : null}</span>
        </button>
      ) : null}
      {onTodo ? (
        <button type="button" className="vc-agent-prs vc-agent-todo" aria-pressed={!!todoOpen} aria-label={`${t.todo.title}\n${todoTip}`} title={todoTip} onClick={onTodo}>
          <span className="vc-agent-robot" aria-hidden="true"><Icon name="todo" /></span>
        </button>
      ) : null}
      <button type="button" className="vc-agent-add" aria-label={t.addAgent} title={t.addAgent} onClick={onAdd}>+</button>
    </div>
  );
}
