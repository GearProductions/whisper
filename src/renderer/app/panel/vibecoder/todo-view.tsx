/** todo-view — la vue À faire (note 0.16.0-a-faire), ouverte par l'icône À faire de l'en-tête, au centre comme Mes PR :
 *  la liste du projet de l'agent affiché (VibeView.todo, dans l'ordre du fichier). Une ligne par élément : son titre, sa
 *  phrase de contexte, sa source (demande, défaut, revue) ; grisé, avec sa raison (todoBlocked de core/vibecoder) :
 *  lancé (sa branche) ou aucun agent du projet sur la base. Un clic sur un élément cliquable : onPick(rang) (panel-app :
 *  le champ de la nouvelle demande rempli, l'agent sur la base montré au besoin). Un seul autre geste : ouvrir le
 *  fichier dans l'éditeur (onOpen) ; aucun bouton pour ajouter, retirer ou réordonner. Aucun élément : une phrase.
 *  Le texte d'un élément est rendu en texte, jamais comme du HTML.
 *  Ne connaît pas : le pont (des rappels), le fichier, gh, git.
 *  Utilisé par : panel-app (passée à vibe-coder). */
import type { ReactElement } from 'react';
import type { Strings } from 'core/vibecoder';
import type { VibeView } from 'technicals/bridge';

type Props = { todo: NonNullable<VibeView['todo']>; t: Strings; onPick(rank: number): void; onOpen(): void };

export function TodoView(_props: Props): ReactElement {
  throw new Error('not implemented');
}
