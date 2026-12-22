// Le faux du SDK de Claude Code : chaque message reçu ouvre un tour, relevé, qui dure jusqu'à interrupt() ou end()
// (ou, avec { finish: true }, finit aussitôt sur un succès sans rien écrire).
// Ne connaît pas : le principal, ce que vérifient les tests.
// Utilisé par : le barrel (harness).
import { current } from './profile';

// Un tour reçu : son message (text), s'il est fini, les options du processus qui l'a reçu et end(ok, errors), qui le finit
// (succès, ou échec et ce qu'en dit Claude Code) quand il dure.
export type Turn = { text: string; done: boolean; options: Record<string, unknown>; end: (ok: boolean, errors?: string[]) => void };
export type ClaudeFake = {
  module: Record<string, unknown>;
  turns: Turn[];
};

export function fakeClaude({ finish = false }: { finish?: boolean } = {}): ClaudeFake {
  const turns: Turn[] = [];
  const module = {
    launcher: () => ({ executable: 'claude' }),
    loadSdk: async () => ({
      getSessionInfo: async () => null,
      getSessionMessages: async () => [],
      query: ({ prompt, options }: { prompt: AsyncIterable<{ message: { content: unknown } }>; options: Record<string, unknown> }) => {
        let stop = () => {};
        return Object.assign((async function* run() {
          for await (const m of prompt) {
            const text = String(m.message.content);
            const turn: Turn = { text, done: false, options, end: () => {} };
            turns.push(turn);
            let said: string[] = [];
            const ok = finish || await new Promise<boolean>((done) => {
              turn.end = (won, errors = []) => { said = errors; done(won); };
              stop = () => done(false);
            });
            turn.done = true;
            yield ok
              ? { type: 'result', subtype: 'success', is_error: false, result: 'ok' }
              : { type: 'result', subtype: 'error_during_execution', is_error: true, errors: said };
          }
        }()), {
          setPermissionMode: async () => {}, setModel: async () => {},
          interrupt: async () => { stop(); },
        });
      },
    }),
  };
  current.resets.push(() => { turns.length = 0; });
  return { module, turns };
}
