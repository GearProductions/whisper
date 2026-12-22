// Une grosse conversation refroidie : plus d'une heure de silence, au moins 100 000 jetons, l'agent au repos.
import { expect, it } from 'vitest';
import { coldFor } from 'core/conversation';
import type { Thread } from 'technicals/bridge';

const HOUR = 3_600_000;
const now = 10 * HOUR;
const thread = (over: object = {}) => ({
  live: true, status: 'idle', context: { used: 200_000, max: 1_000_000 },
  messages: [{ time: now - 9 * HOUR }, { time: now - 3 * HOUR }, { time: null }], ...over,
}) as unknown as Thread;

it('dit depuis quand elle dort', () => { expect(coldFor(thread(), now)).toBe(3 * HOUR); });
it.each([
  ['encore chaude', { messages: [{ time: now - HOUR / 2 }] }],
  ['petite', { context: { used: 99_999, max: 1_000_000 } }],
  ['taille inconnue', { context: undefined }],
  ['l\'agent travaille', { status: 'working' }],
  ['une ancienne conversation relue', { live: false }],
  ['vide', { messages: [] }],
])('%s : rien', (_, over) => { expect(coldFor(thread(over), now)).toBeNull(); });
