// @vitest-environment happy-dom
// Guide : une étape à la fois, ce qui cache le contrôle s'ouvre d'abord ; Suivant ou un clic sur le contrôle avance ;
// Échap ou la fin ferme ; un contrôle absent garde sa bulle ; plusieurs du même id : le dernier.
import { act, createElement } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ui, type GuideStep } from 'shared/guide';
import { click, mount, press, T } from '../../../tests/fixtures';
import { Guide } from '../../guide';

// happy-dom ne met rien en page : chaque contrôle a la place qu'on lui donne.
const control = (id: string, x: number) => {
  const el = document.body.appendChild(document.createElement('button'));
  el.dataset.ui = id;
  const rect = { x, y: 10, width: 40, height: 20 };
  el.getBoundingClientRect = () => rect as DOMRect;
  el.getClientRects = () => [rect] as unknown as DOMRectList;
  return el;
};
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); document.querySelectorAll('body > [data-ui]').forEach((e) => e.remove()); });

async function shown(steps: GuideStep[]) {
  const on = { onReveal: vi.fn(), onClose: vi.fn() };
  const view = await mount(createElement(Guide, { steps, t: T, ...on }));
  const ring = () => view.find('.vc-guide-ring');
  const text = () => view.find('.vc-guide-bubble p').textContent;
  return { ...view, on, ring, text };
}
const pass = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });

it('l\'anneau sur le contrôle, la bulle, Suivant puis Compris', async () => {
  control('branch', 100); control('branches.pull', 300);
  const { on, find, ring, text } = await shown([{ target: 'branch', text: 'Un.' }, { target: 'branches.pull', text: 'Deux.' }]);
  expect(on.onReveal.mock.calls).toEqual([[{ target: 'branch', text: 'Un.' }]]);
  expect([ring().style.left, ring().style.width, text(), find('.vc-guide-bubble span').textContent]).toEqual(['95px', '50px', 'Un.', '1 / 2']);
  await click(find('button', T.guideNext));
  expect(on.onReveal).toHaveBeenLastCalledWith({ target: 'branches.pull', text: 'Deux.' });
  expect([ring().style.left, text()]).toEqual(['295px', 'Deux.']);
  await click(find('button', T.guideDone));
  expect(on.onClose).toHaveBeenCalledOnce();
});

it('un clic sur le contrôle fait son effet, puis avance ; un clic ailleurs, rien', async () => {
  const el = control('branch', 100);
  const pressed = vi.fn();
  el.addEventListener('click', pressed);
  const { text } = await shown([{ target: 'branch', text: 'Un.' }, { target: 'search', text: 'Deux.' }]);
  await click(document.body);
  await pass(300);
  expect(text()).toBe('Un.');
  await click(el);
  await pass(300);
  expect(pressed).toHaveBeenCalledOnce();
  expect(text()).toBe('Deux.');
});

it('le contrôle bouge : l\'anneau suit ; absent : la bulle reste et le dit', async () => {
  const el = control('branch', 100);
  const { page, ring } = await shown([{ target: 'branch', text: 'Un.' }]);
  el.getBoundingClientRect = () => ({ x: 500, y: 10, width: 40, height: 20 }) as DOMRect;
  await pass(200);
  expect(ring().style.left).toBe('495px');
  el.remove();
  await pass(200);
  expect(ring().hasAttribute('data-away')).toBe(true);
  expect(page.textContent).toContain(T.guideAway);
});

it('Échap ferme, sans rien fermer d\'autre ; plusieurs du même id : le dernier', async () => {
  control('conversation.listen', 100); control('conversation.listen', 200);
  const other = vi.fn();
  document.body.addEventListener('keydown', other);
  const { on, ring } = await shown([{ target: 'conversation.listen', text: 'Écouter.' }]);
  expect(ring().style.left).toBe('195px');
  await press(document.body, 'Escape');
  expect(on.onClose).toHaveBeenCalledOnce();
  expect(other).not.toHaveBeenCalled();
});

it('l\'id posé sur un contrôle', () => { expect(ui('note.edit')).toEqual({ 'data-ui': 'note.edit' }); });
