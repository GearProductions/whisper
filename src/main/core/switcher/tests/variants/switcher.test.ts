import { describe, expect, it } from 'vitest';
import type { AgentConfig } from 'core/agents';
import type { Config } from 'core/config';
import type { AgentView, VibeView } from 'shared/bridge';
import { activityOf, agentEvents, movedOthers, switcherAgents, waitingCount, waitOf } from 'core/switcher';

const agent = (id: string, more: Partial<AgentConfig> = {}): AgentConfig =>
  ({ id, dir: `/${id}`, name: id, model: 'sonnet', effort: 'medium', mode: 'default', sessionId: null, ...more });
const st = (status: 'idle' | 'working' | 'asking' | 'error' = 'idle', unread = false, signal: 'asking' | 'done' | 'failed' | 'working' | null = null, tasks = 0) => ({ status, unread, signal, tasks });
// Un relevé réduit à ce que statusLine lit : une question ouverte (« à vous »), ou sans note (« Demandez la note »).
const view = (over: Partial<VibeView> = {}) =>
  ({ lang: 'fr', flow: 'create', error: null, note: { filled: true }, questions: [{ n: 1, text: 'q', options: [] }], runs: [], pr: null, ...over }) as unknown as VibeView;
const noNote = view({ note: null, questions: [] });
const YOURS = '1 question : répondez dans le questionnaire';

describe('waitOf', () => {
  it('une autorisation ou une question demandée : sa question ; sans question donnée, la phrase générale', () => {
    expect(waitOf(st('asking'), 'Autorisation : Bash', null)).toBe('Autorisation : Bash');
    expect(waitOf(st('asking'), null, null)).toBe('L\'agent vous pose une question');
    expect(waitOf(st('working'), 'q ?', null)).toBeNull();
  });
  it('le questionnaire écrit (une course qui demande) : attend', () => {
    expect(waitOf(st('idle', false, 'asking'), null, null)).toBe('L\'agent vous pose une question');
    expect(waitOf(st('working', false, 'asking'), 'Autorisation : Edit', null)).toBe('Autorisation : Edit');
  });
  it('la ligne d\'état « à vous » : sa phrase ; « Demandez la note » seule : rien', () => {
    expect(waitOf(st(), null, view())).toBe(YOURS);
    expect(waitOf(st(), null, noNote)).toBeNull();
  });
  it('en plein tour : rien, même si la ligne attend ; la réponse lue, la phrase de la ligne reprend', () => {
    expect(waitOf(st('working'), null, view())).toBeNull();
    expect(waitOf(st('working', true, 'failed'), null, view())).toBeNull();
    expect(waitOf(st('idle', false), null, view())).toBe(YOURS);
  });
  it('un tour fini non lu : la phrase de la réponse, pas celle d\'un relevé d\'avant le tour', () => {
    expect(waitOf(st('idle', true), null, view())).toBe('L\'agent a fini : lisez sa réponse');
    expect(waitOf(st('idle', true), null, view({ lang: 'en' }))).toBe('The agent is done: read its reply');
  });
  it('une course qui travaille, rien qui attende : rien', () => {
    expect(waitOf(st('idle', false, 'working'), null, noNote)).toBeNull();
    expect(waitOf(st('idle', false, 'working'), null, null)).toBeNull();
  });
  it('une erreur de la conversation, une course en échec : attend', () => {
    expect(waitOf(st('error'), null, null)).toBe('La conversation est en erreur');
    expect(waitOf(st('idle', false, 'failed'), null, null)).toBe('Une action est en échec');
    expect(waitOf(st('idle', false, 'failed'), null, noNote)).toBe('Une action est en échec');
  });
  it('un tour fini, la réponse pas lue : attend ; lue : rien', () => {
    expect(waitOf(st('idle', true), null, null)).toBe('L\'agent a fini : lisez sa réponse');
    expect(waitOf(st('idle', true), null, noNote)).toBe('L\'agent a fini : lisez sa réponse');
    expect(waitOf(st(), null, noNote)).toBeNull();
  });
  it('une course finie seule, sans échec ni question : rien', () => {
    expect(waitOf(st('idle', false, 'done'), null, null)).toBeNull();
    expect(waitOf(st('idle', false, 'done'), null, noNote)).toBeNull();
  });
  it('la première phrase qui vaut : la question, puis la réponse non lue, puis la ligne, puis l\'erreur ou l\'échec', () => {
    expect(waitOf(st('asking', true, 'failed'), 'q ?', view())).toBe('q ?');
    expect(waitOf(st('error', true, 'failed'), null, view())).toBe('L\'agent a fini : lisez sa réponse');
    expect(waitOf(st('error', false, 'failed'), null, view())).toBe(YOURS);
    expect(waitOf(st('error', false, 'failed'), null, null)).toBe('La conversation est en erreur');
    expect(waitOf(st('idle', false, 'failed'), null, null)).toBe('Une action est en échec');
    expect(waitOf(st('idle', true, 'failed'), null, null)).toBe('L\'agent a fini : lisez sa réponse');
  });
  it('un relevé en erreur : sa ligne ne dit rien, le reste vaut', () => {
    expect(waitOf(st('idle', true), null, view({ error: 'boom' }))).toBe('L\'agent a fini : lisez sa réponse');
  });
  it('un relevé en anglais : la phrase en anglais', () => {
    expect(waitOf(st(), null, view({ lang: 'en' }))).toBe('1 question: answer in the questionnaire');
    expect(waitOf(st('idle', true), null, view({ lang: 'en', note: null, questions: [] }))).toBe('The agent is done: read its reply');
    expect(waitOf(st('error'), null, view({ lang: 'en', note: null, questions: [] }))).toBe('The conversation hit an error');
    expect(waitOf(st('asking'), null, view({ lang: 'en' }))).toBe('The agent asked you a question');
  });
});

