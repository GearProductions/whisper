/** questions — le formulaire d'une question de l'agent : ce qui est choisi
 *  (libellés, texte libre), et les réponses à renvoyer (answersOf). Un libellé
 *  part tel que l'agent l'a écrit ; sa marque « recommandé » n'est ôtée qu'à
 *  l'écran (optionLabel).
 *  Ne connaît pas : le DOM, le pont. Utilisé par : app/panel/components
 *  (questions-card). */
import type { Answers, Question } from 'technicals/bridge';

export type Pick = { labels: string[]; free: string };
export type Picks = Record<string, Pick>;   // par texte de question
export const NO_PICK: Pick = { labels: [], free: '' };
export const FREE_MAX = 4000;

export const pickOf = (picks: Picks, q: Question): Pick => (Object.hasOwn(picks, q.question) ? picks[q.question] : NO_PICK);

// Un clic sur une réponse : elle seule (la sienne la retire) ; plusieurs permises : ajoutée ou retirée, dans l'ordre proposé.
// Une seule réponse possible : le texte libre s'efface devant elle.
export function toggle(q: Question, p: Pick, label: string): Pick {
  const on = p.labels.includes(label);
  if (!q.multiSelect) return { labels: on ? [] : [label], free: on ? p.free : '' };
  const labels = on ? p.labels.filter((l) => l !== label) : q.options.map((o) => o.label).filter((l) => l === label || p.labels.includes(l));
  return { ...p, labels };
}

// Écrire une réponse libre : elle remplace le choix quand une seule réponse est possible.
export const write = (q: Question, p: Pick, free: string): Pick => ({ labels: q.multiSelect || !free.trim() ? p.labels : [], free: free.slice(0, FREE_MAX) });

// La réponse d'une question, '' sans rien.
export const answerOf = (p: Pick): string => [...p.labels, p.free.trim()].filter(Boolean).join(', ');

// Les réponses de toutes les questions ; null tant qu'une n'en a pas.
export function answersOf(questions: Question[], picks: Picks): Answers | null {
  const said = questions.map((q) => [q.question, answerOf(pickOf(picks, q))] as const);
  return said.every(([, a]) => a) ? Object.fromEntries(said) : null;
}

// Le libellé à l'écran : sans sa marque finale « (recommandé…) », dite à part.
export function optionLabel(label: string): { text: string; recommended: boolean } {
  const m = /^(.*\S)\s*\((?:recommandé|recommended)[^)]*\)\s*$/i.exec(label);
  return m ? { text: m[1], recommended: true } : { text: label, recommended: false };
}
