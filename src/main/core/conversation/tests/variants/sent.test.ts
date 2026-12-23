import { describe, expect, it } from 'vitest';
import type { Thread } from 'core/agents';
import { withFailure, withQueued, withSent } from 'core/conversation';

const since = Date.parse('2026-10-09T10:00:00Z');
const thread = (...entries: Thread): Thread => Object.assign(entries, { contextTokens: 42 });
const before = { role: 'user' as const, text: 'avant', images: [], time: since - 60000 };
const reply = { role: 'assistant' as const, text: 'réponse', tools: [], time: since - 30000 };
const sent = { text: 'bonjour', images: [{ mediaType: 'image/png', data: 'AA' }] };

describe('le message envoyé s\'affiche aussitôt', () => {
  it('pas encore dans la transcription : ajouté tel qu\'envoyé, à l\'heure de l\'envoi', () => {
    const out = withSent(thread(before, reply), sent, since);
    expect(out.map((e) => e.text)).toEqual(['avant', 'réponse', 'bonjour']);
    expect(out[2]).toEqual({ role: 'user', text: 'bonjour', images: [{ type: 'base64', media_type: 'image/png', data: 'AA' }], time: since });
    expect(out.contextTokens).toBe(42);
  });

  it('déjà dans la transcription : jamais deux fois', () => {
    const written = { role: 'user' as const, text: 'bonjour', images: [], time: since + 1500 };
    expect(withSent(thread(before, reply, written), sent, since).map((e) => e.text)).toEqual(['avant', 'réponse', 'bonjour']);
    const noTime = { role: 'user' as const, text: 'bonjour', images: [], time: null }; // heure absente : reconnu à son texte
    expect(withSent(thread(before, noTime), sent, since)).toHaveLength(2);
  });

  it('hors tour : le fil tel quel', () => {
    const t = thread(before, reply);
    expect(withSent(t, null, null)).toBe(t);
  });
});

describe('un message envoyé pendant le tour', () => {
  const q = { uuid: 'u1', message: { text: 'et les tests' }, at: since, state: 'waiting' as const };
  it('au bas, avec ce qui lui arrive ; dans la transcription, plus deux fois', () => {
    expect(withQueued(thread(before), [q]).at(-1)).toEqual({ role: 'user', text: 'et les tests', images: [], time: since, uuid: 'u1', waiting: 'next' });
    expect(withQueued(thread(before), [{ ...q, state: 'lost' }]).at(-1)).toMatchObject({ waiting: 'lost' });
    expect(withQueued(thread(before), [{ ...q, state: 'read' }]).at(-1)).not.toHaveProperty('waiting');
    const written = thread(before, { role: 'user', text: 'et les tests', images: [], time: since, uuid: 'u1' });
    expect(withQueued(written, [q])).toBe(written);
  });

  it('une commande, écrite sous un autre identifiant : reconnue à son texte une fois lue', () => {
    const compact = { ...q, message: { text: '/compact' } };
    const written = thread(before, { role: 'user', text: '/compact', images: [], time: since + 5000 });
    expect(withQueued(written, [{ ...compact, state: 'read' }])).toBe(written);
    const merged = thread(before, { role: 'user', text: 'et les tests\net la doc', images: [], time: since + 5000, uuid: 'u2' });
    expect(withQueued(merged, [{ ...q, state: 'read' }, { ...q, uuid: 'u2', message: { text: 'et la doc' }, state: 'read' }])).toBe(merged);
    expect(withQueued(written, [compact])).toHaveLength(3);   // la même commande d'avant n'est pas celle qui attend
  });
});

describe('un tour en échec se lit dans le fil', () => {
  const failed = { text: 'Limite d\'usage atteinte.', audio: '', asked: 'bonjour', error: true };

  it('la raison à la suite, et le message envoyé s\'il n\'a pas été écrit', () => {
    const out = withFailure(thread(before, reply), failed);
    expect(out.map((e) => [e.role, e.text])).toEqual([
      ['user', 'avant'], ['assistant', 'réponse'], ['user', 'bonjour'], ['system', 'Limite d\'usage atteinte.'],
    ]);
    expect(out.at(-1)).toMatchObject({ kind: 'error' });
    expect(out.contextTokens).toBe(42);
  });

  it('le message déjà écrit : la raison seule ; un tour réussi : le fil tel quel', () => {
    expect(withFailure(thread(before, reply), { ...failed, asked: 'avant' })).toHaveLength(3);
    const during = { role: 'user' as const, text: 'et les tests', images: [], time: since, queued: true };
    expect(withFailure(thread(before, during), { ...failed, asked: 'avant' })).toHaveLength(3);   // un message lu pendant le tour n'est pas le sien
    const t = thread(before, reply);
    expect(withFailure(t, { ...failed, error: false })).toBe(t);
    expect(withFailure(t, null)).toBe(t);
  });
});
