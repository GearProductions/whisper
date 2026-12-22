// @vitest-environment happy-dom
// ProcessesView (processes-view.tsx) : Préparer le projet montré si le fichier a un
// setup, grisé pendant une recette, son dernier échec dessous ; Lancer, Arrêter, Relancer en icônes.
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { T, vibeView } from '../../../tests/fixtures';
import type { VibeRecipe, VibeView } from 'technicals/bridge';
import { ProcessesView } from '../../processes-view';

const page = document.createElement('div');
const root = createRoot(page);
const render = (el: ReturnType<typeof createElement>) => act(() => { root.render(el); });
const setupButton = () => [...page.querySelectorAll('button')].find((b) => b.textContent === 'Préparer le projet');

it('Préparer le projet : montré si setup, grisé pendant une recette, le dernier échec dessous', async () => {
  const process = vi.fn();
  const procs = (v: Partial<VibeView>) => render(createElement(ProcessesView, { view: vibeView(v), t: T, act: { process } }));

  await procs({});
  expect(setupButton()).toBeUndefined();

  await procs({ setup: true });
  await act(() => { setupButton()!.click(); });
  expect(process).toHaveBeenCalledWith('setup');

  const recipe = (r: Partial<VibeRecipe>): VibeRecipe => ({ op: 'setup', running: false, last: null, ...r });
  await procs({ setup: true, recipe: recipe({ op: 'create', running: true }) });
  expect(setupButton()!.disabled).toBe(true);

  await procs({ setup: true, recipe: recipe({ last: { ok: false, line: 'yarn: introuvable', time: 1 } }) });
  expect(setupButton()!.disabled).toBe(false);
  expect(page.querySelector('[data-state="ko"]')?.textContent).toContain('yarn: introuvable');

  await procs({ setup: true, recipe: recipe({ last: { ok: true, line: 'fait', time: 1 } }) });
  expect(page.querySelector('[data-state="ko"]')).toBeNull();
});

it('Lancer, Arrêter, Relancer : des icônes, libellé en infobulle et aria-label, même état grisé, même action', async () => {
  const process = vi.fn();
  const p = { name: 'web', run: 'yarn dev', status: 'running', since: 1, exit: null, log: '' } as const;
  await render(createElement(ProcessesView, { view: vibeView({ processes: [p] }), t: T, act: { process } }));
  const icons = [...page.querySelectorAll<HTMLButtonElement>('.vc-proc .vc-icon')];
  expect(icons.map((b) => [b.title, b.getAttribute('aria-label'), b.disabled, b.textContent, !!b.querySelector('svg')])).toEqual([
    ['Lancer', 'Lancer', true, '', true], ['Arrêter', 'Arrêter', false, '', true], ['Relancer', 'Relancer', false, '', true]]);
  await act(() => { icons[1].click(); });
  expect(process).toHaveBeenCalledWith('stop', 0);
});
