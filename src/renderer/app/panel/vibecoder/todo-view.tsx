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
import { todoBlocked } from 'core/vibecoder';
import type { VibeView } from 'technicals/bridge';
import './todo-view.css';

type Props = { todo: NonNullable<VibeView['todo']>; t: Strings; onPick(rank: number): void; onOpen(): void };

export function TodoView({ todo, t, onPick, onOpen }: Props): ReactElement {
  const s = t.todo;
  return (
    <div className="vc-todo">
      {todo.items.length ? (
        <ul className="vc-todo-list" aria-label={s.title}>
          {todo.items.map((item, rank) => {
            const blocked = todoBlocked(item, todo.onBase);
            const reason = blocked === 'launched' ? s.launched(item.branch ?? '') : blocked === 'noBase' ? s.noBase : null;
            return (
              <li key={rank}>
                <button type="button" className="vc-todo-item" disabled={blocked !== null} title={s.pick(item.title)} onClick={() => onPick(rank)}>
                  <span className="vc-todo-title">{item.title}</span>
                  <span className="vc-todo-source">{item.source ? s.source[item.source] : ''}</span>
                  {item.context ? <span className="vc-todo-context">{item.context}</span> : null}
                  {reason ? <span className="vc-todo-reason">{reason}</span> : null}
                </button>
              </li>
            );
          })}
        </ul>
      ) : <div className="vc-todo-empty">{s.empty}</div>}
      <button type="button" className="vc-todo-open" onClick={onOpen}>{s.openFile}</button>
    </div>
  );
}
