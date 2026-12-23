/** status-bar — la barre d'état : modèle, effort et mode de l'agent (une liste
 *  chacun, comme son menu), jauge du contexte (clic : le détail), ⏹ Arrêter
 *  quand l'agent travaille, fichiers modifiés.
 *  Ne connaît pas : le pont (rappels passés). Utilisé par : vibe-coder. */
import type { CSSProperties } from 'react';
import { gauge } from 'core/conversation';
import type { Strings } from 'core/vibecoder';
import { ui, type ControlId } from 'shared/guide';
import type { Thread, VibePatch, VibeView } from 'technicals/bridge';

type Props = {
  view: VibeView;
  thread: Thread;
  t: Strings;
  busy: boolean;
  contextOpen: boolean;
  onSet(patch: VibePatch): void;
  onGauge(): void;
};

export function StatusBar({ view, thread, t, busy, contextOpen, onSet, onGauge }: Props) {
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
      {busy ? <button type="button" className="vc-sitem vc-sstop" title={t.stopTitle} onClick={() => onSet({ interrupt: true })}>{t.stop}</button> : null}
      <span className="vc-spacer" />
      {view.repo?.changed ? <span className="vc-sinfo">{t.changed(view.repo.changed)}</span> : null}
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
    <label className="vc-sitem vc-choice" {...ui(id)} title={title} data-set={value ? true : undefined}>
      <span className="vc-slabel">{label}</span>
      <select value={value} aria-label={label} onChange={(e) => onPick(e.target.value)}>
        {list.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}
