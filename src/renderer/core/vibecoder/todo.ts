/** vibecoder/todo — la vue À faire sans le DOM (notes 0.16.0-a-faire, 0.16.0-a-faire-worktree-dependances,
 *  0.16.0-a-faire-groupes-etat).
 *  todoText(item, subs?): string — le texte qui remplit le champ de la nouvelle demande : le titre, puis sa phrase de
 *  contexte ; subs (un groupe : ses sous-tâches libres, todoFree) : une ligne par sous-tâche, son titre et sa phrase.
 *  Issues GitHub (note 0.16.0-a-faire-issues-github) : un élément qui porte un numéro (VibeTodo.issue) commence par
 *  « #<n> » (« #42 Titre », « - #13 Titre : phrase ») ; whole, un groupe dont subs sont toutes ses sous-issues encore
 *  ouvertes : son numéro aussi ; sinon le titre du groupe sans numéro (son issue ne se ferme pas avec cette PR).
 *  textAt (interne, todoPick et todoHeld) calcule whole : toutes les sous-tâches qui suivent le groupe sont libres,
 *  et le groupe n'est pas partial (VibeTodo.partial : une sous-issue ouverte est montrée sous un autre groupe).
 *  named(item, numbered?): string — « #<n> Titre » d'un élément qui porte un numéro (et numbered), sinon son titre.
 *  todoFree(items, rank): VibeTodo[] — les sous-tâches libres (ni lancées, ni en attente) du groupe de ce rang, dans
 *  l'ordre ; pas un groupe, ou un rang inconnu : aucune.
 *  todoBlocked(item, onBase, root, free?): 'launched' | 'waits' | 'noFree' | 'noBase' | null — pourquoi un élément est
 *  grisé : il porte une branche (lancé) ; il attend une dépendance encore dans la liste (waits) ; un groupe (free, le
 *  nombre de ses sous-tâches libres) sans sous-tâche libre (noFree) ; aucun agent du projet sur la base ni racine sur
 *  la copie principale d'où partir (noBase) ; null : cliquable.
 *  todoPick(todo, rank, shown): { text: string; show: string | null; branch?: string } | null — le clic sur l'élément
 *  de ce rang (une tâche, une sous-tâche ou un groupe, le texte de todoText avec todoFree) : le champ à remplir (son
 *  texte) et l'agent à montrer d'abord (null : l'affiché). Un agent sur la base :
 *  lui, sans branch (rien ne change). Aucun : la racine (root), et branch, le nom proposé dans la carte Créer que la
 *  page tient (todoBranch) ; un élément grisé, un rang inconnu ou une liste absente : null.
 *  todoHeld(todo, hold): boolean — la carte tenue (ou le rang d'une demande remplie) vaut encore : l'élément de son
 *  rang a le même texte au relevé (un groupe : ses sous-tâches libres comprises).
 *  todoBranch(title): string — un nom de branche tiré du titre : en minuscules, sans accents, les autres signes en
 *  tirets (ni au début, ni à la fin, ni deux de suite), borné ; un titre sans lettre ni chiffre : 'todo'.
 *  Ne connaît pas : le DOM, React, le pont, la convention de nommage du projet (le nom se corrige à la main).
 *  Utilisé par : app/panel (panel-app), app/panel/vibecoder (todo-view). */
import type { VibeTodo, VibeView } from 'technicals/bridge';

// « #n » devant un titre d'issue ; un élément du fichier (sans issue) : le titre seul.
export const named = (s: VibeTodo, numbered = true): string => (numbered && s.issue ? `#${s.issue} ${s.title}` : s.title);

export function todoText(item: VibeTodo, subs?: VibeTodo[], whole?: boolean): string {
  const context = item.context.trim();
  const title = named(item, item.kind !== 'group' || !!whole);   // un groupe incomplet : son issue ne se ferme pas
  const head = context ? `${title}\n${context}` : title;
  const lines = (subs ?? []).map((s) => (s.context.trim() ? `- ${named(s)} : ${s.context.trim()}` : `- ${named(s)}`));
  return [head, ...lines].join('\n');
}

// Les sous-tâches qui suivent le groupe de ce rang dans la liste plate, libres : ni lancées, ni en attente.
export function todoFree(items: VibeTodo[], rank: number): VibeTodo[] {
  if (items[rank]?.kind !== 'group') return [];   // un rang négatif ou non entier n'est pas une clé : undefined
  const subs: VibeTodo[] = [];
  for (let i = rank + 1; items[i]?.kind === 'sub'; i++) if (!items[i].branch && !items[i].waits) subs.push(items[i]);
  return subs;
}

export function todoBlocked(
  item: VibeTodo, onBase: string | null, root: string | null, free?: number,
): 'launched' | 'waits' | 'noFree' | 'noBase' | null {
  if (item.branch) return 'launched';
  if (item.waits) return 'waits';
  if (item.kind === 'group' && free === 0) return 'noFree';
  return onBase === null && !root ? 'noBase' : null;
}

// Le texte du champ pour l'élément de ce rang : un groupe emporte ses sous-tâches libres.
const textAt = (items: VibeTodo[], rank: number, item: VibeTodo): string => {
  const free = todoFree(items, rank);
  let subs = 0;   // whole : toutes les sous-tâches du groupe sont libres (les fermées ne sont plus dans la liste)
  while (items[rank + 1 + subs]?.kind === 'sub') subs++;
  return todoText(item, free, free.length === subs && !item.partial);   // partial : une sous-issue ouverte est ailleurs
};

// La carte tenue (rang, texte pris au clic) vaut encore : l'élément de ce rang a le même texte au relevé.
export function todoHeld(todo: VibeView['todo'], hold: { rank: number; text: string }): boolean {
  const item = todo?.items[hold.rank];
  return !!item && textAt(todo.items, hold.rank, item) === hold.text;
}

export function todoPick(
  todo: VibeView['todo'], rank: number, shown: string | null,
): { text: string; show: string | null; branch?: string } | null {
  const item = todo?.items[rank];   // un rang négatif ou non entier n'est pas une clé : undefined
  if (!todo || !item || todoBlocked(item, todo.onBase, todo.root, todoFree(todo.items, rank).length)) return null;
  const text = textAt(todo.items, rank, item);
  if (todo.onBase !== null) return { text, show: todo.onBase === shown ? null : todo.onBase };
  return { text, show: todo.root === shown ? null : todo.root, branch: todoBranch(item.title) };
}

const BRANCH_MAX = 50;

export const todoBranch = (title: string): string =>
  title.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-')
    .slice(0, BRANCH_MAX).replace(/^-+|-+$/g, '') || 'todo';
