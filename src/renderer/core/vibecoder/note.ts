/** note — ce que la vue de la note calcule : les lignes que l'agent a ajoutées
 *  ou changées (changedLines), celles qu'il a retirées et leur place, avant le
 *  bloc ou l'élément de liste qui les suit (removedGroups, placeRemoved) ; la
 *  marque de chaque ligne de « Ce que ça ne doit pas faire » (noteMarks) ; les
 *  rubriques `##` repliables (noteSections) : celles de l'utilisateur ouvertes
 *  au départ, les autres seulement si elles portent une ligne signalée ; un
 *  extrait d'une ligne (excerpt).
 *  Ne connaît pas : le DOM, React, l'état replié (la vue le tient).
 *  Utilisé par : app/panel/vibecoder (note-view). */
import { plain } from 'helpers';
import type { DiffLine } from './diff';
import { parseMarkdown, type Block } from './markdown';

// Les lignes du texte actuel (depuis 0) ajoutées ou changées dans le diff ; une ligne vide ne compte pas.
export function changedLines(diff: DiffLine[]): Set<number> {
  const out = new Set<number>();
  let n = 0;
  for (const l of diff) {
    if (l.kind === 'removed') continue;
    if (l.kind === 'added' && l.text.trim()) out.add(n);
    n++;
  }
  return out;
}

// Des lignes retirées d'un même endroit : leur texte, et la ligne du texte actuel (depuis 0) qui les suit
// (le nombre de lignes du texte actuel : à la fin).
export type Removed = { at: number; lines: string[] };

// Les suites de lignes retirées du diff, dans l'ordre ; une suite de lignes vides seules ne compte pas.
export function removedGroups(diff: DiffLine[]): Removed[] {
  const out: Removed[] = [];
  let n = 0;
  for (const l of diff) {
    if (l.kind !== 'removed') { n++; continue; }
    const last = out[out.length - 1];
    if (last?.at === n) last.lines.push(l.text);
    else out.push({ at: n, lines: [l.text] });
  }
  return out.filter((g) => g.lines.some((t) => t.trim()));
}

// Où rendre les retirées : before, par la ligne (depuis 0) du bloc de premier niveau ou de l'élément de liste
// (à toute profondeur) devant lequel elles vont, leur Markdown (les groupes du même endroit à la suite,
// désindentés de leur retrait commun) ; end : après le dernier bloc (null : rien).
export type RemovedPlaces = { before: Map<number, string>; end: string | null };

// La ligne du plus profond élément de liste qui commence à `line` ou la contient (à travers les citations),
// null : aucun.
function itemAt(blocks: Block[], line: number): number | null {
  const b = blocks.filter((x) => x.line <= line).pop();
  if (b?.kind === 'quote') return itemAt(b.blocks, line);
  if (b?.kind !== 'list') return null;
  const item = b.items.filter((x) => x.line <= line).pop()!;
  return itemAt(item.children, line) ?? item.line;
}

// Un groupe va devant le bloc ou l'élément qui commence à la première ligne non vide à partir de sa ligne,
// ou qui la contient (au milieu d'un paragraphe, d'un tableau, d'un code, d'un élément : devant lui entier ;
// l'élément le plus profond) ; une ligne vide entre deux blocs : le suivant ; plus de ligne non vide : end.
// `text` est le texte que `blocks` a lu. Les groupes d'une même place : un seul Markdown, dans l'ordre
// (une ligne vide entre deux groupes si la note en a une entre leurs places), sans lignes vides au bord,
// désindenté de leur retrait commun (une puce imbriquée reste une puce) ; retirés du milieu d'un bloc de
// code : leur texte tel quel, entre des clôtures ```.
export function placeRemoved(removed: Removed[], blocks: Block[], text: string): RemovedPlaces {
  const lines = text.split(/\r?\n/);
  const at = new Map<number | 'end', { code: boolean; lines: string[]; last: number }>();
  for (const g of removed) {
    let k = g.at;
    while (k < lines.length && !lines[k].trim()) k++;
    const first = blocks.filter((b) => b.line <= k).pop();
    const key = k >= lines.length || !first ? 'end' : itemAt(blocks, k) ?? first.line;
    const place = at.get(key) ?? { code: false, lines: [], last: g.at };
    if (place.lines.length && lines.slice(place.last, g.at).some((l) => !l.trim())) place.lines.push('');
    place.lines.push(...g.lines);
    place.last = g.at;
    place.code ||= key !== 'end' && first?.kind === 'code' && k > first.line;
    at.set(key, place);
  }
  const markdown = ({ code, lines: all }: { code: boolean; lines: string[] }) => {
    const kept = all.join('\n').replace(/^(?:[ \t]*\n)+|(?:\n[ \t]*)+$/g, '');
    if (code) return `\`\`\`\n${kept}\n\`\`\``;
    const rows = kept.split('\n');
    const indent = Math.min(...rows.filter((l) => l.trim()).map((l) => l.length - l.trimStart().length));
    return rows.map((l) => l.slice(indent)).join('\n');
  };
  const before = new Map<number, string>();
  for (const [key, place] of at) if (key !== 'end') before.set(key, markdown(place));
  return { before, end: at.has('end') ? markdown(at.get('end')!) : null };
}

