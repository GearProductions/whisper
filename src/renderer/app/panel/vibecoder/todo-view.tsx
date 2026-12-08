/** todo-view — la vue À faire (notes 0.16.0-a-faire, 0.16.0-a-faire-worktree-dependances), ouverte par l'icône À faire
 *  de l'en-tête, au centre comme Mes PR :
 *  la liste du projet de l'agent affiché (VibeView.todo, dans l'ordre du fichier). Une ligne par élément : son titre et
 *  sa phrase de contexte (sa source, lue dans le fichier, n'est pas affichée : retour d'essai du 3 déc.) ; grisé
 *  (todoBlocked de core/vibecoder, avec onBase et root) : lancé, sa branche dite sur sa ligne ; en attente d'une
 *  dépendance, « attend : <titre> » sur sa ligne ; aucun agent du projet sur la copie principale (ni sur la base),
 *  dit une seule fois, au-dessus de la liste. Groupes et état (note 0.16.0-a-faire-groupes-etat) : les sous-tâches en
 *  retrait sous leur groupe ; un groupe sans sous-tâche libre (noFree) grisé sans raison sur sa ligne ; un élément
 *  lancé dit son état et sa branche (« en cours · feat/x », « à tester · feat/x », « fait · feat/x » ; lancé seul :
 *  « lancé : feat/x », comme avant) ; un élément pas lancé n'en dit rien. Un clic sur un élément cliquable, groupe,
 *  sous-tâche ou tâche : onPick(rang) (panel-app :
 *  le champ de la nouvelle demande rempli, l'agent sur la base montré au besoin ; sinon la racine montrée, sa carte
 *  Créer tenue par la page). Un seul autre geste : ouvrir le
 *  fichier dans l'éditeur (onOpen) ; aucun bouton pour ajouter, retirer ou réordonner. Aucun élément : une phrase.
 *  Le texte d'un élément est rendu en texte, jamais comme du HTML.
 *  Issues GitHub (note 0.16.0-a-faire-issues-github) : todo.source 'github', le titre d'une issue précédé de son
 *  numéro (« #42 »), le lien « Ouvrir les issues » (openIssues) au lieu de « Ouvrir le fichier », le même onOpen (le
 *  principal ouvre leur page dans le navigateur) ; aucun élément : emptyIssues, ou issuesUnavailable si gh a échoué sans liste gardée (unavailable).
 *  Ne connaît pas : le pont (des rappels), le fichier, gh, git.
 *  Utilisé par : panel-app (passée à vibe-coder). */
import type { ReactElement } from 'react';
import type { Strings } from 'core/vibecoder';
import { named, todoBlocked, todoFree } from 'core/vibecoder';
import type { VibeView } from 'technicals/bridge';
import './todo-view.css';

type Props = { todo: NonNullable<VibeView['todo']>; t: Strings; onPick(rank: number): void; onOpen(): void };

export function TodoView({ todo, t, onPick, onOpen }: Props): ReactElement {
  const s = t.todo;
  const github = todo.source === 'github';
  return (
    <div className="vc-todo">
      {todo.items.length && todo.onBase === null && !todo.root ? <p className="vc-todo-reason">{s.noBase}</p> : null}
      {todo.items.length ? (
        <ul className="vc-todo-list" aria-label={s.title}>
          {todo.items.map((item, rank) => {
            const blocked = todoBlocked(item, todo.onBase, todo.root, todoFree(todo.items, rank).length);
            // noBase : une fois, au-dessus ; noFree : grisé sans raison
            const reason = blocked === 'launched' ? s.state(item.state ?? 'launched', item.branch ?? '') : blocked === 'waits' ? s.waits(item.waits ?? '') : null;
            return (
              <li key={rank} className={item.kind === 'sub' ? 'vc-todo-sub' : undefined}>
                <button type="button" className="vc-todo-item" disabled={blocked !== null} title={s.pick(item.title)} onClick={() => onPick(rank)}>
                  <span className="vc-todo-title">{named(item)}</span>
                  {item.context ? <span className="vc-todo-context">{item.context}</span> : null}
                  {reason ? <span className="vc-todo-reason">{reason}</span> : null}
                </button>
              </li>
            );
          })}
        </ul>
      ) : <div className="vc-todo-empty">{todo.unavailable ? s.issuesUnavailable : github ? s.emptyIssues : s.empty}</div>}
      <button type="button" className="vc-todo-open" onClick={onOpen}>{github ? s.openIssues : s.openFile}</button>
    </div>
  );
}
