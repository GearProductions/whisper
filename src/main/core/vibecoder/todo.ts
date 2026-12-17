/** todo — la liste À faire d'un projet (note 0.16.0-a-faire), sans le disque : le fichier a-faire.md, à la racine du
 *  dossier des artefacts du projet, hors dépôt, du Markdown qu'écrivent l'agent (ses outils ordinaires) et l'utilisateur.
 *  Un élément : un titre `##`, sa phrase de contexte, une ligne `Source : demande | défaut | revue`, et `Branche : …`
 *  une fois lancé ; l'ordre du fichier est l'ordre de la liste.
 *  TODO_FILE : le nom du fichier ('a-faire.md'), que le panneau des artefacts ne liste pas (artifactList).
 *  parseTodo(text): VibeTodo[] — les éléments, dans l'ordre ; ce qui précède le premier `##` ignoré ; au plus TODO_MAX
 *  éléments, un titre (TITLE_MAX) et un contexte (CONTEXT_MAX) bornés ; un contexte sur plusieurs lignes tient en une.
 *  La ligne `Source : …` n'entre pas dans le contexte ; sa valeur (note 0.16.0-liste-a-faire) devient origin :
 *  demande → 'request', défaut → 'defect', revue → 'review' (casse et espaces de fin admis) ; une autre valeur ou
 *  aucune ligne : pas d'origin. Rien ne change de ce que l'appli écrit (withBranch, withoutBranch).
 *  Les lignes `Dépend de : <titre>` (note 0.16.0-a-faire-worktree-dependances), hors du contexte, une ou plusieurs :
 *  `waits`, le premier de ces titres encore dans la liste (un élément de ce titre, lancé ou non, parmi tous ceux du
 *  fichier, comparé borné comme le titre) ; aucun : absent. Un titre introuvable ne bloque pas ; lui-même ou une
 *  boucle : rien de spécial (il attend, la raison le montre).
 *  Les fins de ligne CRLF et les espaces de fin de ligne sont admis.
 *  Groupes (note 0.16.0-a-faire-groupes-etat) : un `##` suivi de `###` est un groupe (kind 'group'), ses `###` ses
 *  sous-tâches (kind 'sub', à la suite dans la liste), chacune lue comme un élément (contexte, Source, Dépend de,
 *  Branche) ; un `##` sans `###` : une tâche simple, comme avant. Un `##` qui porte sa ligne Branche avant son premier
 *  `###` reste une tâche simple lancée : ses `###` ne sont pas des éléments. `####` n'ouvre rien (une ligne de
 *  contexte) ; un `###` avant le premier `##` est ignoré. Les titres de Dépend de se cherchent parmi groupes,
 *  sous-tâches et tâches ; un Dépend de sous le titre d'un groupe (avant ses `###`) : waits sur le groupe et sur
 *  chacune de ses sous-tâches (la leur d'abord). Un groupe reste dans la liste tant qu'il a une sous-tâche.
 *  TodoTarget : ce que marque un lancement : group, le titre du groupe des sous-tâches (null : une tâche simple) ;
 *  titles, les titres à marquer (une tâche, une sous-tâche, ou les sous-tâches libres d'un groupe) ; issues (note
 *  0.16.0-a-faire-issues-github), les mêmes éléments par leur numéro d'issue quand ils en portent un (VibeTodo.issue :
 *  une issue, une sous-issue, ou les sous-issues libres d'un groupe ; jamais le numéro du groupe) ; absent : le fichier.
 *  todoTarget(items, rank): TodoTarget | null — la cible de l'élément de ce rang (le dernier relevé) : une tâche ou une
 *  sous-tâche ni lancée ni en attente (waits) ; un groupe : ses sous-tâches libres (ni lancées ni en attente), s'il
 *  en a et n'attend pas ; sinon, ou un rang inconnu : null (la demande part sans lien, new-worktree refuse).
 *  withBranch(text, title, branch, group?): string | null — le texte avec `Branche : <branch>` sous l'élément de ce
 *  titre (le premier de ce titre qui n'est pas déjà lancé : deux éléments du même titre se lancent l'un après
 *  l'autre) ; group : une sous-tâche de ce titre sous le `##` de ce groupe ; absent ou null : une tâche simple ; titre
 *  introuvable ou tous lancés : null, rien à écrire. Le titre se compare borné, comme parseTodo le rend.
 *  withoutBranch(text, branch): string | null — le texte sans les éléments (tâches, sous-tâches) dont la ligne Branche
 *  est celle-ci (livrés) ; un groupe vidé par ce retrait part avec eux ; aucun : null, rien à écrire.
 *  TodoFacts : ce que l'appli relève déjà : branches, les branches locales ; open, les têtes des PR ouvertes (Mes PR) ;
 *  merged, les branches dont l'agent qui y est voit la PR fusionnée.
 *  todoStates(items, facts): VibeTodo[] — les éléments, chaque lancé avec son state, le plus avancé : done (merged),
 *  testing (open), doing (branches), sinon launched ; rien n'est retenu d'un relevé à l'autre ; un groupe, une tâche
 *  pas lancée : sans state.
 *  todoRule(file, source?): string — la ligne « VibeCoder: » de la consigne d'un agent. source 'file' (par défaut) :
 *  où est le fichier, sa forme, quand l'alimenter (une demande qu'on ne fait pas tout de suite, un défaut relevé en
 *  route), la ligne `Dépend de : <titre>` (un titre de la liste du projet seulement), les groupes (`##` puis ses `###`,
 *  deux niveaux) ; ses outils ordinaires. source 'github' (note 0.16.0-a-faire-issues-github) : la liste est les issues
 *  ouvertes du dépôt ; quand l'alimenter, comme pour le fichier ; l'agent crée l'issue lui-même (`gh issue create`, ses
 *  propres autorisations) ; une ligne `Dépend de : #<n>` dans son texte ; un groupe, une issue qui liste ses
 *  sous-issues en lignes `- [ ] #<n>` ; jamais modifier, fermer ni commenter une issue ; le fichier n'est pas nommé.
 *  Ne connaît pas : le disque, Electron, git, gh, la page, le dossier des artefacts (le chemin est passé).
 *  Utilisé par : core/vibecoder (artifacts : TODO_FILE), app/controllers (todo, vibecoder, agents : todoRule). */
