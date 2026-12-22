/** thread — une conversation : agent occupé, intitulé, jauge du contexte,
 *  descente du fil, messages inchangés d'un envoi à l'autre.
 *  Ne connaît pas : le DOM, le pont. Utilisé par : app/panel. */
import { kTokens } from 'helpers';
import type { AgentStatus, ContextUse, Message, Thread } from 'technicals/bridge';

export const isBusy = (status: AgentStatus) => status === 'working' || status === 'asking';

export const titleOf = (t: Pick<Thread, 'title' | 'live'>) => t.title || (t.live ? 'Nouvelle conversation' : 'Conversation sans titre');

// La jauge de l'en-tête : la part de la fenêtre de contexte occupée (orange à
// 80 %, rouge à 90 % : l'agent compactera bientôt de lui-même).
export function gauge(c: ContextUse | undefined) {
  const known = !!c && Number.isFinite(c.used) && !!c.max;
  const pct = known ? Math.min(100, Math.round((c!.used! / c!.max) * 100)) : 0;
  return {
    pct,
    level: !known ? 'unknown' : pct >= 90 ? 'high' : pct >= 80 ? 'warn' : 'ok',
    label: known ? `Contexte ${pct} %` : 'Contexte',
    title: known ? `Contexte utilisé : ${kTokens(c!.used!)} sur ${kTokens(c!.max)} jetons — cliquer pour le détail`
      : 'Contexte : cliquer pour le mesurer',
  };
}

// Descendre le fil après ce rendu : autre conversation, demande qui vient d'arriver. Sinon, qui est en
// bas y reste, sans arracher la lecture d'un message plus ancien ni d'une demande affichée.
export function followsEnd(before: Thread | null, next: Thread, atEnd: boolean) {
  if (!before || next.key !== before.key || (next.permission && next.permission.key !== before.permission?.key)) return true;
  return atEnd && !next.permission;
}

// Le fil revient en entier à chaque pas de l'agent, en objets neufs : un message resté le même reprend son
// objet d'avant, et la page ne redessine que ce qui a changé.
export function keepMessages(before: Message[], next: Message[]): Message[] {
  return next.map((m, i) => (before[i] && same(before[i], m) ? before[i] : m));
}
const same = (a: Message, b: Message) => a.text === b.text && JSON.stringify(a) === JSON.stringify(b);
