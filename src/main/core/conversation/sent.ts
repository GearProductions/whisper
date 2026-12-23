/** sent — le message que vous venez d'envoyer, montré dans le fil tant que la
 *  transcription de Claude Code ne le contient pas (elle ne l'écrit qu'une fois
 *  Claude Code lancé) ; ensuite, la transcription fait foi. Un tour en échec
 *  (withFailure) : pourquoi, à la suite, et votre message s'il n'y est pas. Un
 *  message envoyé pendant le tour (withQueued) : au bas, avec ce qui lui arrive.
 *  Ne connaît pas : le SDK, Electron. Pur. Utilisé par : app/controllers/conversation. */
import type { OutgoingMessage, Queued, Reply, Thread } from 'core/agents';

const imagesOf = (m: OutgoingMessage) => (m.images || []).map((i) => ({ type: 'base64', media_type: i.mediaType, data: i.data }));

// `since` : début du tour. Déjà écrit : un message « user » depuis, ou, sans
// heure dans la transcription, le même texte.
export function withSent(thread: Thread, sent: OutgoingMessage | null, since: number | null): Thread {
  if (!sent || !since) return thread;
  const text = sent.text || '';
  if (thread.some((e) => e.role === 'user' && (e.time === null ? e.text === text : e.time >= since))) return thread;
  return Object.assign([...thread, { role: 'user' as const, text, images: imagesOf(sent), time: since }], { contextTokens: thread.contextTokens });
}

// `reply` : la dernière réponse de l'agent, en échec ou non.
export function withFailure(thread: Thread, reply: Reply | null): Thread {
  if (!reply?.error) return thread;
  // Le message du tour : le dernier, hors ceux envoyés pendant ce tour.
  const asked = reply.asked.trim();
  const known = !asked || thread.findLast((e) => e.role === 'user' && (!e.queued || e.text.trim() === asked))?.text.trim() === asked;
  return Object.assign([
    ...thread, ...(known ? [] : [{ role: 'user' as const, text: reply.asked, images: [], time: null }]),
    { role: 'system' as const, kind: 'error' as const, text: reply.text, time: null },
  ], { contextTokens: thread.contextTokens });
}

// Écrit dans la transcription dès qu'il est lu, sous son identifiant ; une commande, ou plusieurs messages lus d'un
// coup et écrits en un seul, sous un autre : reconnus au texte.
export function withQueued(thread: Thread, queued: Queued[]): Thread {
  const left = queued.filter((q) => !thread.some((e) => e.role === 'user'
    && (e.uuid === q.uuid || (q.state === 'read' && !!q.message.text && e.text.includes(q.message.text) && (e.time ?? 0) >= q.at))));
  if (!left.length) return thread;
  return Object.assign([...thread, ...left.map((q) => ({
    role: 'user' as const, text: q.message.text || '', images: imagesOf(q.message), time: q.at, uuid: q.uuid,
    ...(q.state === 'read' ? {} : { waiting: q.state === 'lost' ? 'lost' as const : 'next' as const }),
  }))], { contextTokens: thread.contextTokens });
}