import type { VibeTodo, VibeTodoOrigin } from 'shared/bridge';

export const TODO_FILE = 'a-faire.md';
export const TODO_MAX = 200;   // les premiers éléments seulement
export const TITLE_MAX = 200;
export const CONTEXT_MAX = 500;

type Section = VibeTodo & { deps: string[]; start: number; end: number; last: number; parent?: Section };   // lignes [start, end) ; last : sa dernière non vide ; parent : le groupe d'une sous-tâche

const ORIGINS = new Map<string, VibeTodoOrigin>([['demande', 'request'], ['défaut', 'defect'], ['revue', 'review']]);

const field = (name: string, line: string) => new RegExp(`^${name}[ \\t]*:[ \\t]*(.*?)\\s*$`).exec(line)?.[1];

// Le texte découpé en éléments, sans borne de nombre ; eol : la fin de ligne du fichier, pour le réécrire à l'identique.
// Un groupe n'a pour lignes que les siennes, avant son premier `###` ; chaque sous-tâche a les siennes.
function sections(text: string) {
  const lines = text.split(/\r?\n/);
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const items: Section[] = [];
  let top: Section | undefined;   // le dernier `##`
  let cur: Section | undefined;   // l'élément qui reçoit les lignes
  const open = (title: string, i: number, kind?: 'group' | 'sub', parent?: Section): Section => {
    const item: Section = { title: title.trim().slice(0, TITLE_MAX).trim(), context: '', branch: null, deps: [], start: i, end: i + 1, last: i, parent };
    if (kind) item.kind = kind;
    items.push(item);
    return item;
  };
  lines.forEach((line, i) => {
    const title = /^##[ \t]+(\S.*)$/.exec(line)?.[1];
    const sub = /^###[ \t]+(\S.*)$/.exec(line)?.[1];
    if (title !== undefined) { top = cur = open(title, i); return; }
    if (sub !== undefined && top && !top.branch) {   // un `##` déjà lancé garde ses `###` : des lignes de contexte
      top.kind = 'group';
      cur = open(sub, i, 'sub', top);
      return;
    }
    if (!cur) return;
    cur.end = i + 1;
    if (!line.trim()) return;
    cur.last = i;
    const branch = field('Branche', line);
    const dep = field('Dépend de', line);
    if (dep !== undefined) { if (dep) cur.deps.push(dep.slice(0, TITLE_MAX).trim()); return; }   // la ligne Dépend de : ni contexte ni Branche
    const source = field('Source', line);
    if (source !== undefined) { cur.origin = ORIGINS.get(source.toLowerCase()) ?? cur.origin; return; }   // la ligne Source : ni contexte ni Branche
    if (branch !== undefined) cur.branch = branch || null;
    else cur.context = `${cur.context} ${line.trim()}`.trim().slice(0, CONTEXT_MAX);
  });
  return { lines, eol, items };
}

export function parseTodo(text: string): VibeTodo[] {
  const { items } = sections(text);
  const titles = new Set(items.map((i) => i.title));   // tous ceux du fichier, même au-delà de TODO_MAX
  return items.slice(0, TODO_MAX).map(({ title, context, branch, deps, kind, parent, origin }) => {
    const waits = (parent ? [...deps, ...parent.deps] : deps).find((d) => titles.has(d));   // une sous-tâche : les siens, puis ceux de son groupe
    return { title, context, branch, ...(kind && { kind }), ...(origin && { origin }), ...(waits !== undefined && { waits }) };
  });
}

