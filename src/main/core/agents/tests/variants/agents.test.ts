import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAgentRuntime, createSessions, parseThread, queryOptions, sentences, sessionDirs, splitReply, type AgentConfig } from 'core/agents';

const agent: AgentConfig = { id: 'a1', name: 'alpha', dir: '/home/u/p', mode: 'default', model: '', effort: '', sessionId: null };

describe('réponse', () => {
  it('texte sans le bloc, résumé audio', () => {
    expect(splitReply('Fait.\n```js\nx\n```\n<audio>C\'est **fait**.</audio>')).toEqual({ text: 'Fait.\n```js\nx\n```', audio: 'C\'est fait.' });
    expect(splitReply('Sans bloc, avec [un lien](https://x) et `code`.')).toEqual({ text: 'Sans bloc, avec [un lien](https://x) et `code`.', audio: 'Sans bloc, avec un lien et code.' });
    expect(splitReply('<audio>Seulement l\'audio.</audio>')).toEqual({ text: 'Seulement l\'audio.', audio: 'Seulement l\'audio.' });
  });

  it('les phrases du résumé, une à une', () => {
    expect(sentences('C\'est fait. La 0.17.0 est là ! On teste ?')).toEqual(['C\'est fait.', 'La 0.17.0 est là !', 'On teste ?']);
    expect(sentences('')).toEqual([]);
  });
});

