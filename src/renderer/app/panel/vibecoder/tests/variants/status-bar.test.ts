// @vitest-environment happy-dom
// StatusBar : modèle, effort et mode de l'agent, leur nom, la jauge, Arrêter pendant un tour.
import { createElement, type ComponentProps } from 'react';
import { expect, it } from 'vitest';
import { click, mount, T, threadOf, type, vibeView } from '../../../tests/fixtures';
import { StatusBar } from '../../status-bar';

async function shown(over: Partial<ComponentProps<typeof StatusBar>> = {}) {
  const calls: unknown[] = [];
  const say = (name: string) => () => { calls.push(name); };
  const ui = await mount(createElement(StatusBar, {
    view: vibeView({ agent: { model: 'opus', effort: 'high', mode: 'plan' } }), thread: threadOf({ context: { used: 90, max: 200 } }), t: T, busy: false,
    contextOpen: false,
    onSet: (p) => calls.push(p), onGauge: say('gauge'), ...over,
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

it('un réglage par défaut garde son nom dans une barre étroite ; chaque liste dit ce qu\'elle règle', async () => {
  const { page, selects } = await shown({ view: vibeView({ agent: { model: 'opus', effort: '', mode: 'plan' } }) });
  expect([...page.querySelectorAll('.vc-choice')].map((c) => c.hasAttribute('data-set'))).toEqual([true, false, true]);
  expect(selects.map((s) => s.getAttribute('aria-label'))).toEqual([T.model, T.effort, T.mode]);
});

it('la jauge : sa part, le détail au clic', async () => {
  const { find, calls } = await shown();
  expect(find('#context-button').textContent).toContain('45 %');
  await click(find('#context-button'));
  expect(calls).toEqual(['gauge']);
});

it('Arrêter : pendant un tour seulement', async () => {
  expect((await shown()).page.textContent).not.toContain(T.stop);
  const { find, calls } = await shown({ busy: true });
  await click(find('button', T.stop));
  expect(calls).toEqual([{ interrupt: true }]);
});
