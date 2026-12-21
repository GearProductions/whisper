/** note — la note du ticket lue par ses titres, sans modèle : son titre, si
 *  « Ce que ça fait » est rédigée, ses rubriques, les lignes de « Ce que ça ne
 *  doit pas faire » et leur marque (→ invariant, variant…), les modules de la
 *  « Forme » (si elle a un bloc de code et pas de titre ###, seules les lignes de
 *  ses blocs comptent) et leur contrat ; une entrée peut avoir plusieurs chemins
 *  (« a.ts + b.ts  contrat » : des fichiers qui ne compilent qu'ensemble).
 *  Et où la trouver : la clé que porte la branche (ticket ou version), le
 *  fichier de docs/tickets/ qui la nomme parmi ceux que la branche change ;
 *  locateNote : parmi eux et, des fichiers de docs/tickets/ que git ignore, celui nommé
 *  comme la branche (une note hors du projet, note 0.16.0-notes-hors-projet), et si elle est ignorée.
 *  Les questions ouvertes ne sont pas dans la note (<sorties>/questions.md).
 *  Sa conception (noteDesign) : « Ce que ça fait » et les rubriques qui la suivent,
 *  hors la Forme — la source de l'étape Forme (note 0.15.0-ecran-statuts).
 *  La ligne d'une règle (note 0.16.0-parcours-entre-tickets) : invariantLine(text: string): string — le texte d'une ligne de
 *  « Ce que ça ne doit pas faire » coupé juste après sa marque « → invariant » (la flèche et le mot gardés) : une décision
 *  écrite dessous, que parseNote colle à la ligne, ne compte pas ; une ligne sans cette marque : telle quelle.
 *  Ne connaît pas : Electron, le disque, git (texte et chemins passés).
 *  Utilisé par : core/vibecoder (journey : parseNote ; step-checks, marks, journey : noteDesign), app/controllers/vibecoder
 *  (branchNoteKey, locateNote, parseNote), core/vibecoder (outputs, engine : invariantLine). */
import type { MustNotMark } from 'shared/bridge';
import { oneLine } from 'helpers';

export type NoteFacts = {
  title: string;
  filled: boolean;                                      // « Ce que ça fait » est rédigée
  sections: { name: string; text: string }[];
  mustNot: { text: string; mark: MustNotMark }[];       // « Ce que ça ne doit pas faire »
  // la Forme : chemin (la ligne des chemins telle quelle), chacun d'eux, expose · ne connaît pas · utilisé par
  modules: { path: string; paths: string[]; contract: string }[];
  forme: string;
};

