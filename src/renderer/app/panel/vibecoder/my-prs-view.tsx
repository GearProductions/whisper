/** my-prs-view — la vue Mes PR (note 0.16.0-mes-pr), ouverte par l'icône Mes PR de l'en-tête, au centre comme la vue
 *  des branches : les PR ouvertes dont l'utilisateur est l'auteur, de tous les projets ouverts dans VibeCoder
 *  (AgentsState.prs, dans l'ordre reçu). Une ligne par PR : le projet et le titre, l'état de la CI (verte, rouge, en
 *  cours), la revue reçue (approuvée, changements demandés, commentée, aucune), le repère « prête à fusionner »
 *  (ready), et le repère --vc-wait quand elle t'attend (waiting) ; aucune PR : une phrase. Un clic sur une ligne :
 *  onPick(pr) (panel-app : l'agent sur sa branche montré, sinon sa page sur GitHub). Lecture seule : aucun bouton
 *  qui fusionne, pousse ou commente ; aucun autre bouton.
 *  Ne connaît pas : le pont (un rappel), gh, la règle de « prête » (le principal la pose).
 *  Utilisé par : panel-app (passée à vibe-coder). */
import type { ReactElement } from 'react';
import type { Strings } from 'core/vibecoder';
import type { MyPr } from 'technicals/bridge';
import './my-prs-view.css';

type Props = { prs: MyPr[]; t: Strings; onPick(pr: MyPr): void };

export function MyPrsView({ prs, t, onPick }: Props): ReactElement {
  void prs; void t; void onPick;
  throw new Error('not implemented');
}
