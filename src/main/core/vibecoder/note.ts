/** note — où trouver la note du ticket : la clé que porte la branche (ticket ou
 *  version), le fichier de docs/tickets/ qui la nomme parmi ceux que la branche
 *  change ; et, des fichiers de docs/tickets/ que git ignore, celui nommé comme
 *  la branche (une note hors du projet). La note de référence du surlignage
 *  (nextRef, beforeOf) : posée au premier relevé où l'agent travaille, remplacée
 *  par le seul geste de l'utilisateur (Vu), repartie à rien quand la note change
 *  de fichier. Posée sans note (path null) : la première note qui paraît
 *  l'adopte, tout y est nouveau.
 *  Ne connaît pas : Electron, le disque, git (chemins et textes passés).
 *  Utilisé par : app/controllers/survey. */

// La clé que porte la branche : un ticket (G2-6675, WT-14), sinon une version (0.8.0) ; null sans rien de tout ça.
const noteKey = (branch: string): string | null => (
  /(?<![A-Za-z0-9])[A-Z][A-Z0-9]+-\d+(?![A-Za-z0-9])/.exec(branch)?.[0] ?? /(?<![\d.])\d+\.\d+\.\d+(?![\d])/.exec(branch)?.[0] ?? null);

const fileOf = (p: string) => p.slice(p.lastIndexOf('/') + 1);
// Le fichier est nommé comme la branche (`<type>/<nom>` → `<nom>.md`), casse ignorée.
const named = (p: string, branch: string) => fileOf(p).toLowerCase() === `${fileOf(branch)}.md`.toLowerCase();

// Le .md sous docs/tickets/ nommé comme la branche, sinon le premier (dans l'ordre des chemins) dont le nom contient sa
// clé en mot entier ; une branche sans ticket ni version : seulement le fichier nommé comme elle. `changed` : les
// fichiers que la branche change (la note du ticket en est, parfois avec celle d'un autre ticket de la même version) ;
// `ignored` : ceux de docs/tickets/ que git ignore, où les notes des branches passées restent : seul celui nommé comme
// la branche compte. null si aucun.
export function locateNote(changed: string[], ignored: string[], branch: string): string | null {
  const notes = [...changed, ...ignored.filter((p) => named(p, branch))].filter((p) => /(^|\/)docs\/tickets\/.*\.md$/i.test(p)).sort();
  const key = noteKey(branch);
  const word = key && new RegExp(`(?<![A-Za-z0-9])${key.replaceAll('.', '\\.')}(?![A-Za-z0-9])`, 'i');
  return notes.find((p) => named(p, branch)) ?? (word && notes.find((p) => word.test(fileOf(p)))) ?? null;
}

/* ---- La note de référence du surlignage --------------------------------------- */

export type NoteRef = { path: string | null; text: string };

// Au relevé : ref d'après la note du moment (null : pas de note) et `writing` (l'agent travaille). Sans ref : posée si writing ({ chemin, texte } ; sans note : { null, '' }),
// sinon null. Une ref sans chemin et une note : son chemin adopté, son texte gardé. Une ref d'un autre fichier
// que la note : repartie (null, puis posée si writing). Pas de note : la ref gardée telle quelle.
export function nextRef(ref: NoteRef | null, note: { path: string; text: string } | null, writing: boolean): NoteRef | null {
  if (!ref) return writing ? { path: note?.path ?? null, text: note?.text ?? '' } : null;
  if (!note) return ref;
  if (ref.path === null) return { path: note.path, text: ref.text };
  return ref.path === note.path ? ref : nextRef(null, note, writing);
}

// Le texte de référence à montrer (VibeNote.before) : celui de ref, si elle est de ce fichier et que la
// note a changé depuis ; sinon null (rien de surligné).
export function beforeOf(ref: NoteRef | null, note: { path: string; text: string }): string | null {
  return ref && ref.path === note.path && ref.text !== note.text ? ref.text : null;
}
