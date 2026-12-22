/** Une courte transcription écrite à la main : où va chaque dollar, comment se nomment les actions, ce qui n'est pas gardé. */
import { describe, expect, it } from 'vitest';
import { costOf, metricsReader, projectOf, shellName } from 'core/metrics';

const at = (s: number) => new Date(Date.UTC(2026, 11, 22, 12, 0, s)).toISOString();
const base = { cwd: '/home/x/dev/app-worktrees/feat/login', gitBranch: 'feat/login', sessionId: 's' };
const user = (s: number, content: unknown, more = {}) => ({ ...base, type: 'user', timestamp: at(s), message: { role: 'user', content }, ...more });
const call = (s: number, id: string, usage: object, content: object[] = [], model = 'claude-opus-5-6') => ({
  ...base, type: 'assistant', timestamp: at(s), requestId: `r${id}`, message: { id, model, usage, content } });
const tool = (id: string, name: string, input = {}) => ({ type: 'tool_use', id, name, input });
const result = (id: string) => [{ type: 'tool_result', tool_use_id: id, content: 'ok' }];
const read = (lines: object[], agent: string | null = null) => {
  const r = metricsReader(agent);
  for (const l of lines) r.line(JSON.stringify(l));
  return r.done();
};

describe('metricsReader', () => {
  it('range chaque coût là où il naît, un appel compté une fois', () => {
    const { project, title, rows } = read([
      { type: 'ai-title', aiTitle: 'Connexion' },
      user(0, 'fais la page de connexion'),
      call(5, 'a', { output_tokens: 1 }, [tool('t1', 'Bash', { command: 'cd /x && npm run build' })]),
      call(6, 'a', { cache_creation_input_tokens: 1e6, output_tokens: 1e6 }, [tool('t2', 'Read')]),
      user(16, result('t1')), user(17, result('t2')),
      call(20, 'b', { cache_read_input_tokens: 1e6, cache_creation_input_tokens: 2e5, output_tokens: 0 }),
      user(30, 'encore'),
      call(35, 'c', { cache_creation: { ephemeral_1h_input_tokens: 1e6 }, cache_creation_input_tokens: 1e6 }),
    ]);
    expect([project, title, rows.length]).toEqual(['app', 'Connexion', 1]);
    const [r] = rows;
    expect(r).toMatchObject({ branch: 'feat/login', work: 'conversation', calls: 3, start: 5, reread: 0.2, lost: 8, peak: 1.2e6 });
    expect(r.actions['$ npm run build']).toEqual({ n: 1, fresh: 0.5, out: 10, secs: 11 });
    expect(r.actions.Read).toEqual({ n: 1, fresh: 0.5, out: 10, secs: 11 });
    expect(r.models.opus).toBeCloseTo(5 + 20 + 0.2 + 1 + 8);
  });

  it('le travail : le skill du message, jusqu\'au message suivant ; un avis de fin n\'en ouvre pas un autre', () => {
    const one = { cache_read_input_tokens: 10 };
    const { rows } = read([
      user(0, '<command-name>/vibecoder:note</command-name>'), call(1, 'a', one),
      user(2, 'fini', { origin: { kind: 'task-notification' } }), call(3, 'b', one),
      user(4, 'merci'), call(5, 'c', one, [tool('t', 'Skill', { skill: 'vibecoder:revue' })]), user(6, result('t')), call(7, 'd', one),
    ]);
    expect(rows.map((r) => [r.work, r.calls])).toEqual([['/vibecoder:note', 2], ['conversation', 1], ['/vibecoder:revue', 1]]);
    expect(read([user(0, 'x'), call(1, 'a', one)], 'testeur').rows[0].work).toBe('⤷ testeur');
  });

  it('aucun texte de message dans le relevé', () => {
    const all = JSON.stringify(read([user(0, 'mon secret'), call(1, 'a', { output_tokens: 5 }, [{ type: 'text', text: 'ta réponse' } as object, tool('t', 'Bash', { command: 'curl -H "Bearer jeton" x' })])]));
    expect(all).not.toMatch(/secret|réponse|jeton/);
  });
});

it('shellName, projectOf, costOf', () => {
  expect(['cd /x && git -C /y status -s', 'FOO=1 timeout 60 npx vitest run a', '# lire\ncat a | head', '"/usr/bin/node" x.js', ''].map(shellName))
    .toEqual(['$ git status', '$ npx vitest', '$ cat', '$ node', '$ ?']);
  expect(['/h/dev/app', '/h/dev/app-worktrees/feat/x', '/h/app/.claude/worktrees/y', ''].map(projectOf)).toEqual(['app', 'app', 'app', '?']);
  const u = { input: 0, output: 1e6, read: 0, write5m: 0, write1h: 0 };
  expect([costOf('claude-haiku-5-5', u)?.out, costOf('claude-haiku-5-5', { ...u, read: 2e5 })?.out, costOf('<synthetic>', u)]).toEqual([0.5, 2.5, null]);
});