// « Ce que ça ne doit pas faire » : un titre ##, casse, accents et apostrophes ignorés.
const MUST_NOT = /^(ce que ca ne doit|what it (must|should)(n't| not| never))/;
const BULLET = /^\s*(?:[-*+]|\d+[.)])\s+/;   // une ligne de liste
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();

export const MARKS = ['invariant', 'variant', 'review', 'structure'] as const;
export type Mark = (typeof MARKS)[number];

// La marque écrite d'une puce : après sa dernière flèche, sinon entre crochets ou parenthèses à son début.
function markOf(text: string): Mark | null {
  const arrow = Math.max(text.lastIndexOf('→'), text.lastIndexOf('->'));
  const where = arrow >= 0 ? text.slice(arrow) : /^[[(]([^\])]*)[\])]/.exec(text)?.[1] ?? '';
  return (/\b(invariant|variant|review|structure)/i.exec(where)?.[1].toLowerCase() as Mark) ?? null;
}

// La marque de chaque puce de la rubrique qui en porte une, par la ligne (depuis 0) de la puce ; ses lignes de suite
// comptent (la marque y est souvent), pas les blocs de code.
export function noteMarks(md: string): Map<number, Mark> {
  const bullets: { line: number; text: string }[] = [];
  let inside = false, fence = false, cur: (typeof bullets)[number] | null = null;
  md.split(/\r?\n/).forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) { fence = !fence; return; }
    if (fence) return;
    const h = /^##\s+(.*?)\s*$/.exec(line);
    if (h) { inside = MUST_NOT.test(plain(h[1])); cur = null; return; }
    if (!inside) return;
    if (BULLET.test(line)) bullets.push(cur = { line: i, text: line.replace(BULLET, '') });
    else if (cur && line.trim()) cur.text += ` ${line.trim()}`;
  });
  return new Map(bullets.flatMap(({ line, text }) => { const m = markOf(text.trim()); return m ? [[line, m] as const] : []; }));
}

// Le texte affiché : une marque seule au bout de sa puce (« → invariant ») se lit déjà dans la pastille ; un point
// la remplace quand une phrase la suit, les deux étant jointes à l'écran. Mêmes lignes.
export function withoutMarks(md: string, marks: Map<number, Mark>): string {
  let inside = false;
  return md.split('\n').map((line, i, all) => {
    inside = marks.has(i) || (inside && !!line.trim() && !BULLET.test(line));
    if (!inside) return line;
    const text = line.replace(/\s*(?:→|->)\s*(?:invariant|variant(?: suffit)?|review|structure)\s*\.?\s*$/i, '');
    return text !== line && /[^\s.:;!?]$/.test(text) && /^\s*\p{Lu}/u.test(all[i + 1] ?? '') ? `${text}.` : text;
  }).join('\n');
}

// Un texte sur une ligne, coupé à `max` caractères (« … » compris).
export function excerpt(text: string, max: number): string {
  const line = oneLine(text);
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

// Une rubrique `##` de la note, repliable dans la note rendue.
// title : son titre tel quel (la clé de son état replié et de sa coche) ; line : la ligne du titre, end : celle du
// `##` suivant (ou le nombre de lignes) ; summary : la phrase qu'elle montre fermée ; open : son
// état au départ.
export type NoteSection = { title: string; line: number; end: number; summary: string; open: boolean };

// Les trois rubriques de l'utilisateur, titrées ainsi quelle que soit la langue (le skill note).
export const USER_SECTIONS = ['Ce que ça fait', 'Ce que ça ne doit pas faire', 'Où ça casse'] as const;
export const SUMMARY_MAX = 140;

// Les rubriques `##` de la note, dans l'ordre ; marked : les lignes que l'écran signale (changées, retirées), qui
// ouvrent la rubrique qui les contient.
export function noteSections(md: string, marked: Iterable<number>): NoteSection[] {
  const lines = md.split(/\r?\n/);
  // Les titres que le rendu verra : les blocs `##` de parseMarkdown, comme markdown-view les retrouve par leur ligne.
  const heads = parseMarkdown(md).flatMap((b) => (b.kind === 'heading' && b.level === 2 ? [{ title: b.inline.map((x) => x.text).join(''), line: b.line }] : []));
  const users = USER_SECTIONS.map(plain);
  const known = heads.some((h) => users.includes(plain(h.title)));
  const hit = new Set(marked);
  return heads.map(({ title, line }, k) => {
    const end = heads[k + 1]?.line ?? lines.length;
    const open = !known || users.includes(plain(title)) || [...hit].some((n) => n >= line && n < end);
    return { title, line, end, summary: summary(lines.slice(line + 1, end)), open };
  });
}

// La première phrase du premier bloc sous un titre (sans sa puce), coupée à SUMMARY_MAX ; '' si rien.
function summary(body: string[]): string {
  let start = 0;
  for (; start < body.length; start++) {
    const l = body[start];
    const fence = /^\s*(```+|~~~+)/.exec(l);
    if (fence) {   // un bloc de code : tout, jusqu'à sa clôture (ou la fin)
      const close = body.findIndex((x, k) => k > start && x.trim().startsWith(fence[1]));
      start = close < 0 ? body.length : close;
    } else if (l.trim() && !/^\s*#/.test(l)) break;
  }
  if (start >= body.length) return '';
  let end = start;
  while (end < body.length && body[end].trim()) end++;
  const text = oneLine(body.slice(start, end).join(' ').replace(BULLET, ''));
  return excerpt(/^.*?[.!?…](?=\s|$)/.exec(text)?.[0] ?? text, SUMMARY_MAX);
}
