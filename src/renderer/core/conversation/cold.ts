/** cold — une grosse conversation refroidie : après une heure sans échange, le
 *  cache de Claude a expiré ; la reprendre recharge tout son contexte au prix
 *  fort. coldFor : depuis quand, null sinon.
 *  Ne connaît pas : le DOM, le pont. Pur. Utilisé par : app/panel (banners). */
import type { Thread } from 'technicals/bridge';
import { isBusy } from './thread';

const CACHE_MS = 60 * 60 * 1000;
const BIG_TOKENS = 100_000;

export function coldFor(t: Pick<Thread, 'live' | 'status' | 'context' | 'messages'>, now: number): number | null {
  if (!t.live || isBusy(t.status) || (t.context?.used ?? 0) < BIG_TOKENS) return null;
  const last = [...t.messages].reverse().find((m) => m.time)?.time;
  return last && now - last > CACHE_MS ? now - last : null;
}