describe('transcription relue', () => {
  const t = '2026-09-30T09:30:00Z';
  const user = (content: unknown, extra = {}) => ({ type: 'user', timestamp: t, message: { content }, ...extra });
  const asst = (content: unknown[], usage?: Record<string, number>) => ({ type: 'assistant', timestamp: t, message: { content, usage } });
  it('un message écrit par Claude Code lui-même : la ligne d\'une reprise n\'est pas montrée, une erreur l\'est ; aucun ne remet le contexte à zéro', () => {
    const own = (text: string) => ({ type: 'assistant', message: { model: '<synthetic>', content: [{ type: 'text', text }], usage: { input_tokens: 0, output_tokens: 0 } } });
    const thread = parseThread([
      { type: 'assistant', message: { model: 'claude-opus-5-6', content: [{ type: 'text', text: 'Fait.' }], usage: { input_tokens: 900, output_tokens: 100 } } },
      { type: 'user', message: { role: 'user', content: 'Encore' } },
      own('No response requested.'), own('API Error: 529 Overloaded'),
    ]);
    expect(thread.map((e) => e.text)).toEqual(['Fait.', 'Encore', 'API Error: 529 Overloaded']);
    expect(thread.contextTokens).toBe(1000);
  });

  it('commandes, sorties, compaction, tours regroupés, contexte', () => {
    const thread = parseThread([
      user('<command-name>/compact</command-name><command-args>court</command-args>'),
      user('<local-command-stdout>sortie</local-command-stdout>'),
      user('Résumé…', { isCompactSummary: true, isMeta: true }),
      user('consigne interne', { isMeta: true }),
      user([{ type: 'text', text: 'bonjour' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AA' } }]),
      asst([{ type: 'text', text: 'Je lis.' }, { type: 'tool_use', name: 'Read', input: { file_path: '/a' } }]),
      user([{ type: 'tool_result', content: 'x' }], { parent_tool_use_id: 'tu1' }),
      asst([{ type: 'text', text: 'Voilà <audio>Voilà.</audio>' }], { input_tokens: 10, cache_read_input_tokens: 5, output_tokens: 2 }),
    ]);
    expect(thread.map((e) => e.role + ('kind' in e ? `:${e.kind}` : ''))).toEqual(['user', 'system:output', 'system:compact', 'user', 'assistant']);
    expect(thread[0].text).toBe('/compact court');
    expect(thread[3]).toMatchObject({ text: 'bonjour', images: [{ media_type: 'image/png' }] });
    expect(thread[4]).toMatchObject({ text: 'Je lis.\n\nVoilà', audio: 'Voilà.', tools: [{ tool: 'Read', input: { file_path: '/a' } }] });
    expect(thread.contextTokens).toBe(17);
  });
  it('un message envoyé pendant le tour garde son identifiant, une notification n’est pas un message ; un tour arrêté se dit', () => {
    const thread = parseThread([
      user('et les tests', { uuid: 'u1', isQueuedCommand: true }),
      user('<task-notification>fini</task-notification>', { isQueuedCommand: true, origin: { kind: 'task-notification' } }),
      user([{ type: 'text', text: '[Request interrupted by user for tool use]' }]),
    ]);
    expect(thread.map((e) => [e.role, 'uuid' in e ? e.uuid : null, 'kind' in e ? e.kind : null])).toEqual([['user', 'u1', null], ['system', null, 'stopped']]);
  });
});

describe('sessions d’un dossier', () => {
  it('les deux écritures du même dossier', () => {
    expect(sessionDirs('/home/u/p', () => '/var/home/u/p')).toEqual(['/home/u/p', '/var/home/u/p']);
    expect(sessionDirs('/srv/p', () => { throw new Error('disparu'); })).toEqual(['/srv/p']);
  });
  it('fusionnées, sans doublon, de la plus récente à la plus ancienne', async () => {
    const listSessions = vi.fn(async ({ dir }: { dir: string }) => (dir === '/home/u/p'
      ? [{ sessionId: 's1', summary: ' Une ', lastModified: 1 }]
      : [{ sessionId: 's1', summary: 'Une', lastModified: 1 }, { sessionId: 's2', summary: 'Deux', lastModified: 2 }]));
    const s = createSessions({ loadSdk: async () => ({ query: () => { throw new Error(); }, listSessions }) as never, realpath: (p) => p });
    expect(await s.sessions(agent)).toEqual([{ sessionId: 's2', title: 'Deux', lastModified: 2 }, { sessionId: 's1', title: 'Une', lastModified: 1 }]);
    expect(listSessions).toHaveBeenCalledWith({ dir: '/var/home/u/p', includeWorktrees: false, limit: 200 });
  });
});

describe('tours', () => {
  // Un SDK factice dont chaque query() joue un processus : `script` pour chaque
  // message lu dans son entrée. `log` : les messages reçus et les réglages
  // changés, dans l'ordre ; `queries` : les options de chaque processus.
  function runtime(script: (o: Record<string, never>) => AsyncGenerator<Record<string, unknown>>) {
    const log: string[] = [];
    const queries: Record<string, unknown>[] = [];
    const q = {
      setPermissionMode: vi.fn(async (m: string) => { log.push(`mode:${m}`); }),
      setModel: vi.fn(async (m?: string) => { log.push(`model:${m}`); }),
      applyFlagSettings: vi.fn(async () => {}),
      interrupt: vi.fn(async () => {}),
      supportedCommands: vi.fn(async () => [{ name: 'compact' }]),
      getContextUsage: vi.fn(async () => ({ maxTokens: 200000, totalTokens: 1234 })),
    };
    const sdk = {
      query: ({ prompt, options }: { prompt: AsyncIterable<{ message: { content: string } }>; options: Record<string, never> }) => {
        queries.push(options);
        return Object.assign((async function* proc() {
          for await (const m of prompt) { log.push(m.message.content); yield* script(options); }
        }()), q);
      },
    };
    const journal = vi.fn();
    const rt = createAgentRuntime({ loadSdk: async () => sdk as never, launcher: (c) => (c === 'absent' ? null : { executable: 'claude' }), journal });
    const hooks = { onChange: vi.fn(), onSession: vi.fn(), onPermission: vi.fn() };
    return { rt, hooks, q, log, queries, journal };
  }
  const ok = { type: 'result', subtype: 'success', is_error: false, result: 'ok' };

  it('session retenue, réponse lue, non lue jusqu’à markRead', async () => {
    const { rt, hooks } = runtime(async function* t() {
      yield { type: 'system', subtype: 'init', session_id: 's9' };
      yield { type: 'result', subtype: 'success', is_error: false, result: 'Ok <audio>Ok.</audio>', modelUsage: { m: { contextWindow: 200000 } } };
    });
    await rt.send(agent, { text: 'salut' }, hooks);
    expect(hooks.onSession).toHaveBeenCalledWith('s9');
    expect(rt.lastReply('a1')).toEqual({ text: 'Ok', audio: 'Ok.', asked: 'salut' });
    expect(rt.state('a1')).toMatchObject({ status: 'idle', unread: true, contextWindow: 200000 });
    rt.markRead('a1');
    expect(rt.state('a1').unread).toBe(false);
  });

  it('le message du tour en cours est retenu, jusqu’à la fin du tour', async () => {
    const seen: unknown[] = [];
    let { rt, hooks } = runtime(async function* t() {
      seen.push(rt.sent('a1'));
      yield { type: 'result', subtype: 'success', is_error: false, result: 'Ok' };
    });
    expect(rt.sent('a1')).toBeNull();
    await rt.send(agent, { text: 'salut' }, hooks);
    expect(seen).toEqual([{ text: 'salut' }]);
    expect(rt.sent('a1')).toBeNull();
    ({ rt, hooks } = runtime(async function* t() { yield { type: 'result', subtype: 'error_during_execution' }; }));
    await rt.send(agent, { text: 'x' }, hooks);
    expect(rt.sent('a1')).toBeNull();
  });

  it('commande sans réponse écrite : « fait » ; échecs traduits', async () => {
    let { rt, hooks } = runtime(async function* t() { yield { type: 'result', subtype: 'success', is_error: false, result: '' }; });
    await rt.send(agent, { text: '/compact garder les tests' }, hooks);
    expect(rt.lastReply('a1')!.text).toBe('/compact : fait.');
    ({ rt, hooks } = runtime(async function* t() { yield { type: 'result', subtype: 'error_max_turns' }; }));
    await rt.send(agent, { text: 'x' }, hooks);
    expect(rt.lastReply('a1')).toMatchObject({ text: 'L\'agent s\'est arrêté : trop d\'étapes.', error: true });
    expect(rt.state('a1').status).toBe('error');
  });

  it('occupé ou Claude introuvable : refusé', async () => {
    const { rt, hooks } = runtime(async function* t() { await new Promise(() => {}); yield {}; });
    void rt.send(agent, { text: 'x' }, hooks);
    await vi.waitFor(() => expect(rt.state('a1').status).toBe('working'));
    await expect(rt.send(agent, { text: 'y' }, hooks)).rejects.toThrow('busy');
    await expect(rt.send({ ...agent, id: 'a2' }, { text: 'y' }, { ...hooks, command: 'absent' })).rejects.toThrow('notInstalled');
  });

  it('un message pendant le tour : lu à la prochaine étape, ou en tour suivant ; retiré tant qu’il n’est pas lu', async () => {
    const pushed: Record<string, unknown>[] = [];
    const gates: (() => void)[] = [];
    const gate = () => new Promise<void>((go) => { gates.push(go); });
    const cancelAsyncMessage = vi.fn(async () => true);
    const rt = createAgentRuntime({
      loadSdk: async () => ({
        query: ({ prompt }: { prompt: AsyncIterable<Record<string, unknown>> }) => Object.assign((async function* proc() {
          const input = prompt[Symbol.asyncIterator]();
          await input.next();
          await gate();
          const a = (await input.next()).value!;
          pushed.push(a);
          yield { type: 'command_lifecycle', command_uuid: a.uuid, state: 'started' };
          await gate();
          yield { type: 'result', subtype: 'success', is_error: false, result: 'premier' };
          const b = (await input.next()).value!;
          yield { type: 'command_lifecycle', command_uuid: b.uuid, state: 'started' };
          await gate();
          yield { type: 'result', subtype: 'success', is_error: false, result: 'second' };
          await gate();
        }()), { setPermissionMode: async () => {}, setModel: async () => {}, interrupt: async () => {}, cancelAsyncMessage }),
      }) as never,
      launcher: () => ({ executable: 'claude' }), journal: () => {},
    });
    const hooks = { onChange: vi.fn(), onSession: vi.fn(), onPermission: vi.fn() };
    const states = () => rt.queued('a1').map((q) => [q.message.text, q.state]);
    const open = async () => { await vi.waitFor(() => expect(gates).toHaveLength(1)); gates.pop()!(); };
    expect(rt.add('a1', { text: 'au repos' })).toBe(false);
    const turn = rt.send(agent, { text: 'vas-y' }, hooks);
    await vi.waitFor(() => expect(rt.state('a1').status).toBe('working'));
    expect([rt.add('a1', { text: 'un' }), rt.add('a1', { text: 'deux' }), rt.add('a1', { text: 'trois' })]).toEqual([true, true, true]);
    expect(await rt.withdraw('a1', rt.queued('a1')[2].uuid)).toBe(true);
    expect(cancelAsyncMessage).toHaveBeenCalledTimes(1);
    expect(states()).toEqual([['un', 'waiting'], ['deux', 'waiting']]);
    await open();
    await vi.waitFor(() => expect(states()).toEqual([['un', 'read'], ['deux', 'waiting']]));
    expect(pushed[0]).toMatchObject({ priority: 'next', message: { content: 'un' } });
    expect(await rt.withdraw('a1', rt.queued('a1')[0].uuid)).toBe(false);   // déjà lu
    await open();
    await turn;
    // le tour fini, le suivant s'ouvre sur le message qui attendait
    await vi.waitFor(() => expect([rt.state('a1').status, states()]).toEqual(['working', [['deux', 'read']]]));
    expect(rt.lastReply('a1')).toMatchObject({ text: 'premier', asked: 'vas-y' });
    await open();
    await vi.waitFor(() => expect(rt.lastReply('a1')).toMatchObject({ text: 'second', asked: 'deux' }));
    expect(states()).toEqual([]);
  });

  it('une demande d’une tâche de fond, hors tour : un message ne la refuse pas, elle attend toujours', async () => {
    let background = () => {};
    const later = new Promise<void>((go) => { background = go; });
    let answered: Record<string, unknown> | null = null;
    const rt = createAgentRuntime({
      loadSdk: async () => ({
        query: ({ prompt, options }: { prompt: AsyncIterable<Record<string, unknown>>; options: { canUseTool: (t: string, i: unknown, c: unknown) => Promise<Record<string, unknown>> } }) => Object.assign((async function* proc() {
          const input = prompt[Symbol.asyncIterator]();
          await input.next();
          yield ok;
          await later;
          void options.canUseTool('Bash', { command: 'ls' }, {}).then((r) => { answered = r; });
          const m = (await input.next()).value!;
          yield { type: 'command_lifecycle', command_uuid: m.uuid, state: 'started' };
          yield { type: 'result', subtype: 'success', is_error: false, result: 'réponse au message' };
          await new Promise(() => {});
        }()), { setPermissionMode: async () => {}, setModel: async () => {}, interrupt: async () => {} }),
      }) as never,
      launcher: () => ({ executable: 'claude' }), journal: () => {},
    });
    const hooks = { onChange: vi.fn(), onSession: vi.fn(), onPermission: vi.fn() };
    await rt.send(agent, { text: 'lance un sous-agent' }, hooks);
    background();
    await vi.waitFor(() => expect(rt.state('a1')).toMatchObject({ status: 'asking', since: null }));
    await new Promise((go) => { setTimeout(go, 5); });   // la demande est d'avant le tour du message
    expect(rt.add('a1', { text: 'et les tests' })).toBe(true);
    await vi.waitFor(() => expect(rt.lastReply('a1')).toMatchObject({ text: 'réponse au message', asked: 'et les tests' }));
    expect([rt.state('a1').status, rt.pendingPermission('a1')?.tool, answered]).toEqual(['asking', 'Bash', null]);
    rt.answer('a1', 'allow');
    await vi.waitFor(() => expect(answered).toMatchObject({ behavior: 'allow' }));
  });

  it('une question à part : pendant le tour ou au repos, sans bloc audio, sans ouvrir de tour', async () => {
    const { rt, hooks, q, queries } = runtime(async function* t() { yield ok; });
    const askSideQuestion = vi.fn(async () => ({ response: 'Au test. <audio>Au test.</audio>' }));
    Object.assign(q, { askSideQuestion });
    expect(await rt.aside(agent, 'où en es-tu ?', hooks)).toBe('Au test.');
    expect([rt.state('a1').status, rt.lastReply('a1'), queries.length]).toEqual(['idle', null, 1]);
    await rt.send(agent, { text: 'x' }, hooks);   // le même processus sert au message suivant
    askSideQuestion.mockResolvedValueOnce(null as never);
    expect([await rt.aside(agent, 'et là ?', hooks), queries.length]).toEqual([null, 1]);
  });

  it('la raison d’une demande suit la demande et va au journal', async () => {
    const { rt, hooks, journal } = runtime(async function* t(o: Record<string, never>) {
      const can = o.canUseTool as unknown as (t: string, i: unknown, c: unknown) => Promise<unknown>;
      await can('Bash', { command: 'gh pr merge 1' }, { decisionReason: 'cela ne se défait pas' });
      yield { type: 'result', subtype: 'success', is_error: false, result: 'ok' };
    });
    const turn = rt.send(agent, { text: 'x' }, hooks);
    await vi.waitFor(() => expect(rt.pendingPermission('a1')).toMatchObject({ reason: 'cela ne se défait pas' }));
    expect(journal.mock.calls.find((c) => c[1] === 'autorisation demandée')?.[2]).toContain('cela ne se défait pas');
    rt.answer('a1', 'deny');
    await turn;
  });

  it('une raison qui ne dit rien (« This command requires approval ») n’est pas montrée', async () => {
    const { rt, hooks } = runtime(async function* t(o: Record<string, never>) {
      const can = o.canUseTool as unknown as (t: string, i: unknown, c: unknown) => Promise<unknown>;
      await can('Bash', { command: 'npm test' }, { decisionReason: 'This command requires approval' });
      yield { type: 'result', subtype: 'success', is_error: false, result: 'ok' };
    });
    const turn = rt.send(agent, { text: 'x' }, hooks);
    await vi.waitFor(() => expect(rt.pendingPermission('a1')).toMatchObject({ tool: 'Bash', reason: undefined }));
    rt.answer('a1', 'deny');
    await turn;
  });

  it('passer en « Accepter les modifications » accorde les modifications en attente, pas le reste', async () => {
    const answers: Record<string, unknown>[] = [];
    const { rt, hooks, q } = runtime(async function* t(o: Record<string, never>) {
      const can = o.canUseTool as unknown as (t: string, i: unknown) => Promise<Record<string, unknown>>;
      answers.push(...await Promise.all([can('Edit', { file_path: '/a' }), can('Bash', { command: 'ls' })]));
      yield { type: 'result', subtype: 'success', is_error: false, result: 'ok' };
    });
    const turn = rt.send(agent, { text: 'x' }, hooks);
    await vi.waitFor(() => expect(rt.pendingPermission('a1')).toMatchObject({ waiting: 1 }));
    rt.setMode('a1', 'acceptEdits');
    expect(q.setPermissionMode).toHaveBeenCalledWith('acceptEdits');
    expect(rt.pendingPermission('a1')).toMatchObject({ tool: 'Bash', waiting: 0 });
    rt.answer('a1', 'deny');
    await turn;
    expect(answers.map((a) => a.behavior)).toEqual(['allow', 'deny']);
  });

  it('échec d’autorisation : compté seulement sur un tool_result en erreur qui commence par la phrase', async () => {
    const phrase = 'Tool permission request failed: AbortError: Stream closed';
    const result = (content: unknown, is_error?: boolean) => ({ type: 'user', message: { content: [{ type: 'tool_result', content, ...(is_error === undefined ? {} : { is_error }) }] } });
    const { rt, hooks } = runtime(async function* t() {
      yield result(phrase, true); // vrai échec, en texte
      yield result([{ type: 'text', text: phrase }], true); // vrai échec, en blocs text
      yield result(phrase); // phrase lue sans is_error
      yield result(phrase, false);
      yield result(`échec de grep : ${phrase}`, true); // citée plus loin dans une sortie en erreur
      yield ok;
    });
    await rt.send(agent, { text: 'x' }, hooks);
    expect(rt.lastReply('a1')!.text).toContain('2 demande(s) d\'autorisation');
  });

  it('tour commencé par l’agent lui-même : réponse non lue, sans message envoyé', async () => {
    let notify = () => {};
    const notified = new Promise<void>((go) => { notify = go; });
    const { rt, hooks } = runtime(async function* t() {
      yield ok;
      await notified;
      yield { type: 'assistant', message: { content: [] } }; // notification d'une tâche de fond
      yield { type: 'result', subtype: 'success', is_error: false, result: 'Tâche finie <audio>Finie.</audio>' };
    });
    await rt.send(agent, { text: 'surveille' }, hooks);
    rt.markRead('a1');
    notify();
    await vi.waitFor(() => expect(rt.lastReply('a1')).toMatchObject({ text: 'Tâche finie', audio: 'Finie.', asked: '' }));
    expect(rt.state('a1')).toMatchObject({ status: 'idle', unread: true });
  });

  it('un sous-agent en fond qui travaille après la fin du tour : l’agent principal reste au repos, joignable', async () => {
    let more = () => {};
    const working = new Promise<void>((go) => { more = go; });
    let streamed = () => {};
    const done = new Promise<void>((go) => { streamed = go; });
    const { rt, hooks } = runtime(async function* t() {
      yield ok;   // l'agent principal a lancé son sous-agent et fini son tour
      await working;
      // les messages du sous-agent, que le flux transmet avec leur parent
      yield { type: 'assistant', parent_tool_use_id: 'tu-agent', message: { content: [{ type: 'text', text: 'je lis les fichiers' }] } };
      yield { type: 'user', parent_tool_use_id: 'tu-agent', message: { content: [{ type: 'tool_result', content: 'ok' }] } };
      streamed();
    });
    await rt.send(agent, { text: 'lance un sous-agent' }, hooks);
    more();
    await done;
    await vi.waitFor(() => expect(rt.state('a1').status).toBe('idle'));
    expect(rt.state('a1').status).toBe('idle');
  });

  it('tâches de fond suivies d’après le flux : en cours, puis finies', async () => {
    let notify = () => {};
    const notified = new Promise<void>((go) => { notify = go; });
    const { rt, hooks } = runtime(async function* t() {
      yield { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'tu1', name: 'Bash', input: { command: 'gh run watch', description: 'Attend la CI', run_in_background: true } }] } };
      yield { type: 'system', subtype: 'task_started', task_id: 't1', tool_use_id: 'tu1', description: 'gh run watch', task_type: 'local_bash' };
      yield ok;
      await notified;
      yield { type: 'system', subtype: 'task_notification', task_id: 't1', status: 'completed', output_file: '/tmp/t1.output', summary: 'fini' };
    });
    await rt.send(agent, { text: 'surveille' }, hooks);
    expect(rt.state('a1').tasks).toBe(1);
    expect(rt.tasks('a1').tasks[0].description).toBe('Attend la CI');
    hooks.onChange.mockClear();
    notify();
    await vi.waitFor(() => expect(rt.state('a1').tasks).toBe(0));
    expect(hooks.onChange).toHaveBeenCalled();
  });

  it('processus mort entre deux tours : ses tâches de fond avec lui', async () => {
    let die = () => {};
    const died = new Promise<void>((go) => { die = go; });
    const { rt, hooks } = runtime(async function* t() {
      yield { type: 'system', subtype: 'task_started', task_id: 't1', description: 'gh run watch', task_type: 'local_bash' };
      yield ok;
      await died;
      throw new Error('mort');
    });
    await rt.send(agent, { text: 'surveille' }, hooks);
    expect(rt.state('a1').tasks).toBe(1);
    hooks.onChange.mockClear();
    die();
    await vi.waitFor(() => expect(rt.state('a1').tasks).toBe(0));
    expect(hooks.onChange).toHaveBeenCalled();
  });

  it('effort changé entre deux tours : nouveau processus, qui reprend la session', async () => {
    const { rt, hooks, queries } = runtime(async function* t() { yield { type: 'system', subtype: 'init', session_id: 's1' }; yield ok; });
    const a = { ...agent };
    hooks.onSession.mockImplementation((s: string) => { a.sessionId = s; });
    await rt.send(a, { text: 'un' }, hooks);
    await rt.send({ ...a, effort: 'high' }, { text: 'deux' }, hooks);
    expect(queries).toHaveLength(2);
    expect(queries[1]).toMatchObject({ resume: 's1', effort: 'high' });
    expect(rt.active()).toBe(1);
  });

  it('plugin et dossier de sorties donnés à Claude Code ; changés entre deux tours : nouveau processus', async () => {
    const { rt, hooks, queries } = runtime(async function* t() { yield ok; });
    const vibe = { ...hooks, plugins: ['/u/vibecoder/plugin'], dirs: ['/u/vibecoder-out/a1'] };
    await rt.send(agent, { text: 'un' }, vibe);
    expect(queries[0]).toMatchObject({ plugins: [{ type: 'local', path: '/u/vibecoder/plugin' }], additionalDirectories: ['/u/vibecoder-out/a1'] });
    await rt.send(agent, { text: 'deux' }, { ...vibe });
    expect(queries).toHaveLength(1);
    await rt.send(agent, { text: 'trois' }, { ...vibe, plugins: [] }); // plugin disparu : relancé sans
    expect(queries).toHaveLength(2);
    expect(queries[1]).not.toHaveProperty('plugins');
    expect(queries[1]).toMatchObject({ additionalDirectories: ['/u/vibecoder-out/a1'] });
  });

  it('sans plugin ni dossier : les options n’en parlent pas', () => {
    const o = queryOptions(agent, { executable: 'claude' }, '', { plugins: [], dirs: [] });
    expect(o).not.toHaveProperty('plugins');
    expect(o).not.toHaveProperty('additionalDirectories');
    expect(o).not.toHaveProperty('settings');
  });

  it('la langue des réponses : le réglage de Claude Code ; changée entre deux tours : le même processus la prend', async () => {
    const { rt, hooks, queries, q } = runtime(async function* t() { yield ok; });
    await rt.send(agent, { text: 'un' }, { ...hooks, language: 'french' });
    expect(queries[0]).toMatchObject({ settings: { language: 'french' }, settingsDelivery: 'argv' });
    await rt.send(agent, { text: 'deux' }, { ...hooks, language: 'english' });
    expect(queries).toHaveLength(1);
    expect(q.applyFlagSettings).toHaveBeenLastCalledWith({ language: 'english' });
  });

  it('la sonde sans processus (sans droits) : lancée avec le plugin, le dossier de sorties et les réglages de l’utilisateur, du projet et locaux, comme la conversation', async () => {
    const { rt, queries } = runtime(async function* t() { yield ok; });
    await rt.probe(agent, { plugins: ['/u/vibecoder/plugin'], dirs: ['/u/vibecoder-out/a1'] });
    expect(queries[0]).toMatchObject({
      plugins: [{ type: 'local', path: '/u/vibecoder/plugin' }], additionalDirectories: ['/u/vibecoder-out/a1'], settingSources: ['user', 'project', 'local'],
    });
  });

  it('mode et modèle changés entre deux tours : appliqués au processus avant le message', async () => {
    const { rt, hooks, log, queries } = runtime(async function* t() { yield ok; });
    await rt.send(agent, { text: 'un' }, hooks);
    await rt.send({ ...agent, mode: 'acceptEdits', model: 'opus' }, { text: 'deux' }, hooks);
    expect(queries).toHaveLength(1);
    expect(log).toEqual(['un', 'mode:acceptEdits', 'model:opus', 'deux']);
  });

  it('la sonde passe par le processus vivant', async () => {
    const { rt, hooks, q, queries } = runtime(async function* t() { yield ok; });
    await rt.send(agent, { text: 'un' }, hooks);
    expect(await rt.probe(agent)).toMatchObject({ commands: [{ name: 'compact' }] });
    expect(queries).toHaveLength(1);
    expect(q.getContextUsage).toHaveBeenCalled();
    expect(rt.state('a1').contextUsed).toBe(1234);
  });

  describe('le statut suit les messages d’état de Claude Code', () => {
    const state = (s: string) => ({ type: 'system', subtype: 'session_state_changed', state: s });
    const running = state('running');
    const idle = state('idle');
    const assistant = { type: 'assistant', message: { content: [] } };
    // Les messages sont lus dans l'ordre : quand `synced` a été vu, tout ce qui le précède a été traité.
    const synced = { type: 'system', subtype: 'init', session_id: 'sync' };
    const gate = () => { let open = () => {}; const opened = new Promise<void>((go) => { open = go; }); return { open, opened }; };
    const status = (rt: ReturnType<typeof runtime>['rt']) => rt.state('a1').status;
    const sync = (hooks: ReturnType<typeof runtime>['hooks']) => vi.waitFor(() => expect(hooks.onSession).toHaveBeenCalledWith('sync'));

    it('repart seul : running avant le premier assistant, l’agent au travail', async () => {
      const notify = gate();
      const reply = gate();
      const { rt, hooks } = runtime(async function* t() {
        yield running; yield assistant; yield ok; yield idle;
        await notify.opened;
        yield running;                 // la notification d'une tâche de fond, le tour n'a pas encore d'assistant
        await reply.opened;
        yield assistant;
        yield { ...ok, result: 'Tâche finie' };
        yield idle;
      });
      await rt.send(agent, { text: 'surveille' }, hooks);
      await vi.waitFor(() => expect(status(rt)).toBe('idle'));
      rt.markRead('a1');
      notify.open();
      await vi.waitFor(() => expect(status(rt)).toBe('working'));
      reply.open();
      await vi.waitFor(() => expect(rt.lastReply('a1')).toMatchObject({ text: 'Tâche finie', asked: '' }));
      await vi.waitFor(() => expect(status(rt)).toBe('idle'));
      expect(rt.state('a1').unread).toBe(true);
    });

    it('deux tours enchaînés sans idle : au travail entre les deux, réponse du 2ᵉ tour gardée et non lue', async () => {
      const second = gate();
      const { rt, hooks } = runtime(async function* t() {
        yield running; yield assistant; yield ok;   // pas d'idle : Claude Code enchaîne
        await second.opened;
        yield assistant;
        yield { ...ok, result: 'Deux' };
        yield idle; yield synced;
      });
      await rt.send(agent, { text: 'un' }, hooks);
      expect(status(rt)).toBe('working');
      rt.markRead('a1');
      second.open();
      await sync(hooks);
      expect(rt.lastReply('a1')).toMatchObject({ text: 'Deux', asked: '' });
      expect(rt.state('a1')).toMatchObject({ status: 'idle', unread: true });
    });

    it('tour enchaîné sans running après un tour interrompu : au travail', async () => {
      const hold = gate();
      const second = gate();
      const { rt, hooks } = runtime(async function* t() {
        yield running; yield assistant;
        await hold.opened;
        yield { type: 'result', subtype: 'error_during_execution' }; yield idle;
        await second.opened;
        yield assistant;               // aucun running
        yield synced;
      });
      const turn = rt.send(agent, { text: 'un' }, hooks);
      await vi.waitFor(() => expect(status(rt)).toBe('working'));
      rt.interrupt('a1');
      hold.open();
      await turn;
      expect(status(rt)).toBe('idle');
      second.open();
      await sync(hooks);
      expect(status(rt)).toBe('working');
    });

    it('tour enchaîné sans running après une erreur : au travail, puis au repos au result réussi', async () => {
      const second = gate();
      const hold = gate();
      const { rt, hooks } = runtime(async function* t() {
        yield running; yield assistant; yield { type: 'result', subtype: 'error_max_turns' }; yield idle;
        await second.opened;
        yield assistant;
        yield synced;
        await hold.opened;
        yield ok; yield idle;
        yield { ...synced, session_id: 'sync2' };
      });
      await rt.send(agent, { text: 'un' }, hooks);
      expect(status(rt)).toBe('error');
      second.open();
      await sync(hooks);
      expect(status(rt)).toBe('working');
      hold.open();
      await vi.waitFor(() => expect(hooks.onSession).toHaveBeenCalledWith('sync2'));
      expect(status(rt)).toBe('idle');
    });

    it('un idle en retard pendant un tour ouvert par send : reste au travail', async () => {
      const hold = gate();
      let calls = 0;
      const { rt, hooks } = runtime(async function* t() {
        if (++calls === 1) { yield running; yield assistant; yield { type: 'result', subtype: 'error_during_execution' }; return; }
        yield idle; yield synced;      // le idle du 1er tour, arrivé après le send
        await hold.opened;
        yield ok; yield idle;
      });
      await rt.send(agent, { text: 'un' }, hooks);
      const turn = rt.send(agent, { text: 'deux' }, hooks);
      await sync(hooks);
      expect(status(rt)).toBe('working');
      hold.open();
      await turn;
    });

    it('idle après le result : au repos ; un result en erreur puis idle : erreur, que running remplace', async () => {
      const again = gate();
      const { rt, hooks } = runtime(async function* t() {
        yield running; yield assistant; yield { type: 'result', subtype: 'error_max_turns' }; yield idle; yield synced;
        await again.opened;
        yield running; yield { ...synced, session_id: 'sync2' };
      });
      await rt.send(agent, { text: 'x' }, hooks);
      await sync(hooks);
      expect(status(rt)).toBe('error');
      again.open();
      await vi.waitFor(() => expect(hooks.onSession).toHaveBeenCalledWith('sync2'));
      expect(status(rt)).toBe('working');
    });

    it('idle après un result réussi : au repos', async () => {
      const { rt, hooks } = runtime(async function* t() { yield running; yield assistant; yield ok; yield idle; yield synced; });
      await rt.send(agent, { text: 'x' }, hooks);
      await sync(hooks);
      expect(status(rt)).toBe('idle');
    });

    it('running pendant une demande d’autorisation : asking reste, working quand la file se vide', async () => {
      const { rt, hooks } = runtime(async function* t(o: Record<string, never>) {
        const can = o.canUseTool as unknown as (t: string, i: unknown) => Promise<Record<string, unknown>>;
        yield running;
        const answer = can('Bash', { command: 'ls' });
        yield running; yield synced;
        await answer;
        yield { ...synced, session_id: 'after' };
        yield ok; yield idle;
      });
      const turn = rt.send(agent, { text: 'x' }, hooks);
      await sync(hooks);
      expect(status(rt)).toBe('asking');
      expect(rt.pendingPermission('a1')).toMatchObject({ tool: 'Bash' });
      rt.answer('a1', 'allow');
      expect(status(rt)).toBe('working');
      await turn;
    });

    it('processus sans message d’état : statut posé à l’assistant et au result, comme avant ; le repli est par processus', async () => {
      const { rt, hooks } = runtime(async function* t(o: Record<string, never>) {
        if ((o as Record<string, unknown>).effort !== 'high') { yield running; yield assistant; yield ok; yield idle; return; }
        yield assistant; yield ok;     // le 2ᵉ processus n'envoie aucun message d'état
      });
      await rt.send(agent, { text: 'un' }, hooks);
      await rt.send({ ...agent, effort: 'high' }, { text: 'deux' }, hooks);
      expect(status(rt)).toBe('idle');
    });

    it('sans message d’état, un tour commencé par l’agent : au travail à l’assistant, au repos au result', async () => {
      const notify = gate();
      const { rt, hooks } = runtime(async function* t() { yield ok; await notify.opened; yield assistant; yield { ...ok, result: 'Fini' }; });
      await rt.send(agent, { text: 'x' }, hooks);
      notify.open();
      await vi.waitFor(() => expect(rt.lastReply('a1')).toMatchObject({ text: 'Fini', asked: '' }));
      expect(status(rt)).toBe('idle');
    });

    it('running sans idle, processus fini : au repos', async () => {
      const die = gate();
      const { rt, hooks } = runtime(async function* t() {
        yield running; yield assistant; yield ok;
        await die.opened;
        throw new Error('mort');
      });
      await rt.send(agent, { text: 'x' }, hooks);
      expect(status(rt)).toBe('working');
      die.open();
      await vi.waitFor(() => expect(status(rt)).toBe('idle'));
    });

    it('processus fini en erreur sans tour ouvert : erreur gardée', async () => {
      const die = gate();
      const { rt, hooks } = runtime(async function* t() {
        yield running; yield assistant; yield { type: 'result', subtype: 'error_max_turns' }; yield idle;
        await die.opened;
        throw new Error('mort');
      });
      await rt.send(agent, { text: 'x' }, hooks);
      die.open();
      await vi.waitFor(() => expect(rt.active()).toBe(0));
      expect(status(rt)).toBe('error');
    });
  });
});

