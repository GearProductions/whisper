/** todo — la liste À faire d'un projet (note 0.16.0-a-faire), sans le disque : le fichier a-faire.md, à la racine du
 *  dossier des artefacts du projet, hors dépôt, du Markdown qu'écrivent l'agent (ses outils ordinaires) et l'utilisateur.
 *  Un élément : un titre `##`, sa phrase de contexte, une ligne `Source : demande | défaut | revue`, et `Branche : …`
 *  une fois lancé ; l'ordre du fichier est l'ordre de la liste.
 *  TODO_FILE : le nom du fichier ('a-faire.md'), que le panneau des artefacts ne liste pas (artifactList).
 *  parseTodo(text): VibeTodo[] — les éléments, dans l'ordre ; ce qui précède le premier `##` ignoré ; au plus TODO_MAX
 *  éléments, un titre (TITLE_MAX) et un contexte (CONTEXT_MAX) bornés ; un contexte sur plusieurs lignes tient en une.
 *  La ligne `Source : …` est reconnue sans être gardée (ni dans le contexte, ni dans l'élément : la page ne l'affiche pas).
 *  Les lignes `Dépend de : <titre>` (note 0.16.0-a-faire-worktree-dependances), hors du contexte, une ou plusieurs :
 *  `waits`, le premier de ces titres encore dans la liste (un élément de ce titre, lancé ou non, parmi tous ceux du
 *  fichier, comparé borné comme le titre) ; aucun : absent. Un titre introuvable ne bloque pas ; lui-même ou une
 *  boucle : rien de spécial (il attend, la raison le montre).
 *  Les fins de ligne CRLF et les espaces de fin de ligne sont admis ; `###` n'ouvre pas un élément.
 *  todoTitle(items, rank): string | null — le titre de l'élément de ce rang (le dernier relevé), s'il n'est ni lancé
 *  ni en attente (waits) ; un rang inconnu, un élément lancé ou qui attend : null (la demande part sans lien,
 *  new-worktree refuse).
 *  withBranch(text, title, branch): string | null — le texte avec `Branche : <branch>` sous l'élément de ce titre (le
 *  premier de ce titre qui n'est pas déjà lancé : deux éléments du même titre se lancent l'un après l'autre) ; titre
 *  introuvable ou tous lancés : null, rien à écrire. Le titre se compare borné, comme parseTodo le rend.
 *  withoutBranch(text, branch): string | null — le texte sans l'élément dont la ligne Branche est celle-ci (livré) ;
 *  aucun : null, rien à écrire.
 *  todoRule(file): string — la ligne « VibeCoder: » de la consigne d'un agent : où est le fichier, sa forme, quand
 *  l'alimenter (une demande qu'on ne fait pas tout de suite, un défaut relevé en route), la ligne `Dépend de : <titre>`
 *  (un titre de la liste du projet seulement) ; ses outils ordinaires.
 *  Ne connaît pas : le disque, Electron, git, la page, le dossier des artefacts (le chemin est passé).
 *  Utilisé par : core/vibecoder (artifacts : TODO_FILE), app/controllers (todo, vibecoder, agents : todoRule). */
import type { VibeTodo } from 'shared/bridge';

export const TODO_FILE = 'a-faire.md';
export const TODO_MAX = 200;   // les premiers éléments seulement
export const TITLE_MAX = 200;
export const CONTEXT_MAX = 500;

type Section = VibeTodo & { deps: string[]; start: number; end: number; last: number };   // lignes [start, end) ; last : sa dernière non vide

const field = (name: string, line: string) => new RegExp(`^${name}[ \\t]*:[ \\t]*(.*?)\\s*$`).exec(line)?.[1];

// Le texte découpé en éléments, sans borne de nombre ; eol : la fin de ligne du fichier, pour le réécrire à l'identique.
function sections(text: string) {
  const lines = text.split(/\r?\n/);
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const items: Section[] = [];
  lines.forEach((line, i) => {
    const title = /^##[ \t]+(\S.*)$/.exec(line)?.[1];
    if (title !== undefined) {
      items.push({ title: title.trim().slice(0, TITLE_MAX).trim(), context: '', branch: null, deps: [], start: i, end: i + 1, last: i });
      return;
    }
    const cur = items[items.length - 1];
    if (!cur) return;
    cur.end = i + 1;
    if (!line.trim()) return;
    cur.last = i;
    const branch = field('Branche', line);
    const dep = field('Dépend de', line);
    if (dep !== undefined) { if (dep) cur.deps.push(dep.slice(0, TITLE_MAX).trim()); return; }   // la ligne Dépend de : ni contexte ni Branche
    if (field('Source', line) !== undefined) return;   // la ligne Source : reconnue (ni contexte ni lue : la page ne l'affiche pas)
    if (branch !== undefined) cur.branch = branch || null;
    else cur.context = `${cur.context} ${line.trim()}`.trim().slice(0, CONTEXT_MAX);
  });
  return { lines, eol, items };
}

export function parseTodo(text: string): VibeTodo[] {
  const { items } = sections(text);
  const titles = new Set(items.map((i) => i.title));   // tous ceux du fichier, même au-delà de TODO_MAX
  return items.slice(0, TODO_MAX).map(({ title, context, branch, deps }) => {
    const waits = deps.find((d) => titles.has(d));
    return waits === undefined ? { title, context, branch } : { title, context, branch, waits };
  });
}

export function todoTitle(items: VibeTodo[], rank: unknown): string | null {
  if (typeof rank !== 'number' || !Number.isInteger(rank) || rank < 0) return null;
  const item = items[rank];
  return item && !item.branch && !item.waits ? item.title : null;
}

export function withBranch(text: string, title: string, branch: string): string | null {
  if (!branch.trim() || /[\r\n]/.test(branch)) return null;
  const { lines, eol, items } = sections(text);
  const item = items.find((i) => i.title === title && !i.branch);
  if (!item) return null;
  lines.splice(item.last + 1, 0, `Branche : ${branch.trim()}`);
  return lines.join(eol);
}

export function withoutBranch(text: string, branch: string): string | null {
  const { lines, eol, items } = sections(text);
  const gone = items.filter((i) => branch !== '' && i.branch === branch);
  if (!gone.length) return null;
  return lines.filter((_, n) => !gone.some((i) => n >= i.start && n < i.end)).join(eol);
}

export function todoRule(file: string): string {
  return `VibeCoder: the project's to-do list is the Markdown file ${file} (outside the repository, shared by its worktrees; `
    + 'the Artifacts panel does not list it), kept with your ordinary tools (Read, Edit, Write) and read by VibeCoder\'s "To do" view. '
    + 'One item per `## <short title>` heading, then one sentence of context, then a line `Source : demande | défaut | revue` '
    + '(demande: the user asked for it; défaut: you noticed a defect; revue: a review remark set aside); the file\'s order is the list\'s order. '
    + 'To make an item wait for another, add a line `Dépend de : <title>` under it, the title of another item in this list (one line per dependency; '
    + 'it stays greyed out until that item has left the list, i.e. its pull request is merged; never another project or a pull request). '
    + 'Never write the `Branche : …` line yourself: VibeCoder adds it when the item is launched. '
    + 'Add an item, creating the file if needed, when the user asks for something that is not done right away, '
    + 'and when you notice a defect on the way that is not yours to fix now; do not add what you do straight away.';
}
