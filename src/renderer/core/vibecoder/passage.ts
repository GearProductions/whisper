/** passage — retrouver dans la note un passage cité mot pour mot : la ligne de son
 *  bloc (passageLine), et ce qu'une question de l'agent en cite entre guillemets
 *  (quotedIn). La note se compare aplatie (flat), comme le principal la vérifie. Un
 *  passage écrit plusieurs fois : le titre, sinon la ligne qu'il est tout entier,
 *  sinon le premier ; à cheval sur plusieurs blocs : celui où il commence ; coupé
 *  par « … » : son plus long morceau.
 *  Pur. Ne connaît pas : le DOM. Utilisé par : app/panel (note-view, questions-card). */
import { flat } from 'shared/guide';
import { blockQuotes } from './markdown';

const SHORT = 10;   // en dessous, un mot, une étiquette (« save »), un bout de phrase : pas un passage

const isHeading = (line: string) => /^\s{0,3}#+\s/.test(line);
const linesOf = (md: string) => md.split(/\r?\n/).map((raw) => ({ heading: isHeading(raw), text: flat(raw) }));
type Line = ReturnType<typeof linesOf>[number];

function lineOf(lines: Line[], said: string): number {
  const heading = lines.findIndex((l) => l.heading && l.text === said);
  const whole = heading >= 0 ? heading : lines.findIndex((l) => l.text === said);
  if (whole >= 0) return whole;
  const from = lines.map((l) => l.text).filter(Boolean).join(' ').indexOf(said);
  if (from < 0) return -1;
  let end = -1;
  return lines.findIndex((l) => l.text && (end += l.text.length + 1) >= from);
}

// La ligne (depuis 0) du bloc ou de l'élément de liste qui contient le passage ; null : il n'y est pas, ou plus.
export function passageLine(md: string, quote: string): number | null {
  const lines = linesOf(md);
  const longest = flat(quote.split(/…|\.\.\./).sort((a, b) => b.length - a.length)[0]);
  for (const said of [flat(quote), longest.length < SHORT ? '' : longest]) {
    const at = said ? lineOf(lines, said) : -1;
    if (at >= 0) return blockQuotes(md).filter((q) => q.line <= at).pop()?.line ?? null;
  }
  return null;
}

// Ce qu'un texte met entre guillemets, dans l'ordre ; des « » dans des « » : la citation entière, puis celles du dedans.
function quotes(text: string): string[] {
  const out = [...text.matchAll(/“([^”]+)”|"([^"\n]+)"/g)].map((m) => ({ at: m.index, said: m[1] ?? m[2] }));
  const open: number[] = [];
  for (const m of text.matchAll(/[«»]/g)) {
    if (m[0] === '«') open.push(m.index);
    else if (open.length) { const at = open.pop()!; out.push({ at, said: text.slice(at + 1, m.index).trim() }); }
  }
  return out.sort((a, b) => a.at - b.at).map((q) => q.said);
}

// Le premier passage de la note qu'une question cite (un titre, s'il n'y a que lui) ; null : elle n'en cite pas.
export function quotedIn(md: string, question: string): string | null {
  const lines = linesOf(md);
  const found = quotes(question).filter((said) => {
    const text = flat(said);
    return !!text && lines.some((l) => l.text === text) || (text.length >= SHORT && text.includes(' ') && passageLine(md, said) !== null);
  });
  return found.find((said) => !lines.some((l) => l.heading && l.text === flat(said))) ?? found[0] ?? null;
}
