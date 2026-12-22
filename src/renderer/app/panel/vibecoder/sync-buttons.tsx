/** sync-buttons — à côté de la branche de l'en-tête : Pull, Rebase (et ▾ : sur
 *  la base, ou une branche locale) et Pousser, en icônes ; grisés quand une
 *  opération tourne ou qu'il n'y a rien à faire. La pastille de Rebase : de
 *  combien de commits la base a avancé. Le dernier échec de chacun en infobulle
 *  (data-ko). Pas de Rebase sur la branche de base.
 *  Ne connaît pas : le pont (rappel passé), git. Utilisé par : vibe-coder. */
import { useState } from 'react';
import type { Strings } from 'core/vibecoder';
import type { VibeOpArgs, VibeView } from 'technicals/bridge';
import { Icon } from './icons';
import { opRunning } from './op-button';
import { RebaseOnto, onBase, originBase } from './rebase-onto';
import './sync-buttons.css';

type Op = 'pull' | 'rebase' | 'push';
type Props = { view: VibeView; t: Strings; onRun(op: Op, args?: VibeOpArgs): void };

export function SyncButtons({ view, t, onRun }: Props) {
  const [onto, setOnto] = useState('');
  const { sync } = view;
  const base = originBase(view);
  const ahead = sync?.baseAhead ?? 0;
  const button = (id: Op, more: { args?: VibeOpArgs; off?: boolean; tip?: string[]; count?: number } = {}) => {
    const [label, hint] = t.ops[id];
    const last = view.ops[id]?.last;
    const failed = last && !last.ok ? last.line : null;
    return (
      <button type="button" className="vc-icon vc-sync-btn" data-ko={failed ? '' : undefined} disabled={more.off || opRunning(view)}
        title={[hint, ...more.tip ?? [], failed && `✗ ${failed}`].filter(Boolean).join('\n')} aria-label={label} onClick={() => onRun(id, more.args)}>
        <Icon name={id} />
        {more.count ? <span className="vc-sync-dot">{more.count}</span> : null}
      </button>
    );
  };
  return (
    <span className="vc-sync">
      {button('pull', { off: !!sync && !sync.behind, count: sync?.behind ?? 0 })}
      {onBase(view) ? null : (
        <>
          {button('rebase', { args: onto ? { onto } : {}, count: ahead, tip: [`${t.rebaseOnto} ${onto || base}`, ahead ? t.baseAhead(ahead, base) : ''] })}
          <RebaseOnto className="vc-sync-onto" view={view} t={t} value={onto} onChange={setOnto} />
        </>
      )}
      {button('push', { off: sync?.ahead === 0 })}
    </span>
  );
}