// Les rubriques, reconnues au début de leur titre (casse, accents et apostrophes ignorés), en français et en anglais.
const DOES = /^(ce que ca fait|what it does)/;
const MUST_NOT = /^(ce que ca ne doit|what it (must|should)(n't| not| never))/;
const FORME = /^(forme|shape|form)\b/;
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[’`]/g, '\'');

const BULLET = /^\s*(?:[-*+]|\d+[.)])\s+/;
const placeholder = (s: string) => /^\(.*\)$/.test(s);

export function parseNote(md: string): NoteFacts {
  let title = '';
  const sections: { name: string; text: string }[] = [];
  let fence = false;
  for (const line of md.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    const h = fence ? null : /^(#{1,2})\s+(.*?)\s*$/.exec(line);
    if (h && h[1] === '##') sections.push({ name: h[2], text: '' });
    else if (h && !title) title = h[2];
    else if (sections.length) sections[sections.length - 1].text += `${line}\n`;
  }
  for (const s of sections) s.text = s.text.replace(/^\s*\n|\s+$/g, '');
  const find = (re: RegExp) => sections.find((s) => re.test(norm(s.name)));
  const does = find(DOES)?.text ?? '';
  const forme = find(FORME)?.text ?? '';
  return {
    title,
    filled: does.split('\n').map((l) => l.replace(BULLET, '').trim()).some((l) => l && !placeholder(l)),
    sections,
    mustNot: items(find(MUST_NOT)?.text ?? '').filter((t) => !placeholder(t)).map((text) => ({ text, mark: markOf(text) })),
    modules: modulesOf(forme),
    forme,
  };
}

// Des lignes « → invariant » dans « Ce que ça ne doit pas faire » (step-checks, journey : l'étape Invariants n'a
// rien à écrire sans elles).
export function hasInvariantLines(text: string): boolean {
  return parseNote(text).mustNot.some((m) => m.mark === 'invariant');
}

// La ligne d'une règle coupée après « → invariant » : voir l'en-tête.
export function invariantLine(text: string): string {
  const m = /(?:→|->)\s*invariant\w*/i.exec(text);
  return m ? text.slice(0, m.index + m[0].length) : text;
}

// La conception de la note : de « Ce que ça fait » (son titre compris) à la fin, chaque rubrique ## avec son titre,
// sauf la Forme (que l'étape Forme écrit elle-même) ; le titre # et ce qui précède ignorés ; sans « Ce que ça fait » :
// toutes les rubriques hors Forme ; '' sans rubrique.
export function noteDesign(md: string): string {
  // Les rubriques de parseNote (titres ## hors blocs de code, fins de ligne normalisées) ; texte rogné, titre remis.
  const { sections } = parseNote(md);
  const from = Math.max(0, sections.findIndex((s) => DOES.test(norm(s.name))));   // -1 (absente) → depuis la première
  return sections.slice(from).filter((s) => !FORME.test(norm(s.name)))
    .map((s) => (s.text ? `## ${s.name}\n\n${s.text}` : `## ${s.name}`)).join('\n\n');
}

// Les éléments d'une liste, leurs lignes de suite jointes ; le texte avant la première puce est ignoré.
function items(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split('\n')) {
    if (BULLET.test(line)) out.push(line.replace(BULLET, ''));
    else if (line.trim() && out.length) out[out.length - 1] += ` ${line.trim()}`;
  }
  return out.map(oneLine);
}

// La marque d'une ligne : le premier mot connu après sa dernière flèche (« → variant suffit, structure »
// → variant), sinon dans un préfixe entre crochets ou parenthèses (« [structure] … », « (review, sans test) … »).
function markOf(text: string): MustNotMark {
  const arrow = Math.max(text.lastIndexOf('→'), text.lastIndexOf('->'));
  const where = arrow >= 0 ? text.slice(arrow) : /^[[(]([^\])]*)[\])]/.exec(text)?.[1] ?? '';
  return (/\b(invariant|variant|review|structure)/i.exec(where)?.[1].toLowerCase() as MustNotMark) ?? null;
}

