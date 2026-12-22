// @vitest-environment happy-dom
// BranchesView : la branche du dossier et son état, changer de branche, en créer une (ici, en worktree, d'un départ),
// rebaser sur, la recherche ; un worktree reste sur sa branche ; le résultat d'une opération.
import { createElement } from 'react';
import { expect, it } from 'vitest';
import { click, mount, T, type, vibeView } from '../../../tests/fixtures';
import type { VibeOpArgs, VibeView } from 'technicals/bridge';
import { BranchesView } from '../../branches-view';

async function shown(over: Partial<VibeView> = {}, done = true) {
  const runs: [string, VibeOpArgs?][] = [];
  const ui = await mount(createElement(BranchesView, { view: vibeView(over), t: T, act: { run: async (...a) => { runs.push(a); return done; } } }));
  const rows = () => [...ui.page.querySelectorAll('.vc-br-list li button')].map((b) => b.textContent);
  return { ...ui, runs, rows, button: (text: string) => ui.find<HTMLButtonElement>('button', text) };
}

it('l\'état de la branche : à récupérer, à pousser, la base qui a avancé ; sans branche distante ; à jour', async () => {
  const state = async (sync: VibeView['sync']) => (await shown({ sync })).find('.vc-br-here').textContent;
  expect(await state({ behind: 2, ahead: 1, baseAhead: 3 })).toMatch(/feat\/x.*2 commits.*1 commit.*origin\/master.*3 commits/);
  expect(await state({ behind: 0, ahead: 0, baseAhead: 0 })).toContain('à jour');
  expect(await state(null)).toBe('feat/x');
});

it('les branches locales : celle du dossier marquée et pas cliquable, une autre → switch-branch', async () => {
  const { find, runs, button } = await shown();
  expect(find('li[aria-current]').textContent).toContain('feat/x');
  expect(button('feat/x').disabled).toBe(true);
  await click(button('fix/y'));
  expect(runs).toEqual([['switch-branch', { branch: 'fix/y' }]]);
});

it('créer une branche : grisé sans nom ; ici, ou dans un worktree d\'un départ choisi', async () => {
  const { page, runs, button } = await shown();
  const name = page.querySelector<HTMLInputElement>('.vc-br-new input')!;
  expect(button('Créer ici').disabled).toBe(true);
  await type(name, ' feat/z ');
  await click(button('Créer ici'));
  await type(name, 'feat/w');
  await type(page.querySelector<HTMLSelectElement>('.vc-br-new select')!, 'fix/y');
  await click(button('Nouveau worktree'));
  expect(runs).toEqual([['new-here', { branch: 'feat/z' }], ['new-worktree', { branch: 'feat/w', start: 'fix/y' }]]);
});

it('créer refusé : le nom tapé revient ; créé, le champ se vide', async () => {
  for (const [done, left] of [[false, 'feat/z'], [true, '']] as const) {
    const { page, button } = await shown({}, done);
    const name = page.querySelector<HTMLInputElement>('.vc-br-new input')!;
    await type(name, 'feat/z');
    await click(button('Créer ici'));
    expect(name.value).toBe(left);
  }
});

it('rebaser sur la base, ou sur une branche choisie ; pas de Rebase sur la branche de base', async () => {
  const { page, runs, button } = await shown();
  await click(button('Rebase'));
  await type(page.querySelector<HTMLSelectElement>('.vc-br-tools select')!, 'fix/y');
  await click(button('Rebase'));
  expect(runs).toEqual([['rebase', {}], ['rebase', { onto: 'fix/y' }]]);
  expect((await shown({ repo: { branch: 'master', base: 'master', changed: 0 } })).find('.vc-br-tools').textContent).not.toContain('Rebase');
});

it('la recherche filtre la liste', async () => {
  const { page, rows } = await shown();
  await type(page.querySelector<HTMLInputElement>('input[type="search"]')!, 'FIX');
  expect(rows()).toEqual(['fix/y']);
  await type(page.querySelector<HTMLInputElement>('input[type="search"]')!, 'zz');
  expect(page.querySelector('.vc-br-list')).toBeNull();
});

it('un worktree : ni liste ni création, il se retire', async () => {
  const { page, runs, button } = await shown({ child: true });
  expect(page.querySelector('.vc-br-new, .vc-br-list')).toBeNull();
  await click(button('Retirer le worktree'));
  expect(runs).toEqual([['remove-worktree']]);
});

it('une opération qui tourne grise les autres ; son échec s\'affiche', async () => {
  const running = await shown({ ops: { fetch: { running: true, last: null } } });
  expect(running.button('Rebase').disabled && running.button('fix/y').disabled).toBe(true);
  const last = { ok: false, line: 'conflit dans a.ts', detail: '', time: 1 };
  expect((await shown({ ops: { rebase: { running: false, last } } })).find('[data-state="ko"]').textContent).toContain('conflit dans a.ts');
});

it('Pull et Pousser : grisés sans rien à faire, mis en avant quand il y a de quoi, possibles sans relevé', async () => {
  const both = async (sync: VibeView['sync']) => {
    const { button } = await shown({ sync });
    return ['Pull', 'Pousser'].map((l) => [button(l).disabled, button(l).dataset.tone]);
  };
  expect(await both({ behind: 0, ahead: 0, baseAhead: 0 })).toEqual([[true, 'plain'], [true, 'plain']]);
  expect(await both({ behind: 2, ahead: 1, baseAhead: 0 })).toEqual([[false, 'accent'], [false, 'accent']]);
  expect(await both({ behind: 0, ahead: null, baseAhead: 0 })).toEqual([[true, 'plain'], [false, 'plain']]);
  expect(await both(null)).toEqual([[false, 'plain'], [false, 'plain']]);
  const { runs, button } = await shown({ sync: { behind: 1, ahead: 0, baseAhead: 0 } });
  await click(button('Pull'));
  expect(runs).toEqual([['pull']]);
});
