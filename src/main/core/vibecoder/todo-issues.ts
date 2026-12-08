/** todo-issues — la liste À faire d'un projet tenue dans les issues GitHub (note 0.16.0-a-faire-issues-github), sans
 *  le disque ni gh : les issues ouvertes (lues ailleurs) et le petit fichier des issues lancées.
 *  Les issues ouvertes sont des GhIssue (technicals/github) : numéro, titre, texte (Markdown, tel quel).
 *  ISSUES_FILE : le nom du fichier des issues lancées ('a-faire-issues.md'), à côté de TODO_FILE dans le dossier des
 *  artefacts du projet, que le panneau des artefacts ne liste pas (artifactList) ; une ligne par issue lancée,
 *  « #<numéro> → <branche> ».
 *  issueTodo(issues, launched): VibeTodo[] — les éléments de la vue, dans l'ordre de GitHub, au plus TODO_MAX : une
 *  issue dont le texte a des lignes « - [ ] #n » (ou « - [x] #n ») est un groupe (kind 'group'), même si aucune n'est
 *  plus ouverte ; ses sous-issues ouvertes la suivent (kind 'sub'), dans l'ordre de ces lignes, montrées une seule
 *  fois (pas à leur place de GitHub ; une sous-issue de deux groupes : sous le premier ; une sous-issue qui est
 *  elle-même un groupe : une sous-issue, ses propres lignes ne comptent plus ; une ligne vers elle-même : ignorée). Chaque élément : issue, son
 *  numéro ; title, son titre ; context, son texte sans ces lignes ni les « Dépend de : #n », en une ligne bornée comme
 *  parseTodo ; waits, « #<n> <titre> » de la première « Dépend de : #n » encore ouverte (celles de son groupe aussi,
 *  pour une sous-issue) ; partial, sur un groupe dont une sous-issue ouverte
 *  est montrée sous un autre groupe ; branch, celle de launched (parseLaunched), sinon null. Rien n'est inséré comme du HTML.
 *  parseLaunched(text): Map<number, string> — les lignes « #<numéro> → <branche> » du fichier ; une ligne mal formée
 *  ignorée ; un numéro deux fois : la première.
 *  withLaunched(text, numbers, branch): string | null — le texte avec une ligne « #<n> → <branch> » par numéro pas
 *  encore lancé ; aucun à écrire, une branche vide ou sur plusieurs lignes : null.
 *  withoutClosed(text, open): string | null — le texte sans les lignes dont l'issue n'est plus dans `open` (les numéros
 *  du dernier relevé : l'issue a quitté la liste) ; aucune : null, rien à écrire.
 *  Ne connaît pas : le disque, gh, Electron, la page, le fichier a-faire.md.
 *  Utilisé par : core/vibecoder (artifacts : ISSUES_FILE), app/controllers/todo. */
import type { VibeTodo } from 'shared/bridge';
import type { GhIssue } from 'technicals/github';
import { CONTEXT_MAX, TITLE_MAX, TODO_MAX } from './todo';

export const ISSUES_FILE = 'a-faire-issues.md';

const GROUP_LINE = /^\s*[-*+]\s+\[[ xX]\]\s+#(\d+)\b/;
const DEP_LINE = /^\s*Dépend de[ \t]*:(.*)$/;
const LAUNCHED_LINE = /^\s*#(\d+)[ \t]*→[ \t]*(\S.*?)\s*$/;

const bound = (s: string) => s.trim().slice(0, TITLE_MAX).trim();
const eolOf = (text: string) => (text.includes('\r\n') ? '\r\n' : '\n');
const launchedLine = (line: string): [number, string] | null => {
  const m = LAUNCHED_LINE.exec(line);
  return m && Number(m[1]) > 0 ? [Number(m[1]), m[2]] : null;
};

// Le texte d'une issue : ses sous-issues (lignes de groupe, sans elle-même ni doublon), ses dépendances, son contexte.
function read({ number, body }: GhIssue) {
  const subs: number[] = [], deps: number[] = [], context: string[] = [];
  for (const line of body.split(/\r?\n/)) {
    const sub = GROUP_LINE.exec(line)?.[1];
    if (sub !== undefined) { if (Number(sub) !== number && !subs.includes(Number(sub))) subs.push(Number(sub)); continue; }
    const dep = DEP_LINE.exec(line)?.[1];
    if (dep !== undefined) { for (const m of dep.matchAll(/#(\d+)/g)) deps.push(Number(m[1])); continue; }
    if (line.trim()) context.push(line.trim());
  }
  return { subs, deps, context: context.join(' ').slice(0, CONTEXT_MAX) };
}

export function issueTodo(issues: GhIssue[], launched: Map<number, string>): VibeTodo[] {
  const open = new Map(issues.map((i) => [i.number, { title: bound(i.title), ...read(i) }]));
  // sous-issue -> son groupe : le premier qui la liste ; une issue déjà sous-issue ne porte pas de sous-issues
  // (deux niveaux : celles qu'elle avait prises sont rendues à leur place)
  const owner = new Map<number, number>();
  for (const { number } of issues) {
    if (owner.has(number)) continue;
    for (const s of open.get(number)!.subs) {
      if (!open.has(s) || owner.has(s)) continue;
      for (const [k, v] of owner) if (v === s) owner.delete(k);
      owner.set(s, number);
    }
  }
  const item = (n: number, kind?: 'group' | 'sub', group?: number): VibeTodo => {
    const { title, context, deps } = open.get(n)!;
    const wait = [...deps, ...(group ? open.get(group)!.deps : [])].find((d) => open.has(d));
    return {
      issue: n, title, context, branch: launched.get(n) ?? null,
      ...(kind && { kind }), ...(wait !== undefined && { waits: `#${wait} ${open.get(wait)!.title}` }),
    };
  };
  const items: VibeTodo[] = [];
  for (const { number } of issues) {
    if (owner.has(number)) continue;
    const { subs } = open.get(number)!;
    const lost = subs.some((s) => open.has(s) && owner.get(s) !== number);   // montrée sous un autre groupe
    items.push({ ...item(number, subs.length ? 'group' : undefined), ...(lost && { partial: true as const }) });
    for (const s of subs) if (owner.get(s) === number) items.push(item(s, 'sub', number));
  }
  return items.slice(0, TODO_MAX);
}

export function parseLaunched(text: string): Map<number, string> {
  const map = new Map<number, string>();
  for (const line of text.split(/\r?\n/)) {
    const l = launchedLine(line);
    if (l && !map.has(l[0])) map.set(...l);
  }
  return map;
}

export function withLaunched(text: string, numbers: number[], branch: string): string | null {
  const b = branch.trim();
  if (!b || /[\r\n]/.test(b)) return null;
  const known = parseLaunched(text);
  const fresh = [...new Set(numbers)].filter((n) => !known.has(n));
  if (!fresh.length) return null;
  const eol = eolOf(text);
  return (text === '' || /\n$/.test(text) ? text : text + eol) + fresh.map((n) => `#${n} → ${b}${eol}`).join('');
}

export function withoutClosed(text: string, open: number[]): string | null {
  const lines = text.split(/\r?\n/);
  const kept = lines.filter((line) => { const l = launchedLine(line); return !l || open.includes(l[0]); });
  return kept.length === lines.length ? null : kept.join(eolOf(text));
}
