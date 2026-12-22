import { describe, expect, it } from 'vitest';
import { applyTaskEvent, EMPTY_LOG, runningTasks, TOOLS_KEPT, type TaskLog } from 'core/agents';

const started = (id: string, extra: Record<string, unknown> = {}) => ({ type: 'system', subtype: 'task_started', task_id: id, description: `tâche ${id}`, task_type: 'local_bash', ...extra });
const bash = (id: string, input: Record<string, unknown>) => ({ type: 'assistant', message: { content: [{ type: 'text', text: 'je lance' }, { type: 'tool_use', id, name: 'Bash', input }] } });
const result = (id: string, content: unknown) => ({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content }] } });
const FILE = '/tmp/claude-1000/x/tasks/t1.output';
const play = (...ms: Record<string, unknown>[]) => ms.reduce<TaskLog>((log, m, i) => applyTaskEvent(log, m, 1000 + i), EMPTY_LOG);

describe('tâches de fond', () => {
  it('démarrée : en cours, avec sa description', () => {
    const log = play(started('t1'));
    expect(log.tasks).toEqual([{ id: 't1', toolUseId: null, type: 'local_bash', description: 'tâche t1', command: null, status: 'running', started: 1000, ended: null, progress: null, summary: null, outputFile: null }]);
    expect(runningTasks(log)).toBe(1);
    expect(applyTaskEvent(log, started('t1'), 2000)).toBe(log);
  });

  it('commande et description tirées de l’outil qui l’a lancée', () => {
    const log = play(bash('tu1', { command: 'sleep 9', description: 'Attend', run_in_background: true }), started('t1', { tool_use_id: 'tu1' }));
    expect(log.tasks[0]).toMatchObject({ toolUseId: 'tu1', command: 'sleep 9', description: 'Attend' });
  });

  it.each([
    ['dans le texte', `Command running in background with ID: t1. Output is being written to: ${FILE}`],
    ['dans des blocs', [{ type: 'text', text: `Output is being written to: ${FILE}` }]],
    ['phrase finie par un point', `Output is being written to: ${FILE}.`],
  ])('fichier de sortie du résultat de l’outil (%s), avant ou après le démarrage', (_, content) => {
    const tool = bash('tu1', { command: 'make' });
    expect(play(tool, result('tu1', content), started('t1', { tool_use_id: 'tu1' })).tasks[0].outputFile).toBe(FILE);
    expect(play(tool, started('t1', { tool_use_id: 'tu1' }), result('tu1', content)).tasks[0].outputFile).toBe(FILE);
  });

  it.each([
    ['completed', 'completed'], ['failed', 'failed'], ['killed', 'stopped'], ['paused', 'running'],
  ])('mise à jour %s → %s', (from, to) => {
    const [t] = play(started('t1'), { type: 'system', subtype: 'task_updated', task_id: 't1', patch: { status: from, end_time: 5000, error: from === 'failed' ? 'boum' : undefined } }).tasks;
    expect(t).toMatchObject({ status: to, ended: to === 'running' ? null : 5000, summary: from === 'failed' ? 'boum' : null });
  });

  it('avancement : le résumé, sinon le dernier outil', () => {
    const progress = (extra: Record<string, unknown>) => play(started('t1'), { type: 'system', subtype: 'task_progress', task_id: 't1', ...extra }).tasks[0].progress;
    expect(progress({ summary: 'lit les tests', last_tool_name: 'Read' })).toBe('lit les tests');
    expect(progress({ last_tool_name: 'Read' })).toBe('Read');
  });

  it.each(['completed', 'failed', 'stopped'])('notification %s : état final, fichier, résumé', (status) => {
    const log = play(started('t1'), { type: 'system', subtype: 'task_notification', task_id: 't1', status, output_file: FILE, summary: 'fini' });
    expect(log.tasks[0]).toMatchObject({ status, ended: 1001, outputFile: FILE, summary: 'fini' });
    expect(runningTasks(log)).toBe(0);
  });

  it('les tâches du système sont ignorées', () => {
    expect(play(started('t1', { ambient: true }), started('t2', { skip_transcript: true }), started('t3')).tasks.map((t) => t.id)).toEqual(['t3']);
  });

  it.each([
    ['message sans rapport', { type: 'result', subtype: 'success' }],
    ['tâche inconnue', { type: 'system', subtype: 'task_notification', task_id: 'zz', status: 'completed', output_file: FILE }],
    ['réponse sans outil', { type: 'assistant', message: { content: [{ type: 'text', text: 'ok' }] } }],
    ['résultat sans fichier', result('tu1', 'fait')],
  ])('même référence : %s', (_, m) => {
    const log = play(started('t1'));
    expect(applyTaskEvent(log, m, 2000)).toBe(log);
  });

  it(`au plus ${TOOLS_KEPT} outils retenus, les plus anciens oubliés`, () => {
    const log = play(...Array.from({ length: TOOLS_KEPT + 5 }, (_, i) => bash(`tu${i}`, { command: `c${i}` })));
    expect(Object.keys(log.tools)).toHaveLength(TOOLS_KEPT);
    expect(log.tools.tu4).toBeUndefined();
    expect(log.tools[`tu${TOOLS_KEPT + 4}`]).toMatchObject({ name: 'Bash' });
  });
});

