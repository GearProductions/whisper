/** vibecoder/todo — la vue À faire sans le DOM (note 0.16.0-a-faire).
 *  todoText(item): string — le texte qui remplit le champ de la nouvelle demande : le titre, puis sa phrase de contexte.
 *  todoBlocked(item, onBase): 'launched' | 'noBase' | null — pourquoi un élément est grisé : il porte une branche
 *  (lancé), ou aucun agent du projet n'est sur la base ; null : cliquable.
 *  todoPick(todo, rank, shown): { rank: number; text: string; show: string | null } | null — le clic sur l'élément de
 *  ce rang : le champ à remplir (son texte), le rang à joindre à la demande, et l'agent à montrer d'abord (celui sur la
 *  base, s'il n'est pas l'affiché ; null : l'affiché y est) ; un élément grisé ou un rang inconnu : null.
 *  Ne connaît pas : le DOM, React, le pont.
 *  Utilisé par : app/panel (panel-app), app/panel/vibecoder (todo-view). */
import type { VibeTodo, VibeView } from 'technicals/bridge';

export function todoText(_item: VibeTodo): string {
  throw new Error('not implemented');
}

export function todoBlocked(_item: VibeTodo, _onBase: string | null): 'launched' | 'noBase' | null {
  throw new Error('not implemented');
}

export function todoPick(
  _todo: VibeView['todo'], _rank: number, _shown: string | null,
): { rank: number; text: string; show: string | null } | null {
  throw new Error('not implemented');
}
