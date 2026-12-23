// Invariant des messages envoyés pendant qu'un agent travaille. Protégé : si
// un test échoue, corriger le code.
//   I-64 : un tel message n'est jamais perdu sans le dire : Claude Code dit
//          l'avoir lu, ou il reste affiché, à reprendre.
import { describe, expect, it, vi } from 'vitest';
import { createAgentRuntime, type AgentConfig } from 'core/agents';
import { withQueued } from 'core/conversation';

const agent: AgentConfig = { id: 'a1', name: 'alpha', dir: '/tmp/projet', mode: 'default', model: '', effort: '', sessionId: null };
const hooks = { command: '', instructions: '', onChange: () => {}, onSession: () => {}, onPermission: () => {} };

// Un processus dont le tour dure jusqu'à `end` : il en sort par une erreur, meurt, ou finit sans rien dire du message.
async function working(how: 'interrompu' | 'mort' | 'fini') {
  let end = () => {};
  const ended = new Promise<void>((go) => { end = go; });
  const query = ({ prompt }: { prompt: AsyncIterable<unknown> }) => Object.assign((async function* proc() {
    const input = prompt[Symbol.asyncIterator]();
    await input.next();
    await ended;
    if (how === 'mort') throw new Error('tué');
    yield how === 'fini' ? { type: 'result', subtype: 'success', is_error: false, result: 'fini' } : { type: 'result', subtype: 'error_during_execution', is_error: true };
    await new Promise(() => {});
  }()), {
    setPermissionMode: async () => {}, setModel: async () => {}, interrupt: async () => { end(); },
    cancelAsyncMessage: async () => false,   // Claude Code l'a déjà pris
  });
  const rt = createAgentRuntime({ loadSdk: async () => ({ query }) as never, launcher: () => ({ executable: 'claude' }), journal: () => {} });
  const turn = rt.send(agent, { text: 'vas-y' }, hooks);
  await vi.waitFor(() => expect(rt.state('a1').status).toBe('working'));
  expect(rt.add('a1', { text: 'à lire' })).toBe(true);
  // Ce que l'utilisateur voit au bas du fil.
  const shown = () => withQueued([], rt.queued('a1')).map((e) => [e.text, 'waiting' in e ? e.waiting : undefined]);
  return { rt, turn, shown, end };
}

describe('un message envoyé pendant le tour n’est jamais perdu sans le dire (I-64)', () => {
  it('tour interrompu, ou fini sans l’avoir lu : il reste affiché, en attente', async () => {
    for (const how of ['interrompu', 'fini'] as const) {
      const { rt, turn, shown, end } = await working(how);
      if (how === 'interrompu') rt.interrupt('a1'); else end();
      await turn;
      expect(shown()).toEqual([['à lire', 'next']]);
    }
  });

  it('Claude Code meurt avant de le lire : il reste affiché, dit jamais lu, et se reprend', async () => {
    const { rt, turn, shown, end } = await working('mort');
    end();
    await turn;
    expect(shown()).toEqual([['à lire', 'lost']]);
    expect(await rt.withdraw('a1', rt.queued('a1')[0].uuid)).toBe(true);
    expect(shown()).toEqual([]);
  });

  it('la conversation change avant qu’il soit lu (autre session reprise, nouvelle session) : il reste affiché, dit jamais lu', async () => {
    for (const change of ['forgetReply', 'forget'] as const) {
      const { rt, turn, shown, end } = await working('mort');
      rt[change]('a1');
      expect(shown()).toEqual([['à lire', 'lost']]);
      end();
      await turn;
      expect(shown()).toEqual([['à lire', 'lost']]);
    }
  });

  it('retiré trop tard (Claude Code l’a pris) : il ne disparaît pas', async () => {
    const { rt, shown } = await working('fini');
    expect(await rt.withdraw('a1', rt.queued('a1')[0].uuid)).toBe(false);
    expect(shown()).toEqual([['à lire', 'next']]);
  });
});
