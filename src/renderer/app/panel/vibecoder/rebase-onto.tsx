/** rebase-onto — sur quoi rebaser : la base du dépôt (valeur '', le défaut du
 *  principal) ou une branche locale. Aussi : la base telle qu'elle s'affiche
 *  (originBase), et si le dossier est sur elle (onBase).
 *  Ne connaît pas : le pont, git. Utilisé par : branches-view, vibe-coder (l'en-tête). */
import type { Strings } from 'core/vibecoder';
import type { VibeView } from 'technicals/bridge';

const baseName = (view: VibeView) => view.repo?.base.replace(/^origin\//, '') ?? '';
export const originBase = (view: VibeView) => `origin/${baseName(view)}`;
export const onBase = (view: VibeView) => view.repo?.branch === baseName(view);

export function RebaseOnto({ view, t, value, onChange }: { view: VibeView; t: Strings; value: string; onChange(v: string): void }) {
  return (
    <select value={value} title={t.rebaseOnto} aria-label={t.rebaseOnto} onChange={(e) => onChange(e.target.value)}>
      <option value="">{originBase(view)}</option>
      {(view.branches ?? []).filter((b) => b !== view.repo?.branch).map((b) => <option key={b} value={b}>{b}</option>)}
    </select>
  );
}