export type TodoTarget = { group: string | null; titles: string[]; issues?: number[] };

export function todoTarget(items: VibeTodo[], rank: unknown): TodoTarget | null {
  if (typeof rank !== 'number' || !Number.isInteger(rank) || rank < 0) return null;
  const item = items[rank];
  if (!item || item.branch || item.waits) return null;
  const target = (group: string | null, picked: VibeTodo[]): TodoTarget => {
    const issues = picked.flatMap((i) => i.issue ?? []);   // les numéros, quand ils en portent ; jamais celui du groupe
    return { group, titles: picked.map((i) => i.title), ...(issues.length && { issues }) };
  };
  if (item.kind === 'sub') {
    let g = rank - 1;
    while (items[g]?.kind === 'sub') g--;
    return items[g]?.kind === 'group' ? target(items[g].title, [item]) : null;
  }
  if (item.kind !== 'group') return target(null, [item]);
  const free: VibeTodo[] = [];
  for (let i = rank + 1; items[i]?.kind === 'sub'; i++) if (!items[i].branch && !items[i].waits) free.push(items[i]);
  return free.length ? target(item.title, free) : null;
}

export type TodoFacts = { branches: string[]; open: string[]; merged: string[] };

export function todoStates(items: VibeTodo[], facts: TodoFacts): VibeTodo[] {
  return items.map((i) => {
    const b = i.branch;
    if (!b) return i;
    return { ...i, state: facts.merged.includes(b) ? 'done' : facts.open.includes(b) ? 'testing' : facts.branches.includes(b) ? 'doing' : 'launched' };
  });
}

export function withBranch(text: string, title: string, branch: string, group?: string | null): string | null {
  if (!branch.trim() || /[\r\n]/.test(branch)) return null;
  const { lines, eol, items } = sections(text);
  const item = items.find((i) => i.title === title && !i.branch && i.kind !== 'group' && (i.parent?.title ?? null) === (group ?? null));
  if (!item) return null;
  lines.splice(item.last + 1, 0, `Branche : ${branch.trim()}`);
  return lines.join(eol);
}

export function withoutBranch(text: string, branch: string): string | null {
  const { lines, eol, items } = sections(text);
  const gone = items.filter((i) => branch !== '' && i.branch === branch);
  if (!gone.length) return null;
  const emptied = items.filter((g) => g.kind === 'group' && items.every((s) => s.parent !== g || gone.includes(s)));   // un groupe a toujours une sous-tâche
  const drop = [...gone, ...emptied];
  return lines.filter((_, n) => !drop.some((i) => n >= i.start && n < i.end)).join(eol);
}

export function todoRule(file: string, source: 'file' | 'github' = 'file'): string {
  if (source === 'github') {
    return 'VibeCoder: the project\'s to-do list is the repository\'s open GitHub issues, shown by VibeCoder\'s "To do" view. '
      + 'Add an item by creating the issue yourself with `gh issue create` (your own permissions): a short title, then a sentence of context in its body. '
      + 'To make an issue wait for another, add a line `Dépend de : #<n>` in its body (one line per dependency; it stays greyed out until that issue is closed). '
      + 'To split an issue into sub-tasks, make it a group: create each sub-issue, then list them in the group\'s body, one line `- [ ] #<n>` each. '
      + 'Never edit, close or comment an issue: it closes when its pull request is merged. '
      + 'Create an issue when the user asks for something that is not done right away, '
      + 'and when you notice a defect on the way that is not yours to fix now; do not create one for what you do straight away.';
  }
  return `VibeCoder: the project's to-do list is the Markdown file ${file} (outside the repository, shared by its worktrees; `
    + 'the Artifacts panel does not list it), kept with your ordinary tools (Read, Edit, Write) and read by VibeCoder\'s "To do" view. '
    + 'One item per `## <short title>` heading, then one sentence of context, then a line `Source : demande | défaut | revue` '
    + '(demande: the user asked for it; défaut: you noticed a defect; revue: a review remark set aside); the file\'s order is the list\'s order. '
    + 'To make an item wait for another, add a line `Dépend de : <title>` under it, the title of another item in this list (one line per dependency; '
    + 'it stays greyed out until that item has left the list, i.e. its pull request is merged; never another project or a pull request). '
    + 'To split an item into sub-tasks, make it a group: its `## <title>` heading and a sentence of context, then one `### <title>` heading per sub-task, '
    + 'each written like an item (a sentence of context, `Source : …`, `Dépend de : …`); two levels only, never `####`; '
    + 'a `Dépend de` under the group\'s heading holds back the group and all its sub-tasks, and a `Dépend de` may name a group or a sub-task. '
    + 'Never write the `Branche : …` line yourself: VibeCoder adds it when the item is launched. '
    + 'Add an item, creating the file if needed, when the user asks for something that is not done right away, '
    + 'and when you notice a defect on the way that is not yours to fix now; do not add what you do straight away.';
}
