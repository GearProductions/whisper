import { describe, expect, it } from 'vitest';
import type { AgentConfig } from 'core/agents';
import type { Config } from 'core/config';
import type { AgentStatus, AgentView } from 'shared/bridge';
import { agentEvents, switcherAgents, waitingCount, waitOf, waitPhrases } from 'core/switcher';

const agent = (id: string, more: Partial<AgentConfig> = {}): AgentConfig =>
  ({ id, dir: `/${id}`, name: id, model: 'sonnet', effort: 'medium', mode: 'default', sessionId: null, ...more });
const st = (status: AgentStatus = 'idle', unread = false, tasks = 0) => ({ status, unread, tasks });

describe('waitOf', () => {
  it('une demande : sa question ; sans question donnée, la phrase générale', () => {
    const asks = { kind: 'permission' as const, text: 'Autorisation demandée : Bash' };
    expect(waitOf(st('asking'), asks, 'fr')).toBe(asks);
    expect(waitOf(st('asking'), null, 'fr')).toEqual({ kind: 'question', text: 'L\'agent vous pose une question' });
  });
  it('en plein tour : rien, même non lu', () => {
    expect(waitOf(st('working', true), { kind: 'question', text: 'q ?' }, 'fr')).toBeNull();
  });
  it('un tour en échec, lu ou non : l\'erreur ; fini et pas lu : sa réponse ; lu : rien', () => {
    expect(waitOf(st('error', true), null, 'fr')).toEqual({ kind: 'error', text: 'Son tour a échoué' });
    expect(waitOf(st('error'), null, 'fr')?.kind).toBe('error');
    expect(waitOf(st('idle', true), null, 'fr')).toEqual({ kind: 'answer', text: 'Une réponse à lire' });
    expect(waitOf(st(), null, 'fr')).toBeNull();
  });
  it('dans la langue de l\'interface', () => {
    expect(waitOf(st('idle', true), null, 'en')?.text).toBe('A reply to read');
    expect(waitPhrases('en').permission('Bash')).toBe('Permission requested: Bash');
  });
});

describe('switcherAgents', () => {
  it('par famille : la tête puis ses enfants, de la couleur de la tête ; la phrase seulement s\'il attend ; ses tâches', () => {
    const cfg = { agents: [agent('b', { parent: { id: 'a' } }), agent('a', { name: 'repo' }), agent('d')] } as unknown as Config;
    const states: Record<string, ReturnType<typeof st>> = { a: st('asking'), b: st('working', false, 2), d: st() };
    const list = switcherAgents(cfg, { state: (id) => states[id], branch: (dir) => `br${dir}`, asks: (id) => ({ kind: 'question', text: `q-${id}` }) }, 'fr');
    expect(list.map((v) => [v.id, v.repo, v.title, v.parent, v.activity, v.wait, v.detail, v.tasks])).toEqual([
      ['a', 'repo', 'main', null, 'waiting', 'question', 'q-a', undefined],
      ['b', 'repo', 'worktree', 'a', 'working', null, null, 2],
      ['d', 'd', 'main', null, 'idle', null, null, undefined],
    ]);
    expect(list[0].branch).toBe('br/a');
    expect(list[1].color).toBe(list[0].color);
  });
});

const v = (id: string, activity: AgentView['activity'], detail: string | null = null): AgentView =>
  ({ id, name: id, color: '', repo: id, title: 'main', branch: null, activity, wait: activity === 'waiting' ? 'question' : null, detail, parent: null });

describe('agentEvents', () => {
  it('un autre agent passe en attente : un événement, sa phrase', () => {
    expect(agentEvents([v('a', 'working')], [v('a', 'waiting', 'q ?')], 's')).toEqual([{ agentId: 'a', detail: 'q ?' }]);
    expect(agentEvents([v('a', 'idle')], [v('a', 'waiting', 'x')], null)).toHaveLength(1);
    expect(agentEvents([v('a', 'working')], [v('a', 'waiting', 'q')], 's', true)).toHaveLength(1);   // un autre que l'affiché, fenêtre au focus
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