describe('activityOf', () => {
  it('waiting dès qu\'une phrase attend, sinon working (son tour, une course), sinon idle', () => {
    expect(activityOf({ ...st(), wait: 'q' })).toBe('waiting');
    expect(activityOf({ ...st('working'), wait: null })).toBe('working');
    expect(activityOf({ ...st('idle', false, 'working') })).toBe('working');
    expect(activityOf({ ...st(), wait: null })).toBe('idle');
    expect(activityOf(st())).toBe('idle');
    expect(activityOf(st('idle', true, 'done'))).toBe('idle');
  });
});

describe('switcherAgents', () => {
  it('tasks : celles que le relevé rend pour l’agent (sa conversation plus ses courses)', () => {
    const cfg2 = { agents: [agent('a'), agent('b')] } as unknown as Config;
    const tasks: Record<string, number> = { a: 3, b: 0 };
    const list = switcherAgents(cfg2, {
      state: (id) => st('idle', false, null, tasks[id]), step: () => null, branch: () => null, question: () => null,
    });
    expect(list.map((v) => v.tasks ?? 0)).toEqual([3, 0]);
  });

  const cfg = { agents: [agent('b', { parent: { id: 'a' } }), agent('a', { name: 'repo' }), agent('c', { parent: { id: 'a', pr: 7 } }), agent('d')] } as unknown as Config;
  const states: Record<string, ReturnType<typeof st>> = { a: st('asking'), b: st('working'), c: st(), d: st() };
  const read = {
    state: (id: string) => states[id], step: (id: string) => (id === 'a' ? 'modules' as const : null),
    branch: (dir: string) => `br${dir}`, question: (id: string) => `q-${id}`,
  };
  it('par famille : la tête puis ses enfants, titre, couleur de la tête, la phrase de l\'attente seulement s\'il attend', () => {
    const list = switcherAgents(cfg, read);
    expect(list.map((v) => [v.id, v.repo, v.title, v.pr, v.parent])).toEqual([
      ['a', 'repo', 'main', undefined, null], ['b', 'repo', 'worktree', undefined, 'a'], ['c', 'repo', 'pr', 7, 'a'], ['d', 'd', 'main', undefined, null],
    ]);
    expect(list.map((v) => v.detail)).toEqual(['q-a', null, null, null]);
    expect(list.map((v) => v.activity)).toEqual(['waiting', 'working', 'idle', 'idle']);
    expect(list[0]).toMatchObject({ branch: 'br/a', step: 'modules' });
    expect(list[1].color).toBe(list[0].color);
  });

  it('avec le relevé : la ligne « à vous » attend, en plein tour elle ne dit rien, son tour fini elle attend', () => {
    const c = { agents: [agent('a'), agent('b'), agent('c'), agent('d')] } as unknown as Config;
    const sts: Record<string, ReturnType<typeof st>> = { a: st(), b: st('working'), c: st(), d: st('idle', false, 'done') };
    const views: Record<string, VibeView> = { a: view(), b: view(), c: noNote, d: noNote };
    const list = switcherAgents(c, { state: (id) => sts[id], step: () => null, branch: () => null, question: () => null, view: (id) => views[id] });
    expect(list.map((v) => [v.activity, v.detail])).toEqual([['waiting', YOURS], ['working', null], ['idle', null], ['idle', null]]);
    sts.b = st();
    expect(switcherAgents(c, { state: (id) => sts[id], step: () => null, branch: () => null, question: () => null, view: (id) => views[id] })[1])
      .toMatchObject({ activity: 'waiting', detail: YOURS });
  });

  it('sans relevé : la conversation et les courses seules, en français ; un relevé en anglais : en anglais', () => {
    const c = { agents: [agent('a'), agent('b')] } as unknown as Config;
    const sts: Record<string, ReturnType<typeof st>> = { a: st('idle', true), b: st('error') };
    const list = switcherAgents(c, { state: (id) => sts[id], step: () => null, branch: () => null, question: () => null });
    expect(list.map((v) => v.detail)).toEqual(['L\'agent a fini : lisez sa réponse', 'La conversation est en erreur']);
    const en = switcherAgents(c, { state: (id) => sts[id], step: () => null, branch: () => null, question: () => null, view: () => view({ lang: 'en', note: null, questions: [] }) });
    expect(en.map((v) => v.detail)).toEqual(['The agent is done: read its reply', 'The conversation hit an error']);
  });

  it('la question répondue : plus waiting, le détail repart', () => {
    const c = { agents: [agent('a')] } as unknown as Config;
    let state = st('asking');
    const r = { state: () => state, step: () => null, branch: () => null, question: () => 'q ?' };
    expect(switcherAgents(c, r)[0]).toMatchObject({ activity: 'waiting', detail: 'q ?' });
    state = st();
    expect(switcherAgents(c, r)[0]).toMatchObject({ activity: 'idle', detail: null });
  });
});

