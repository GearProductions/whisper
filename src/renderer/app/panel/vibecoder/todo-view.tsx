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
 *  Une lecture épurée (note 0.16.0-liste-a-faire), les gestes inchangés : ni cadre ni trait, de l'air (plus entre
 *  deux groupes) ; un groupe en en-tête de section (titre plus grand, en --vc-title), ses sous-tâches en retrait,
 *  plus légères ; une tâche simple entre les deux. Le contexte coupé après deux lignes (« … »), entier dans
 *  l'infobulle de l'élément. Des badges colorés par les rôles du thème : l'état d'un lancé (en cours : accent ; à
 *  tester : ambre ; fait : vert ; lancé seul : gris) et sa branche à côté, en police de code ; « Attend : <titre> » en
 *  violet ; la Source (item.origin) en pastille discrète, une couleur par source, rien sans elle (ni pour une issue). Grisé :
 *  le titre atténué, le badge lisible ; son infobulle dit la raison (state, waits) puis le contexte entier. Jamais --vc-wait.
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
            // noBase : une fois, au-dessus ; noFree : grisé sans raison. L'infobulle : la raison ou le geste, puis le contexte entier.
            // Lancé ou en attente, le titre (coupé à l'écran) ouvre l'infobulle ; pick le dit déjà.
            const lead = blocked === 'launched' ? `${named(item)}\n${s.state(item.state ?? 'launched', item.branch ?? '')}` : blocked === 'waits' ? `${named(item)}\n${s.waits(item.waits ?? '')}` : s.pick(item.title);
            return (
              <li key={rank} className={item.kind === 'group' ? 'vc-todo-group' : item.kind === 'sub' ? 'vc-todo-sub' : 'vc-todo-task'}>
                <button type="button" className="vc-todo-item" disabled={blocked !== null} title={item.context ? `${lead}\n\n${item.context}` : lead} onClick={() => onPick(rank)}>
                  <span className="vc-todo-head">
                    <span className="vc-todo-title">{named(item)}</span>
                    {item.origin && !item.issue ? <span className="vc-todo-origin" data-origin={item.origin}>{s.origin[item.origin]}</span> : null}
                  </span>
                  {item.branch ? (
                    <span className="vc-todo-meta">
                      <span className="vc-todo-badge" data-state={item.state ?? 'launched'}>{s.stateLabel[item.state ?? 'launched']}</span>
                      <code className="vc-todo-branch">{item.branch}</code>
                      {item.waits ? <span className="vc-todo-badge" data-kind="waits">{s.waits(item.waits)}</span> : null}
                    </span>
                  ) : item.waits ? <span className="vc-todo-meta"><span className="vc-todo-badge" data-kind="waits">{s.waits(item.waits)}</span></span> : null}
                  {item.context ? <span className="vc-todo-context">{item.context}</span> : null}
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
