/** passage — retrouver dans la note un passage cité mot pour mot : la ligne de son
 *  bloc (passageLine), et ce qu'une question de l'agent en cite entre guillemets
 *  (quotedIn). La note se compare aplatie (flat), comme le principal la vérifie. Un
 *  passage à cheval sur plusieurs blocs : celui où il commence ; coupé par « … » :
 *  son plus long morceau.
 *  Pur. Ne connaît pas : le DOM. Utilisé par : app/panel (note-view, questions-card). */
import { flat } from 'shared/guide';
import { blockQuotes } from './markdown';

const SHORT = 10;   // en dessous, un mot cité (« save ») désignerait n'importe quoi
const QUOTED = /«\s*([^»]+?)\s*»|“([^”]+)”|"([^"\n]+)"/g;

// La ligne (depuis 0) du bloc ou de l'élément de liste qui contient le passage ; null : il n'y est pas, ou plus.
export function passageLine(md: string, quote: string): number | null {
  const lines = md.split(/\r?\n/).map(flat);
  const longest = quote.split(/…|\.\.\./).sort((a, b) => b.length - a.length)[0];
  for (const said of [quote, longest].map(flat)) {
    const at = said ? lineOf(lines, said) : -1;
    if (at >= 0) return blockQuotes(md).filter((q) => q.line <= at).pop()?.line ?? null;
  }
  return null;
}

// La ligne qu'il est tout entier (un titre), sinon celle où il commence.
function lineOf(lines: string[], said: string): number {
  const whole = lines.indexOf(said);
  if (whole >= 0 || said.length < SHORT) return whole;
  const from = lines.filter(Boolean).join(' ').indexOf(said);
  if (from < 0) return -1;
  let end = -1;
  return lines.findIndex((l) => l && (end += l.length + 1) >= from);
}

// Le premier passage de la note qu'une question cite ; null : elle n'en cite pas.
export const quotedIn = (md: string, question: string): string | null => [...question.matchAll(QUOTED)].map((m) => m[1] ?? m[2] ?? m[3])
  .find((said) => passageLine(md, said) !== null) ?? null;
