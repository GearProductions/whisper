// @vitest-environment happy-dom
// Spaces (spaces.tsx) : les projets et leurs worktrees dans l'ordre reçu, l'affiché allumé ; ce que chacun attend écrit
// sous son nom, avec son motif ; combien attendent ; clic, menu, + ; réduite, tout reste en infobulle.
import { act, createElement } from 'react';
import { expect, it, vi } from 'vitest';
import type { AgentView } from 'technicals/bridge';
import { click, mount, T } from '../../../tests/fixtures';
import { Spaces } from '../../spaces';

const agent = (id: string, more: Partial<AgentView> = {}): AgentView =>
  ({ id, name: id, color: '#c00', repo: 'gear', title: 'main', branch: `fix/${id}`, activity: 'idle', wait: null, detail: null, parent: null, ...more });
const agents = [
  agent('me'), agent('wt', { title: 'worktree', parent: 'me', activity: 'waiting', wait: 'question', detail: 'Quelle branche ?' }),
  agent('b', { repo: 'autre', activity: 'working' }), agent('c', { repo: 'fini', activity: 'waiting', wait: 'answer', detail: 'Une réponse à lire' }),
];

async function shown(over: object = {}) {
  const on = { onShow: vi.fn(), onMenu: vi.fn(), onAdd: vi.fn(), onOpen: vi.fn() };
  const ui = await mount(createElement(Spaces, { agents, shown: 'me', open: true, t: T, ...on, ...over }));
  const spaces = () => [...ui.page.querySelectorAll<HTMLElement>('.vc-space')];
  return { ...ui, on, spaces };
}

it('l\'ordre reçu ; un projet : son nom et sa branche ; un worktree : sa branche, en retrait ; l\'affiché allumé', async () => {
  const { spaces } = await shown();
  expect(spaces().map((s) => s.querySelector('b')?.textContent ?? null)).toEqual(['gear', null, 'autre', 'fini']);
  expect(spaces().map((s) => s.querySelector('.vc-space-branch')?.textContent)).toEqual(['fix/me', 'fix/wt', 'fix/b', 'fix/c']);
  expect(spaces().map((s) => 'child' in s.dataset)).toEqual([false, true, false, false]);
  expect(spaces().map((s) => 'here' in s.dataset)).toEqual([true, false, false, false]);
});

it('ce que chacun attend s\'écrit sous son nom, avec son motif ; au travail, ou au repos avec ses tâches', async () => {
  const { spaces } = await shown({ agents: [...agents, agent('t', { repo: 'x', tasks: 2 })] });
  expect(spaces().map((s) => [s.dataset.wait ?? null, s.querySelector('.vc-space-state')?.textContent ?? null])).toEqual([
    [null, null], ['question', 'Quelle branche ?'], [null, 'travaille'], ['answer', 'Une réponse à lire'], [null, 'surveille 2 tâches de fond'],
  ]);
  expect(spaces().map((s) => s.querySelectorAll('.vc-space-mark').length)).toEqual([0, 1, 0, 1, 0]);
});

it('combien attendent, un clic mène au prochain ; personne : rien', async () => {
  const { on, find } = await shown();
  expect(find('.vc-spaces-wait').textContent).toBe('2 t\'attendent');
  await click(find('.vc-spaces-wait'));
  expect(on.onShow).toHaveBeenCalledWith('wt');
  expect((await shown({ agents: [agents[0]] })).page.querySelector('.vc-spaces-wait')).toBeNull();
});

it('clic : le montrer ; ⋯ ou clic droit : son menu ; + : nouvel agent', async () => {
  const { on, find, spaces } = await shown();
  await click(spaces()[2].querySelector('.vc-space-go')!);
  await click(spaces()[1].querySelector('.vc-space-menu')!);
  const menu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
  await act(async () => { spaces()[2].dispatchEvent(menu); });
  await click(find('.vc-spaces-add'));
  expect(on.onShow.mock.calls).toEqual([['b']]);
  expect(on.onMenu.mock.calls).toEqual([['wt'], ['b']]);
  expect(on.onAdd).toHaveBeenCalledOnce();
  expect(menu.defaultPrevented).toBe(true);
});

it('réduite : l\'infobulle dit où, l\'état et la phrase ; un clic la rouvre', async () => {
  const { on, page, find, spaces } = await shown({ open: false });
  expect(page.querySelector('.vc-spaces-wait')).toBeNull();
  expect(spaces()[1].querySelector<HTMLElement>('.vc-space-go')!.title).toBe('gear · fix/wt (worktree) — t\'attend\nQuelle branche ?');
  await click(find(`[aria-label="${T.spacesUnfold}"]`));
  expect(on.onOpen).toHaveBeenCalledWith(true);
});
