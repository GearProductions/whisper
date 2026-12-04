/** todo-issues — la liste À faire d'un projet tenue dans les issues GitHub (note 0.16.0-a-faire-issues-github), sans
 *  le disque ni gh : les issues ouvertes (lues ailleurs) et le petit fichier des issues lancées.
 *  TodoIssue : une issue ouverte, son numéro, son titre, son texte (Markdown, tel quel).
 *  ISSUES_FILE : le nom du fichier des issues lancées ('a-faire-issues.md'), à côté de TODO_FILE dans le dossier des
 *  artefacts du projet, que le panneau des artefacts ne liste pas (artifactList) ; une ligne par issue lancée,
 *  « #<numéro> → <branche> ».
 *  issueTodo(issues, launched): VibeTodo[] — les éléments de la vue, dans l'ordre de GitHub, au plus TODO_MAX : une
 *  issue dont le texte a des lignes « - [ ] #n » (ou « - [x] #n ») est un groupe (kind 'group'), même si aucune n'est
 *  plus ouverte ; ses sous-issues ouvertes la suivent (kind 'sub'), dans l'ordre de ces lignes, montrées une seule
 *  fois (pas à leur place de GitHub ; une sous-issue de deux groupes : sous le premier). Chaque élément : issue, son
 *  numéro ; title, son titre ; context, son texte sans ces lignes ni les « Dépend de : #n », en une ligne bornée comme
 *  parseTodo ; waits, « #<n> <titre> » de la première « Dépend de : #n » encore ouverte (celles de son groupe aussi,
 *  pour une sous-issue) ; branch, celle de launched (parseLaunched), sinon null. Rien n'est inséré comme du HTML.
 *  parseLaunched(text): Map<number, string> — les lignes « #<numéro> → <branche> » du fichier ; une ligne mal formée
 *  ignorée ; un numéro deux fois : la première.
 *  withLaunched(text, numbers, branch): string | null — le texte avec une ligne « #<n> → <branch> » par numéro pas
 *  encore lancé ; aucun à écrire, une branche vide ou sur plusieurs lignes : null.
 *  withoutClosed(text, open): string | null — le texte sans les lignes dont l'issue n'est plus dans `open` (les numéros
 *  du dernier relevé : l'issue a quitté la liste) ; aucune : null, rien à écrire.
 *  Ne connaît pas : le disque, gh, Electron, la page, le fichier a-faire.md.
 *  Utilisé par : core/vibecoder (artifacts : ISSUES_FILE), app/controllers/todo. */
import type { VibeTodo } from 'shared/bridge';

export type TodoIssue = { number: number; title: string; body: string };

export const ISSUES_FILE = 'a-faire-issues.md';

export function issueTodo(_issues: TodoIssue[], _launched: Map<number, string>): VibeTodo[] {
  throw new Error('not implemented');
}

export function parseLaunched(_text: string): Map<number, string> {
  throw new Error('not implemented');
}

export function withLaunched(_text: string, _numbers: number[], _branch: string): string | null {
  throw new Error('not implemented');
}

export function withoutClosed(_text: string, _open: number[]): string | null {
  throw new Error('not implemented');
}
