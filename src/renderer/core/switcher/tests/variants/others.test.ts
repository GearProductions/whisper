import { expect, it } from 'vitest';
import * as switcher from 'core/switcher';
import { agentWhere, tasksShown, treeMark } from 'core/switcher';
import type { AgentView } from 'technicals/bridge';

const agent = (id: string, o: Partial<AgentView> = {}): AgentView => ({
  id, name: id, color: '#fff', repo: 'gear', title: 'main', branch: null, step: null, activity: 'idle', detail: null, parent: null, ...o,
});

it('agentWhere : « dépôt · branche », le dépôt seul sans branche', () => {
  expect([agentWhere(agent('a', { branch: 'fix/x' })), agentWhere(agent('a'))]).toEqual(['gear · fix/x', 'gear']);
});

it('treeMark : rien pour un dossier principal, ├ entre deux enfants, └ pour le dernier', () => {
  const list = [agent('a'), agent('b', { parent: 'a' }), agent('c', { parent: 'a' }), agent('d'), agent('e', { parent: 'd' })];
  expect(list.map((_, i) => treeMark(list, i))).toEqual(['', '├', '└', '', '└']);
});

it('plus de bip décidé ici : signalKeys et beepFor ne sont plus exportés', () => {
  expect(Object.keys(switcher)).not.toContain('signalKeys');
  expect(Object.keys(switcher)).not.toContain('beepFor');
});

it('tasksShown : les tâches de fond ne se montrent qu\'au repos (au travail, en attente : 0)', () => {
  expect(tasksShown(agent('a', { tasks: 2 }))).toBe(2);
  expect(tasksShown(agent('a'))).toBe(0);
  expect(['working', 'waiting'].map((activity) => tasksShown(agent('a', { activity: activity as AgentView['activity'], tasks: 2 })))).toEqual([0, 0]);
});
