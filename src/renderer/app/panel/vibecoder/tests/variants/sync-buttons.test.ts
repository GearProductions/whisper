// @vitest-environment happy-dom
// SyncButtons : Pull, Rebase, Pousser d'après le relevé (grisés sans rien à faire), la pastille de Rebase quand la base a
// avancé, le choix d'une branche → { onto }, le dernier échec en infobulle.
import { createElement } from 'react';
import { expect, it } from 'vitest';
import { click, mount, T, type, vibeView } from '../../../tests/fixtures';
import type { VibeView } from 'technicals/bridge';
import { SyncButtons } from '../../sync-buttons';

async function shown(over: Partial<VibeView> = {}) {
  const runs: unknown[] = [];
  const { page } = await mount(createElement(SyncButtons, { view: vibeView(over), t: T, onRun: (...a) => { runs.push(a); } }));
  const button = (label: string) => page.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!;
  return { page, runs, button };
}

it('à jour : Pull et Pousser grisés ; en retard, en avance : actifs ; pas de relevé : actifs', async () => {
  const off = async (sync: VibeView['sync']) => { const { button } = await shown({ sync }); return ['Pull', 'Pousser'].map((l) => button(l).disabled); };
  expect(await off({ behind: 0, ahead: 0, baseAhead: 0 })).toEqual([true, true]);
  expect(await off({ behind: 2, ahead: 1, baseAhead: 0 })).toEqual([false, false]);
  expect(await off(null)).toEqual([false, false]);
});

it('la pastille de Rebase seulement quand la base a avancé', async () => {
  expect((await shown()).page.querySelector('.vc-sync-dot')).toBeNull();
  const { page, button } = await shown({ sync: { behind: 0, ahead: 0, baseAhead: 3 } });
  expect(page.querySelector('.vc-sync-dot')?.textContent).toBe('3');
  expect(button('Rebase').title).toContain('origin/master a avancé de 3 commits');
});

it('Rebase sur la base par défaut, ou sur une branche choisie ; absent sur la branche de base', async () => {
  const { page, runs, button } = await shown();
  const select = page.querySelector('select')!;
  expect([...select.options].map((o) => o.textContent)).toEqual(['origin/master', 'master', 'fix/y']);
  await click(button('Rebase'));
  await type(select, 'fix/y');
  await click(button('Rebase'));
  expect(runs).toEqual([['rebase', {}], ['rebase', { onto: 'fix/y' }]]);
  expect((await shown({ repo: { branch: 'master', base: 'master', changed: 0 } })).button('Rebase')).toBeNull();
});

it('le dernier échec en infobulle ; une opération qui tourne grise tout', async () => {
  const last = { ok: false, line: 'push refusé', detail: '', time: 0 };
  const { button } = await shown({ ops: { push: { running: false, last }, fetch: { running: true, last: null } } });
  expect(button('Pousser').title).toContain('push refusé');
  expect(button('Pousser').hasAttribute('data-ko')).toBe(true);
  expect(button('Rebase').disabled).toBe(true);
});