const v = (id: string, activity: AgentView['activity'], detail: string | null = null): AgentView =>
  ({ id, name: id, color: '', repo: id, title: 'main', branch: null, step: 'forme', activity, detail, parent: null });

describe('agentEvents', () => {
  it('un autre agent passe en attente : un événement, sa phrase', () => {
    expect(agentEvents([v('a', 'working')], [v('a', 'waiting', 'q ?')], 's')).toEqual([{ agentId: 'a', detail: 'q ?' }]);
    expect(agentEvents([v('a', 'idle')], [v('a', 'waiting', 'x')], null)).toHaveLength(1);
  });
  it('déjà en attente, une autre phrase : aucun', () => {
    expect(agentEvents([v('a', 'waiting', 'q1')], [v('a', 'waiting', 'q2')], 's')).toEqual([]);
  });
  it('l\'affiché : aucun fenêtre au focus, un sans le focus', () => {
    const [before, after] = [[v('s', 'working')], [v('s', 'waiting', 'q')]];
    expect(agentEvents(before, after, 's', true)).toEqual([]);
    expect(agentEvents(before, after, 's')).toEqual([]);
    expect(agentEvents(before, after, 's', false)).toEqual([{ agentId: 's', detail: 'q' }]);
    expect(agentEvents([v('s', 'waiting', 'q')], after, 's', false)).toEqual([]);
  });
  it('un autre agent, fenêtre au focus : un', () => {
    expect(agentEvents([v('a', 'working')], [v('a', 'waiting', 'q')], 's', true)).toHaveLength(1);
  });
  it('un agent nouveau qui attend : un ; nouveau qui ne fait que travailler : aucun', () => {
    expect(agentEvents([], [v('n', 'waiting', 'ok ?'), v('m', 'working')], 's')).toEqual([{ agentId: 'n', detail: 'ok ?' }]);
  });
  it('une fin d\'attente, un travail, le repos : rien', () => {
    expect(agentEvents([v('a', 'waiting')], [v('a', 'idle')], null)).toEqual([]);
    expect(agentEvents([v('a', 'idle')], [v('a', 'working')], null)).toEqual([]);
  });
  it('plusieurs passages à la fois : un événement chacun, une fois', () => {
    const after = [v('a', 'waiting', '1'), v('b', 'waiting', '2'), v('c', 'idle')];
    expect(agentEvents([v('a', 'idle'), v('b', 'working'), v('c', 'working')], after, null).map((e) => e.agentId)).toEqual(['a', 'b']);
  });
});

describe('waitingCount', () => {
  it('les agents waiting seulement', () => {
    expect(waitingCount([v('a', 'waiting'), v('b', 'working'), v('c', 'idle'), v('d', 'waiting')])).toBe(2);
    expect(waitingCount([])).toBe(0);
  });
});

describe('movedOthers', () => {
  const r = (status: 'idle' | 'working' | 'asking' | 'error' = 'idle', unread = false, signal: 'asking' | 'done' | 'failed' | 'working' | null = null, tasks = 0) =>
    ({ status, unread, signal, tasks });
  it('un tour fini, une course finie, le questionnaire : relevé', () => {
    expect(movedOthers({ a: r('working') }, { a: r('idle', true) }, null)).toEqual(['a']);
    expect(movedOthers({ a: r() }, { a: r('idle', false, 'done') }, null)).toEqual(['a']);
    expect(movedOthers({ a: r() }, { a: r('idle', false, 'asking') }, null)).toEqual(['a']);
    expect(movedOthers({ a: r() }, { a: r('asking') }, null)).toEqual(['a']);
  });
  it('ses tâches de fond seules : non ; inchangé : non', () => {
    expect(movedOthers({ a: r() }, { a: r('idle', false, null, 3) }, null)).toEqual([]);
    expect(movedOthers({ a: r('working') }, { a: r('working') }, null)).toEqual([]);
  });
  it('l\'affiché : non ; un agent absent de before : relevé ; un agent parti : pas relevé', () => {
    expect(movedOthers({ s: r() }, { s: r('working') }, 's')).toEqual([]);
    expect(movedOthers({}, { n: r(), s: r() }, 's')).toEqual(['n']);
    expect(movedOthers({ gone: r() }, {}, null)).toEqual([]);
  });
});
