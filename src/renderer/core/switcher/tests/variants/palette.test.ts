import { describe, expect, it } from 'vitest';
import { initials, nextScope, paletteItems, type Scope } from 'core/switcher';
import { t } from 'core/vibecoder';
import { DEFAULT_LAYOUT } from 'shared/layout';
import type { AgentView, VibeView } from 'technicals/bridge';

const agent = (id: string, o: Partial<AgentView> = {}): AgentView => ({
  id, name: id, color: '#fff', repo: 'gear', title: 'main', branch: null, activity: 'idle', wait: null, detail: null, parent: null, ...o,
});
const agents = [
  agent('a', { name: 'Gear', branch: 'main' }),
  agent('b', { name: 'Gear wt', title: 'worktree', branch: 'feat/x', parent: 'a' }),
  agent('d', { name: 'Autre', repo: 'other', branch: 'feat/x' }),
];
const view = {
  agentId: 'a', child: false, repo: { branch: 'main', base: 'main', changed: 0 }, layout: { ...DEFAULT_LAYOUT, hidden: ['panel:tests'] },
  panels: [{ name: 'tests', title: 'Les tests', url: '' }],
} as unknown as VibeView;
const items = (scope: Scope, q = '', v: VibeView | null = view) => paletteItems(agents, v, scope, q, t('fr'));
const keys = (...a: Parameters<typeof items>) => items(...a).map((g) => [g.id, g.items.map((i) => i.key)]);

describe('nextScope', () => {
  it('tourne : all → agents → blocks → actions → all', () => {
    expect((['all', 'agents', 'blocks', 'actions'] as const).map(nextScope)).toEqual(['agents', 'blocks', 'actions', 'all']);
  });
});

describe('initials', () => {
  it('les deux premiers mots, sinon les deux premières lettres', () => {
    expect(['gear wt', 'alpha', 'x', ''].map(initials)).toEqual(['GW', 'AL', 'X', '?']);
  });
});

describe('paletteItems', () => {
  it('all : les agents par dépôt, les blocs, les actions', () => {
    expect(keys('all')).toEqual([
      ['agents:gear', ['a', 'b']], ['agents:other', ['d']],
      ['blocks', ['conversation', 'note', 'artifacts', 'branches', 'tasks', 'processes', 'panel:tests']],
      ['actions', ['new-agent', 'fetch', 'pull', 'push', 'rebase', ...['note', 'conception', 'forme', 'invariants', 'coder', 'revue', 'audit', 'livrer'].map((s) => `skill:${s}`)]],
    ]);
  });

  it('une portée : son groupe seul', () => {
    expect((['agents', 'blocks', 'actions'] as const).map((s) => items(s).map((g) => g.id))).toEqual([['agents:gear', 'agents:other'], ['blocks'], ['actions']]);
  });

  it('un bloc dit s\'il est à l\'écran ; Entrée le montre', () => {
    const [blocks] = items('blocks');
    expect(blocks.items.at(-1)).toMatchObject({ label: 'Les tests', end: '', move: { block: 'panel:tests' } });
    expect(blocks.items[1]).toMatchObject({ end: t('fr').paletteShown, move: { block: 'note' } });
  });

  it('chaque ligne d\'action : ce que fait Entrée', () => {
    const [{ items: rows }] = items('actions');
    const of = (key: string) => rows.find((r) => r.key === key)!.move;
    expect([of('new-agent'), of('pull'), of('skill:coder')]).toEqual([{ add: true }, { run: 'pull' }, { skill: 'coder' }]);
  });

  it('sans relevé : ni bloc, ni opération, ni commande ; sans dépôt : aucune opération ; un worktree se retire', () => {
    expect(keys('actions', '', null)).toEqual([['actions', ['new-agent']]]);
    expect(keys('blocks', '', null)).toEqual([]);
    expect(keys('actions', '', { ...view, repo: null })[0][1]).not.toContain('pull');
    expect(keys('actions', '', { ...view, child: true })[0][1]).toContain('remove-worktree');
  });

  it('chaque mot, sans casse', () => {
    expect(keys('all', 'FEAT gear')).toEqual([['agents:gear', ['b']]]);
    expect(keys('all', '/vibecoder:rev')).toEqual([['actions', ['skill:revue']]]);
    expect(keys('all', 'zzz')).toEqual([]);
  });
});