// Un chemin : un `/` ou une extension, pas un gabarit (<chemin>).
const isPath = (t: string) => /\w/.test(t) && !/[<>]/.test(t) && (t.includes('/') || /\.\w+$/.test(t));
// Une ligne qui commence par un chemin (puce et accents graves ôtés), suivi d'un blanc ou de la fin : chemin, blanc, reste.
const LINE = /^\s*(?:[-*+]\s+)?`?([^\s`]*[\w/])`?(?=\s|$)(\s*)(.*)$/;
// Le chemin suivant d'une entrée : « + », une espace, son chemin.
const NEXT = /^\+ `?([^\s`]*[\w/])`?(?=\s|$)(\s*)(.*)$/;
// Un titre de module : son premier mot, ponctuation finale ôtée ; le reste du titre ouvre le contrat.
const HEADING = /^`?([^\s`]*[\w/])`?[,;:]?(\s*)(.*)$/;

// Une ligne d'entrée : ses chemins (« a.ts + b.ts », une espace de chaque côté du +), le blanc qui les suit, le reste.
function entry(line: string): { paths: string[]; ws: string; rest: string } | null {
  const m = LINE.exec(line);
  if (!m || !isPath(m[1])) return null;
  const paths = [m[1]];
  let [ws, rest] = [m[2], m[3]];
  for (let n; ws === ' ' && (n = NEXT.exec(rest)) && isPath(n[1]); [ws, rest] = [n[2], n[3]]) paths.push(n[1]);
  return { paths, ws, rest };
}

type Mod = { paths: string[]; parts: string[]; sep: string; col: number };

// Les modules de la Forme, sous deux formes :
//  - `### chemin` puis ses lignes (Expose, Ne connaît pas, Utilisé par), jointes par « · » ; un `###`
//    qui finit par `/` est un dossier, dont les `####` (un nom suffit) sont les modules ;
//  - des lignes (bloc de code, liste, texte) qui commencent par un chemin : le reste de la ligne et ses
//    lignes de suite, plus indentées, forment le contrat ; sous un chemin qui finit par `/`, une ligne
//    moins indentée que son contrat, « fichier␣␣contrat » ou « fichier » seul, est un module de ce dossier ;
//    hors bloc de code, la suite d'un paragraphe (sans ligne vide entre) n'en est pas un, même si elle
//    commence par un chemin.
// Un dossier qui a des modules n'en est plus un lui-même.
// Une Forme sans titre ### dont un bloc de code ouvre un module : seules les lignes de ses blocs sont
// lues (« `journey.ts` porte 7 et 10 » avant le bloc n'est pas un module) ; toute autre Forme, comme avant.
function modulesOf(forme: string): NoteFacts['modules'] {
  const lines = forme.split('\n');
  if (!lines.some((l) => /^#{3,4}\s/.test(l))) {
    let fenced = false;
    const blocks = lines.filter((l) => {
      const fence = /^\s*(```|~~~)/.test(l);
      if (fence) fenced = !fenced;
      return fence || fenced;
    });
    const mods = readModules(blocks);
    if (mods.length) return mods;
  }
  return readModules(lines);
}

function readModules(lines: string[]): NoteFacts['modules'] {
  const mods: Mod[] = [];
  let cur: Mod | null = null;
  let group: Mod | null = null;      // le dossier dont les lignes suivantes peuvent être des modules
  let heading = false;               // cur vient d'un titre : toutes les lignes jusqu'au suivant sont son contrat
  let prose = false;                 // hors bloc de code, la ligne d'avant, non indentée, est du texte : la suivante, non indentée, le continue
  let fenced = false;                // dans un bloc de code (```) : chaque ligne non indentée peut ouvrir un module
  // Un module (dans `dir`, qui cesse alors d'en être un) ; son contrat commence par `first`, à la colonne `col`.
  const add = (dir: Mod | null, paths: string[], first: string, sep: string, col = Infinity): Mod => {
    if (dir && mods.includes(dir)) mods.splice(mods.indexOf(dir), 1);
    const mod = { paths: paths.map((p) => (dir?.paths[0] ?? '') + p), parts: [first.replace(/^[:—–-]\s*/, '')].filter(Boolean), sep, col };
    mods.push(mod);
    return mod;
  };
  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    if (!line.trim() || /^\s*(```|~~~)/.test(line)) { prose = false; continue; }
    const h = /^(#{3,4})\s+(.*)$/.exec(line);
    if (h) {
      const top = h[1] === '###';
      const m = HEADING.exec(h[2].trim());
      // Sous un dossier, un #### nomme un module même sans `/` ni extension (save-glb).
      const path: string | null = m && (isPath(m[1]) || (!top && group)) ? m[1] : null;
      cur = path ? add(top ? null : group, [path], m![3], ' · ') : null;
      if (top) group = path?.endsWith('/') ? cur : null;
      heading = !!cur;
      prose = false;
      continue;
    }
    const text = fenced ? line.trim() : line.trim().replace(/^[-*+]\s+/, '');   // dans un bloc, « - un cas » garde sa puce
    const e = entry(line);
    const indent = line.length - line.trimStart().length;
    if (indent) prose = false;
    if (heading) cur?.parts.push(text);
    else if (!indent) {
      // Un chemin en tête de la suite d'un paragraphe (texte replié) n'ouvre pas de module.
      // Dans un bloc de code, les lignes de suite restent des lignes (une Forme aérée, lue ligne à ligne par le panneau).
      cur = e && !prose ? add(null, e.paths, e.rest, fenced ? '\n' : ' ', e.rest ? line.length - e.rest.length : Infinity) : null;
      group = cur?.paths.length === 1 && cur.paths[0].endsWith('/') ? cur : null;
      prose = !cur && !fenced;
    } else if (group && e && indent < group.col && (e.ws.length >= 2 || !e.rest)) cur = add(group, e.paths, e.rest, fenced ? '\n' : ' ');
    else cur?.parts.push(text);
  }
  return mods.map((m) => ({ path: m.paths.join(' + '), paths: m.paths, contract: m.parts.join(m.sep) }));
}

// La clé de la note d'après la branche : un ticket (G2-6675, WT-14), sinon une
// version qu'elle porte (0.8.0), sinon `version` ; null sans rien de tout ça.
export function noteKey(branch: string, version: string | null): string | null {
  return /(?<![A-Za-z0-9])[A-Z][A-Z0-9]+-\d+(?![A-Za-z0-9])/.exec(branch)?.[0]
    ?? /(?<![\d.])\d+\.\d+\.\d+(?![\d])/.exec(branch)?.[0]
    ?? (version || null);
}

// La clé de la note d'une branche pour le relevé : noteKey (le ticket, sinon la version), sinon le nom de la branche
// sans son type (`feat/teams-admins` → `teams-admins`) : une branche sans ticket ni version (vu sur Gear Authenticator)
// trouve sa note nommée exactement comme elle (findNote : jamais une note qui contient seulement ce mot).
export const branchNoteKey = (branch: string): string => noteKey(branch, null) ?? branch.slice(branch.lastIndexOf('/') + 1);

// Le fichier est nommé comme la branche (`<type>/<nom>` → `<nom>.md`), casse ignorée.
const named = (p: string, branch?: string) =>
  !!branch && `/${p}`.toLowerCase().endsWith(`/${branch.slice(branch.lastIndexOf('/') + 1)}.md`.toLowerCase());

// Le .md sous docs/tickets/ nommé comme la branche (`<type>/<nom>` → `<nom>.md`),
// sinon le premier (dans l'ordre des chemins) dont le nom contient `key` en mot
// entier, sans tenir compte de la casse ; null si aucun. Une branche sans ticket ni
// version : seulement le fichier nommé comme elle. `paths` : les fichiers
// que la branche change (la note du ticket en est, parfois avec la note d'un
// autre ticket de la même version).
export function findNote(paths: string[], key: string, branch?: string): string | null {
  const word = new RegExp(`(?<![A-Za-z0-9])${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9])`, 'i');
  const exact = !!branch && !noteKey(branch, null);
  const notes = [...paths].sort().filter((p) => /(^|\/)docs\/tickets\/.*\.md$/i.test(p) && word.test(p.slice(p.lastIndexOf('/') + 1))
    && (!exact || named(p, branch)));
  return notes.find((p) => named(p, branch)) ?? notes[0] ?? null;
}

// La note de la branche (findNote) parmi les fichiers que la branche change et, de ceux
// de docs/tickets/ que git ignore (sur le disque, jamais commités ; git ne les retire pas
// au changement de branche, les notes des branches passées y restent), le seul nommé comme
// la branche ; ignored : elle est de ces derniers (une note hors du projet) ; null si aucune.
export function locateNote(changed: string[], ignored: string[], key: string, branch?: string): { path: string; ignored: boolean } | null {
  const own = ignored.filter((p) => named(p, branch));
  const path = findNote([...changed, ...own], key, branch);
  return path ? { path, ignored: own.includes(path) } : null;
}
