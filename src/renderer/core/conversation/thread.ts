/** thread — une conversation : agent occupé, intitulé, jauge du contexte,
 *  descente du fil, messages inchangés d'un envoi à l'autre.
 *  Ne connaît pas : le DOM, le pont. Utilisé par : app/panel. */
import type { AgentStatus, ContextUse, Message, Thread } from 'technicals/bridge';

export const isBusy = (status: AgentStatus) => status === 'working' || status === 'asking';

export const titleOf = (d: Pick<Thread, 'title' | 'live'>, t: { thread: { fresh: string; untitled: string } }) => d.title || (d.live ? t.thread.fresh : t.thread.untitled);

// La jauge de l'en-tête : la part de la fenêtre de contexte occupée (orange à
// 80 %, rouge à 90 % : l'agent compactera bientôt de lui-même).
export function gauge(c: ContextUse | undefined) {
  const known = !!c && Number.isFinite(c.used) && !!c.max;
  const pct = known ? Math.min(100, Math.round((c!.used! / c!.max) * 100)) : 0;
  return {
    pct,
    level: !known ? 'unknown' : pct >= 90 ? 'high' : pct >= 80 ? 'warn' : 'ok',
  };
}

// Descendre le fil après ce rendu. 'open' : autre conversation, demande qui vient d'arriver (des questions se
// lisent depuis leur début). 'stay' : qui est en bas y reste, demande comprise (un message arrivé au-dessus d'elle
// la pousserait hors de l'écran). null : la lecture d'un message plus ancien n'est pas arrachée.
export function followsEnd(before: Thread | null, next: Thread, atEnd: boolean): 'open' | 'stay' | null {
  if (!before || next.key !== before.key || (next.permission && next.permission.key !== before.permission?.key)) return 'open';
  return atEnd ? 'stay' : null;
}

// Le fil revient en entier à chaque pas de l'agent, en objets neufs : un message resté le même reprend son
// objet d'avant, et la page ne redessine que ce qui a changé.
export function keepMessages(before: Message[], next: Message[]): Message[] {
  return next.map((m, i) => (before[i] && same(before[i], m) ? before[i] : m));
}
const same = (a: Message, b: Message) => a.text === b.text && JSON.stringify(a) === JSON.stringify(b);
