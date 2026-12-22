// @vitest-environment happy-dom
// StatusBar : modèle, effort et mode de l'agent, la jauge, Tâches, Arrêter pendant un tour, ↻ à côté de l'heure du relevé.
import { createElement, type ComponentProps } from 'react';
import { expect, it } from 'vitest';
import { click, mount, T, threadOf, type, vibeView } from '../../../tests/fixtures';
import { StatusBar } from '../../status-bar';

async function shown(over: Partial<ComponentProps<typeof StatusBar>> = {}) {
  const calls: unknown[] = [];
  const say = (name: string) => () => { calls.push(name); };
  const ui = await mount(createElement(StatusBar, {
    view: vibeView({ agent: { model: 'opus', effort: 'high', mode: 'plan' } }), thread: threadOf({ context: { used: 90, max: 200 } }), t: T, busy: false,
    tasks: 'Tâches (2)', tasksOpen: false, contextOpen: false,
    onSet: (p) => calls.push(p), onGauge: say('gauge'), onTasks: say('tasks'), onRefresh: say('refresh'), ...over,
  }));
  return { ...ui, calls, selects: [...ui.page.querySelectorAll('select')] };
}

it('modèle, effort, mode : la valeur de l\'agent, un choix part par onSet ; une valeur inconnue est gardée', async () => {
  const { selects, calls } = await shown();
  expect(selects.map((s) => s.value)).toEqual(['opus', 'high', 'plan']);
  await type(selects[0], 'sonnet');
  expect(calls).toEqual([{ model: 'sonnet' }]);
  expect((await shown({ view: vibeView({ agent: { model: 'neuf', effort: '', mode: '' } }) })).selects.map((s) => s.value)).toEqual(['neuf', '', 'default']);
});

it('la jauge, Tâches et ↻, qui tourne au clic', async () => {
  const { find, page, calls } = await shown();
  expect(find('#context-button').textContent).toContain('45 %');
  await click(find('#context-button'));
  await click(find('button', 'Tâches (2)'));
  const refresh = page.querySelector(`[aria-label="${T.refresh}"]`)!;
  expect(refresh.querySelector('.vc-spin')).toBeNull();
  await click(refresh);
  expect(refresh.querySelector('.vc-spin')).not.toBeNull();
  expect(calls).toEqual(['gauge', 'tasks', 'refresh']);
});

it('Arrêter : pendant un tour seulement', async () => {
  expect((await shown()).page.textContent).not.toContain(T.stop);
  const { find, calls } = await shown({ busy: true });
  await click(find('button', T.stop));
  expect(calls).toEqual([{ interrupt: true }]);
});