// Un SDK factice : chaque tour joue `script`, avec les options reçues.
type Options = Record<string, unknown> & { abortController: AbortController };
function setup(script: (o: Options) => AsyncGenerator<Record<string, unknown>>) {
  const queries: { options: Options; interrupt: ReturnType<typeof vi.fn> }[] = [];
  const sdk = {
    query: ({ options }: { options: Options }) => {
      const gen = script(options);
      const q = Object.assign(gen, {
        interrupt: vi.fn(async () => {}),
        setPermissionMode: vi.fn(async () => {}),
        setModel: vi.fn(async () => {}),
      });
      queries.push({ options, interrupt: q.interrupt });
      return q;
    },
  };
  const runtime = createAgentRuntime({ loadSdk: async () => sdk as never, launcher: () => ({ executable: '/bin/claude' }), journal: () => {} });
  const agent: AgentConfig = { id: 'a1', name: 'alpha', dir: '/tmp/projet', mode: 'default', model: '', effort: '', sessionId: null };
  const hooks = { command: '', instructions: 'CONSIGNE-AUDIO', onChange: () => {}, onSession: () => {}, onPermission: vi.fn() };
  return { runtime, agent, hooks, queries };
}
const done = { type: 'result', subtype: 'success', result: 'fini <audio>Fini.</audio>', is_error: false };