describe('le sous-agent relancé (T-32, fil mesuré le 12 novembre)', () => {
  const use = (id: string, name: string, parent: string | null = null, input: unknown = {}) =>
    ({ type: 'assistant', parent_tool_use_id: parent, message: { id: `m-${id}`, content: [{ type: 'tool_use', id, name, input }] } });
  const agentStarted = (extra: Record<string, unknown> = {}) => started('a1', { task_type: 'local_agent', tool_use_id: 'ag', ...extra });
  const notif = { type: 'system', subtype: 'task_notification', task_id: 'a1', status: 'completed' };
  const thread = [use('ag', 'Agent'), agentStarted(), notif];

  it('SendMessage, puis task_started de même task_id : la tâche en cours ; sa notification la finit', () => {
    const log = play(...thread, use('sm', 'SendMessage'));
    expect(runningTasks(log)).toBe(0);
    const again = applyTaskEvent(log, agentStarted({ tool_use_id: 'sm', is_backgrounded: true }), 5000);
    expect(again.tasks).toHaveLength(1);
    expect(again.tasks[0]).toMatchObject({ id: 'a1', status: 'running', ended: null, toolUseId: 'sm', started: 1001 });
    expect(runningTasks(again)).toBe(1);
    const progress = applyTaskEvent(again, { type: 'system', subtype: 'task_progress', task_id: 'a1', summary: 'écrit' }, 5100);
    expect(runningTasks(progress)).toBe(1);
    const done = applyTaskEvent(progress, notif, 6000);
    expect(done.tasks[0]).toMatchObject({ status: 'completed', ended: 6000 });
    expect(runningTasks(done)).toBe(0);
  });

  it('une tâche encore en cours : un task_started de plus ne change rien (même référence)', () => {
    const log = play(use('ag', 'Agent'), agentStarted());
    expect(applyTaskEvent(log, agentStarted({ tool_use_id: 'sm' }), 9000)).toBe(log);
  });

  it('une relance d’une tâche du système reste ignorée', () => {
    const log = play(...thread);
    expect(applyTaskEvent(log, agentStarted({ ambient: true }), 9000)).toBe(log);
  });

  it('relancée, une tâche échouée repart aussi', () => {
    const log = play(agentStarted(), { ...notif, status: 'failed' }, agentStarted({ tool_use_id: 'sm' }));
    expect(log.tasks[0]).toMatchObject({ status: 'running', ended: null });
  });
});

describe('les refus', () => {
  const use = (id: string, name: string, input: unknown, parent: string | null = null) =>
    ({ type: 'assistant', parent_tool_use_id: parent, message: { id: `m-${id}`, content: [{ type: 'tool_use', id, name, input }] } });
  const refused = (id: string, text = 'Permission to use Bash has been denied because Claude Code is running in don\'t ask mode.', parent: string | null = null, isError = true) =>
    ({ type: 'user', parent_tool_use_id: parent, message: { content: [{ type: 'tool_result', tool_use_id: id, is_error: isError, content: text }] } });

  it('un tool_result sans refus ni fichier : même référence', () => {
    const log = play(use('b1', 'Bash', { command: 'ls' }));
    expect(applyTaskEvent(log, refused('b1', 'fait', null, false), 2000)).toBe(log);
  });
});

