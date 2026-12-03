/** todo — la liste À faire d'un projet (note 0.16.0-a-faire), sans le disque : le fichier a-faire.md, à la racine du
 *  dossier des artefacts du projet, hors dépôt, du Markdown qu'écrivent l'agent (ses outils ordinaires) et l'utilisateur.
 *  Un élément : un titre `##`, sa phrase de contexte, une ligne `Source : demande | défaut | revue`, et `Branche : …`
 *  une fois lancé ; l'ordre du fichier est l'ordre de la liste.
 *  TODO_FILE : le nom du fichier ('a-faire.md'), que le panneau des artefacts ne liste pas (artifactList).
 *  parseTodo(text): VibeTodo[] — les éléments, dans l'ordre ; ce qui précède le premier `##` ignoré ; au plus TODO_MAX
 *  éléments, un titre et un contexte bornés.
 *  todoTitle(items, rank): string | null — le titre de l'élément de ce rang (le dernier relevé), s'il n'est pas lancé ;
 *  un rang inconnu ou un élément lancé : null (la demande part sans lien).
 *  withBranch(text, title, branch): string | null — le texte avec `Branche : <branch>` sous l'élément de ce titre (le
 *  premier, s'il n'est pas déjà lancé) ; titre introuvable ou déjà lancé : null, rien à écrire.
 *  withoutBranch(text, branch): string | null — le texte sans l'élément dont la ligne Branche est celle-ci (livré) ;
 *  aucun : null, rien à écrire.
 *  todoRule(file): string — la ligne « VibeCoder: » de la consigne d'un agent : où est le fichier, sa forme, quand
 *  l'alimenter (une demande qu'on ne fait pas tout de suite, un défaut relevé en route) ; ses outils ordinaires.
 *  Ne connaît pas : le disque, Electron, git, la page, le dossier des artefacts (le chemin est passé).
 *  Utilisé par : core/vibecoder (artifacts : TODO_FILE), app/controllers (todo, vibecoder, agents : todoRule). */
import type { VibeTodo } from 'shared/bridge';

export const TODO_FILE = 'a-faire.md';
export const TODO_MAX = 200;   // les premiers éléments seulement

export function parseTodo(_text: string): VibeTodo[] {
  throw new Error('not implemented');
}

export function todoTitle(_items: VibeTodo[], _rank: unknown): string | null {
  throw new Error('not implemented');
}

export function withBranch(_text: string, _title: string, _branch: string): string | null {
  throw new Error('not implemented');
}

export function withoutBranch(_text: string, _branch: string): string | null {
  throw new Error('not implemented');
}

export function todoRule(_file: string): string {
  throw new Error('not implemented');
}