afterEach(() => { vi.useRealTimers(); });

describe('interrompre', () => {
  it('on demande d’abord à Claude Code d’arrêter ; tué seulement après le délai', async () => {
    vi.useFakeTimers();
    const { runtime, agent, hooks, queries } = setup(async function* turn(o) {
      yield { type: 'system', subtype: 'init', session_id: 's1' };
      await new Promise((_ok, ko) => o.abortController.signal.addEventListener('abort', () => ko(new Error('aborted'))));
    });
    const turn = runtime.send(agent, { text: 'x' }, hooks);
    await vi.waitFor(() => expect(queries).toHaveLength(1));
    runtime.interrupt('a1');
    expect(queries[0].interrupt).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(4900);
    expect(queries[0].options.abortController.signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(queries[0].options.abortController.signal.aborted).toBe(true);
    await turn;
    expect(runtime.state('a1').status).toBe('idle');
  });
});

describe('la consigne <audio>', () => {
  const agent: AgentConfig = { id: 'a1', name: 'alpha', dir: '/tmp/p', mode: 'default', model: '', effort: '', sessionId: null };
  it('dans le prompt système de la session, et nulle part ailleurs', () => {
    const o = queryOptions(agent, { executable: '/bin/claude' }, 'CONSIGNE-AUDIO');
    expect(o.systemPrompt).toEqual({ type: 'preset', preset: 'claude_code', append: 'CONSIGNE-AUDIO' });
    expect(JSON.stringify(o).split('CONSIGNE-AUDIO')).toHaveLength(2);
    expect(o.settingSources).toEqual(['user', 'project', 'local']);
  });
  it('vide : aucune consigne', () => {
    expect(queryOptions(agent, { executable: '/bin/claude' }, '').systemPrompt).toEqual({ type: 'preset', preset: 'claude_code' });
  });
  it('un tour la passe telle quelle au SDK', async () => {
    const { runtime, agent: a, hooks, queries } = setup(async function* turn() { yield done; });
    await runtime.send(a, { text: 'x' }, hooks);
    expect(queries[0].options.systemPrompt).toEqual({ type: 'preset', preset: 'claude_code', append: 'CONSIGNE-AUDIO' });
  });
});

