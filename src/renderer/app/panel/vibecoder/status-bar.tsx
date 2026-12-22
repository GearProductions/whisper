/** status-bar — la barre d'état : modèle, effort et mode de l'agent (une liste
 *  chacun, comme son menu), jauge du contexte (clic : le détail), Tâches (clic :
 *  leur bloc, ou la conversation), ⏹ Arrêter quand l'agent travaille, fichiers
 *  modifiés, heure du dernier relevé et ↻ (relever maintenant ; il tourne une
 *  fois par clic).
 *  Ne connaît pas : le pont (rappels passés). Utilisé par : vibe-coder. */
import { useState, type CSSProperties } from 'react';
import { gauge } from 'core/conversation';
import type { Strings } from 'core/vibecoder';
import { ui, type ControlId } from 'shared/guide';
import { Icon } from './icons';
import type { Thread, VibePatch, VibeView } from 'technicals/bridge';

type Props = {
  view: VibeView;
  thread: Thread;
  t: Strings;
  busy: boolean;
  tasks: string;               // « Tâches (2) »
  tasksOpen: boolean;
  contextOpen: boolean;
  onSet(patch: VibePatch): void;
  onGauge(): void;
  onTasks(): void;
  onRefresh(): void;
};

export function StatusBar({ view, thread, t, busy, tasks, tasksOpen, contextOpen, onSet, onGauge, onTasks, onRefresh }: Props) {
  const [spins, setSpins] = useState(0); // ↻ tourne une fois par clic
  const g = gauge(thread.context);
  return (
    <div className="vc-status">
      <Choice id="status.model" label={t.model} title={t.modelTitle} value={view.agent.model || ''} options={t.models} onPick={(model) => onSet({ model })} />
      <Choice id="status.effort" label={t.effort} title={t.effortTitle} value={view.agent.effort || ''} options={t.efforts} onPick={(effort) => onSet({ effort })} />
      <Choice id="status.mode" label={t.mode} title={t.modeTitle} value={view.agent.mode || 'default'} options={t.modes} onPick={(mode) => onSet({ mode })} />
      <button id="context-button" {...ui('status.context')} type="button" className="vc-sitem" data-level={g.level} title={t.contextTitle} aria-pressed={contextOpen}
        style={{ '--pct': g.pct } as CSSProperties} onClick={onGauge}>
        <svg viewBox="0 0 36 36" aria-hidden="true"><circle className="ring-bg" cx="18" cy="18" r="15" /><circle className="ring" cx="18" cy="18" r="15" /></svg>
        {g.level === 'unknown' ? t.context : `${t.context} ${g.pct} %`}
      </button>
      <button type="button" className="vc-sitem" {...ui('status.tasks')} title={t.blockTitles.tasks} aria-pressed={tasksOpen} onClick={onTasks}>
        {`⚙ ${tasks}`}
      </button>
      {busy ? <button type="button" className="vc-sitem vc-sstop" title={t.stopTitle} onClick={() => onSet({ interrupt: true })}>{t.stop}</button> : null}
      <span className="vc-spacer" />
      {view.repo ? <span className="vc-sinfo">{t.changed(view.repo.changed)}</span> : null}
      <span className="vc-sinfo" title={new Date(view.time).toLocaleString(t.locale)}>
        {t.at(new Date(view.time).toLocaleTimeString(t.locale))}
      </span>
      <button type="button" className="vc-icon" title={t.refresh} aria-label={t.refresh} onClick={() => { setSpins((n) => n + 1); onRefresh(); }}>
        <span key={spins} className={spins ? 'vc-spin' : undefined}><Icon name="refresh" /></span>
      </button>
    </div>
  );
}

// Un réglage de l'agent : une liste native, habillée en puce de la barre ; une
// valeur inconnue de la liste y est ajoutée telle quelle.
function Choice({ id, label, title, value, options, onPick }: {
  id: ControlId; label: string; title: string; value: string; options: [string, string][]; onPick(value: string): void;
}) {
  const list = options.some(([v]) => v === value) ? options : [...options, [value, value] as [string, string]];
  return (
    <label className="vc-sitem vc-choice" {...ui(id)} title={title}>
      <span className="vc-slabel">{label}</span>
      <select value={value} onChange={(e) => onPick(e.target.value)}>
        {list.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}
