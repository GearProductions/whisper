/** palette — la palette Ctrl+K : un champ de recherche, les portées (Tab), les
 *  lignes par groupe (agents d'un dépôt, blocs de l'écran, actions), flèches,
 *  Entrée, Échap. Elle tient sa recherche, sa portée (`scope` : celle
 *  d'ouverture) et la ligne en surbrillance ; ce qu'elle liste et ce que fait
 *  Entrée viennent de core/switcher (paletteItems). Entrée ou un clic :
 *  onPick(ce que la ligne fait), l'appelant ferme la palette ; Échap ou un clic
 *  à côté : onClose.
 *  Ne connaît pas : le pont (que des rappels). Utilisé par : panel-app. */
import { useState } from 'react';
import { nextScope, paletteItems, SCOPES, tasksShown, treeMark, type PaletteItem, type PaletteMove, type Scope } from 'core/switcher';
import type { Strings } from 'core/vibecoder';
import type { AgentView, VibeView } from 'technicals/bridge';
import { Avatar } from './avatar';
import { Icon } from './icons';
import './palette.css';

type Props = { agents: AgentView[]; view: VibeView | null; scope: Scope; t: Strings; onPick(move: PaletteMove): void; onClose(): void };

export function Palette({ agents, view, scope: first, t, onPick, onClose }: Props) {
  const [scope, setScope] = useState(first);
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  const groups = paletteItems(agents, view, scope, query, t);
  const rows = groups.flatMap((g) => g.items);
  const current = Math.min(at, rows.length - 1);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const go = (i: number) => { e.preventDefault(); setAt(rows.length ? (i + rows.length) % rows.length : 0); };
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); }
    else if (e.key === 'Tab') { e.preventDefault(); setScope(nextScope(scope)); setAt(0); }
    else if (e.key === 'ArrowDown') go(current + 1);
    else if (e.key === 'ArrowUp') go(current - 1);
    else if (e.key === 'Enter' && rows[current]) { e.preventDefault(); onPick(rows[current].move); }
  };

  const here = view?.agentId ?? null;
  const keys = t.paletteKeys;
  return (
    <div className="vc-pal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="vc-pal" role="dialog" aria-modal="true" aria-label={t.paletteHint} onKeyDown={onKeyDown}>
        <label className="vc-pal-search">
          <Icon name="search" />
          <input className="vc-pal-input" autoFocus value={query} placeholder={t.paletteHint} aria-label={t.paletteHint}
            onChange={(e) => { setQuery(e.target.value); setAt(0); }} />
        </label>
        <div className="vc-pal-scopes" role="tablist">
          {SCOPES.map((s) => (
            <button key={s} type="button" role="tab" tabIndex={-1} aria-selected={s === scope} data-on={s === scope || undefined}
              onClick={() => { setScope(s); setAt(0); }}>{t.paletteScopes[s]}</button>
          ))}
        </div>
        <div className="vc-pal-list" role="listbox">
          {rows.length === 0 && <p className="vc-pal-empty">{t.noResult}</p>}
          {groups.map((g) => {
            const tree = g.items.flatMap((x) => (x.kind === 'agent' ? [x.agent] : []));
            return (
              <div key={g.id} role="group">
                <div className="vc-pal-group">{g.label}</div>
                {g.items.map((item) => {
                  const i = rows.indexOf(item);
                  return (
                    <div key={item.key} role="option" className="vc-pal-row" data-kind={item.kind} aria-selected={i === current}
                      ref={i === current ? (el) => el?.scrollIntoView?.({ block: 'nearest' }) : undefined}
                      onMouseMove={() => setAt(i)} onClick={() => onPick(item.move)}>
                      <Row item={item} t={t} here={here}
                        mark={item.kind === 'agent' ? treeMark(tree, tree.indexOf(item.agent)) : ''} />
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
        <div className="vc-pal-keys">
          {keys.map(([k, what], i) => (
            <span key={k} className={i === keys.length - 1 ? 'vc-pal-keys-last' : undefined}><kbd>{k}</kbd> {what}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

const ICONS = { block: '▢', op: '⎇', skill: '/', add: '+' };

type RowProps = { item: PaletteItem; t: Strings; here: string | null; mark: string };

function Row({ item, t, here, mark }: RowProps) {
  if (item.kind === 'row') {
    return (<>
      <span className="vc-pal-icon" aria-hidden="true">{ICONS[item.icon]}</span>
      <span className="vc-pal-name">{item.label}</span>
      <span className="vc-pal-end">{item.end}</span>
    </>);
  }
  const a = item.agent;
  const tasks = tasksShown(a);
  return (<>
    <span className="vc-pal-tree" data-child={a.parent ? true : undefined} aria-hidden="true">{mark}</span>
    <Avatar agent={a} />
    <span className="vc-pal-main">
      <span className="vc-pal-name"><strong>{a.parent ? t.agentTitle[a.title] : a.repo}</strong>
        {a.branch ? <span className="vc-pal-branch">{a.branch}</span> : null}</span>
      <span className="vc-pal-sub" data-activity={a.activity}>{tasks ? t.tasksWatch(tasks) : t.activity[a.activity]}</span>
    </span>
    <span className="vc-pal-end">{a.id === here ? t.paletteHere : ''}</span>
  </>);
}
