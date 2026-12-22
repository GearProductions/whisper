/** op-button — le bouton d'une opération que l'appli fait elle-même (git,
 *  worktree) : son libellé, son explication en infobulle, grisé tant qu'une
 *  opération tourne ; dessous, le résultat (OpResult : « … » en cours, sinon sa
 *  dernière ligne, le détail à déplier).
 *  Ne connaît pas : le pont (rappel passé). Utilisé par : branches-view ;
 *  OpResult : artifacts-view, processes-view. */
import type { GitOp, Strings } from 'core/vibecoder';
import { ui } from 'shared/guide';
import type { VibeView } from 'technicals/bridge';
import { Icon } from './icons';

type Result = { running: boolean; last: { ok: boolean; line: string; detail?: string; time: number } | null };

export function OpResult({ op }: { op: Result | null | undefined }) {
  if (op?.running) return <span className="vc-direct-res" data-state="running">…</span>;
  const last = op?.last;
  if (!last?.line) return null;
  const said = <><span className="vc-direct-mark"><Icon name={last.ok ? 'ok' : 'ko'} /></span> {last.line}</>;
  if (!last.detail) return <span className="vc-direct-res" data-state={last.ok ? 'ok' : 'ko'} title={last.line}>{said}</span>;
  return (
    <details className="vc-direct-res" data-state={last.ok ? 'ok' : 'ko'}>
      <summary title={last.line}>{said}</summary>
      <pre className="vc-mono">{last.detail}</pre>
    </details>
  );
}

export const opRunning = (view: VibeView) => Object.values(view.ops).some((o) => o.running);

type Props = { id: Exclude<GitOp, 'switch-branch'>; view: VibeView; t: Strings; tone?: 'plain' | 'accent' | 'ghost'; disabled?: boolean; onRun(): void };

export function OpButton({ id, view, t, tone = 'plain', disabled, onRun }: Props) {
  const [label, hint] = t.ops[id];
  return (
    <span className="vc-direct">
      <button type="button" className="vc-run" {...ui(`branches.${id}`)} data-tone={tone} disabled={disabled || opRunning(view)} title={hint} onClick={onRun}>
        <span className="vc-run-label">{label}</span>
      </button>
      <OpResult op={view.ops[id]} />
    </span>
  );
}
