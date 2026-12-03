/** my-prs-view — la vue Mes PR (note 0.16.0-mes-pr), ouverte par l'icône Mes PR de l'en-tête, au centre comme la vue
 *  des branches : les PR ouvertes dont l'utilisateur est l'auteur, de tous les projets ouverts dans VibeCoder
 *  (AgentsState.prs, dans l'ordre reçu). Une ligne par PR : le projet, dans la couleur de ses robots (color), et le
 *  titre, « Conflit » en rouge si GitHub en voit un, l'état de la CI (verte, rouge, en cours ; rien sans aucun check), la revue reçue (approuvée, changements demandés, commentée, aucune), le repère « prête à fusionner »
 *  (ready), et le repère --vc-wait quand elle t'attend (waiting) ; aucune PR : une phrase. Un clic sur une ligne :
 *  onPick(pr) (panel-app : l'agent sur sa branche montré, sinon sa page sur GitHub). Lecture seule : aucun bouton
 *  qui fusionne, pousse ou commente ; aucun autre bouton.
 *  Ne connaît pas : le pont (un rappel), gh, la règle de « prête » (le principal la pose).
 *  Utilisé par : panel-app (passée à vibe-coder). */
import type { CSSProperties, ReactElement } from 'react';
import type { Strings } from 'core/vibecoder';
import type { MyPr } from 'technicals/bridge';
import './my-prs-view.css';

type Props = { prs: MyPr[]; t: Strings; onPick(pr: MyPr): void };

const CI_STATE = { ok: 'ok', ko: 'ko', pending: 'warn', none: undefined } as const;
const REVIEW_STATE = { approved: 'ok', changes: 'ko', commented: undefined, none: undefined } as const;

export function MyPrsView({ prs, t, onPick }: Props): ReactElement {
  const s = t.myPrs;
  if (!prs.length) return <div className="vc-myprs-empty">{s.empty}</div>;
  return (
    <ul className="vc-myprs" aria-label={s.title}>
      {prs.map((p) => (
        <li key={p.key}>
          <button type="button" className="vc-myprs-item" data-waiting={p.waiting || undefined} title={s.pick(p.title)} onClick={() => onPick(p)}>
            <span className="vc-myprs-wait" role={p.waiting ? 'img' : undefined} aria-label={p.waiting ? s.waitingRow : undefined} title={p.waiting ? s.waitingRow : undefined} />
            <span className="vc-myprs-repo" style={p.color ? { '--vc-agent': p.color } as CSSProperties : undefined}>{p.repo}</span>
            <span className="vc-myprs-title">{p.title}</span>
            <span className="vc-myprs-marks">
              {p.conflict ? <span data-state="ko">{s.conflict}</span> : null}
              {p.ci !== 'none' ? <span data-state={CI_STATE[p.ci]}>{s.ci[p.ci]}</span> : null}
              <span data-state={REVIEW_STATE[p.review]}>{s.review[p.review]}</span>
              {p.ready ? <span data-state="ok">{s.ready}</span> : null}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
