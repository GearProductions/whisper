// @vitest-environment happy-dom
// VibeCoder : l'en-tête, ce qui ne va pas (relevé, disposition), la conversation masquée puis rendue, Ctrl+1…9,
// un panneau qui apparaît, un bloc qui plante.
import { createElement, type ComponentProps, type ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import { createKept } from 'core/vibecoder';
import type { VibeView } from 'technicals/bridge';
import { click, mount, press, T, threadOf, vibeView } from '../../../tests/fixtures';
import type { VibeActs } from '../../acts';
import { VibeCoder, type Reveal } from '../../vibe-coder';

async function shown(view: Partial<VibeView> = {}, over: Partial<ComponentProps<typeof VibeCoder>> = {}) {
  const act = new Proxy({} as Record<string, ReturnType<typeof vi.fn>>, { get: (o, k: string) => (o[k] ??= vi.fn()) });
  const reveal: { current: Reveal | null } = { current: null };
  const onConvOpen = vi.fn();
  const kept = createKept();
  const node = (v: Partial<VibeView>, more: Partial<ComponentProps<typeof VibeCoder>> = {}) => createElement(VibeCoder, {
    view: vibeView(v), thread: threadOf(), act: act as unknown as VibeActs, code: null, kept, reveal, tasks: 'les tâches',
    convOpen: true, onConvOpen, historyOpen: false, onHistory: () => {}, contextOpen: false, onGauge: () => {}, onSearch: () => {}, onSettings: () => {},
    children: 'le fil', ...over, ...more,
  });
  const ui = await mount(node(view));
  const visible = () => [...ui.page.querySelectorAll('.vc-pane:not([data-hidden])')].map((s) => s.getAttribute('data-block')).sort();
  return { ...ui, act, reveal, onConvOpen, visible, again: (v: Partial<VibeView>, more = {}) => ui.render(node(v, more)) };
}

it('l\'en-tête : la branche, ce qu\'il y a à récupérer et à pousser ; un clic montre le bloc Branches ; sans dépôt, rien', async () => {
  const { again, find, visible } = await shown();
  await click(find('.vc-branch', 'feat/x'));
  expect(visible()).toEqual(['branches', 'conversation']);
  expect(find('.vc-branch').getAttribute('aria-pressed')).toBe('true');
  expect(find('.vc-branch').textContent).toBe('feat/x');
  await again({ sync: { behind: 2, ahead: 1, baseAhead: 3 } });
  expect(find('.vc-branch').textContent).toBe('feat/x↓2↑1');
  expect(find('.vc-branch').title).toMatch(/2 commits à récupérer\n1 commit à pousser\norigin\/master a avancé de 3 commits/);
  expect((await shown({ repo: null })).page.querySelector('.vc-branch')).toBeNull();
});

it('le mode développement : recharger la page, ou redémarrer ; sinon rien', async () => {
  const { page, act, find, again } = await shown({ dev: 'reload' });
  await click(find('.vc-dev'));
  await again({ dev: 'restart' });
  await click(find('.vc-dev'));
  expect(act.set.mock.calls).toEqual([[{ reloadUi: true }], [{ restartApp: true }]]);
  await again({});
  expect(page.querySelector('.vc-dev')).toBeNull();
});

it('un relevé ou une disposition en erreur : une ligne ; le fichier de la disposition s\'ouvre', async () => {
  const { page, act, find } = await shown({ error: 'git absent', layoutError: 'layout: unknown block "x"' });
  expect(find('.vc-alerts').textContent).toMatch(/git absent.*unknown block "x"/);
  await click(find('button', T.layoutOpen));
  expect(act.open).toHaveBeenCalledWith('layout');
  expect(page.querySelectorAll('.vc-strip')).toHaveLength(2);
});

it('la conversation masquée : son groupe disparaît ; montrer un de ses blocs la rend', async () => {
  const { page, visible, reveal, onConvOpen, again } = await shown();
  await click(page.querySelector(`[aria-label="${T.convHide}"]`)!);
  expect(onConvOpen.mock.calls).toEqual([[false]]);
  await again({}, { convOpen: false });
  expect(visible()).toEqual(['note']);
  reveal.current!('tasks');
  expect(onConvOpen).toHaveBeenLastCalledWith(true);
});

it('Ctrl+2 : le deuxième bloc de la disposition ; un rang vide ne fait rien', async () => {
  const { visible } = await shown();
  await press(document, '2', { code: 'Digit2', ctrlKey: true });
  expect(visible()).toEqual(['artifacts', 'conversation']);
  await press(document, '9', { code: 'Digit9', ctrlKey: true });
  expect(visible()).toEqual(['artifacts', 'conversation']);
});

it('un panneau qui apparaît devient l\'actif de son groupe, rien n\'est enregistré ; au premier relevé, non', async () => {
  const panel = (name: string) => ({ name, title: name, url: 'about:blank' });
  const { act, visible, again, find } = await shown({ panels: [panel('un')] });
  expect(visible()).toEqual(['conversation', 'note']);
  await again({ panels: [panel('un'), panel('deux')] });
  expect(visible()).toEqual(['conversation', 'panel:deux']);
  await click(find('.vc-tab', 'Note'));
  await again({ panels: [panel('un'), panel('deux')], time: 1 });
  expect(visible()).toEqual(['conversation', 'note']);
  expect(act.set).not.toHaveBeenCalled();
});

it('Tâches et Processus comptent ce qui tourne ; la barre d\'état y mène, puis revient', async () => {
  const task = { id: 't', status: 'running' } as never;
  const { find, visible } = await shown({}, { thread: threadOf({ tasks: [task] }) });
  expect(find('.vc-tab', 'Tâches').textContent).toBe('Tâches (1)');
  const status = () => find('.vc-status button', 'Tâches (1)');
  await click(status());
  expect(visible()).toEqual(['note', 'tasks']);
  await click(status());
  expect(visible()).toEqual(['conversation', 'note']);
});

it('un bloc qui plante : son message et Réessayer, le reste tient', async () => {
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
  let broken = true;
  const Bad = (): ReactNode => { if (broken) throw new Error('x'); return 'réparé'; };
  const { page, find } = await shown({}, { children: createElement(Bad) });
  expect(page.querySelector('[data-block="conversation"]')?.textContent).toContain(T.broken);
  expect(page.querySelector('[data-block="note"]')?.textContent).toContain('Pas encore de note');
  broken = false;
  await click(find('button', T.retry));
  expect(page.querySelector('[data-block="conversation"]')?.textContent).toBe('réparé');
  quiet.mockRestore();
});
