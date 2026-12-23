// @vitest-environment happy-dom
// FullText : un texte coupé s'ouvre dans une bulle au survol, un texte entier non ; ni quand l'infobulle du système le dit
// déjà ; un clic, une touche ou un défilement la ferme ; quitter le texte aussi.
import { act, createElement } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mount } from '../../../tests/fixtures';
import { FullText } from '../../full-text';

// happy-dom ne met rien en page : chaque texte a la largeur qu'on lui donne.
const line = (text: string, wide: number, { clamp, title }: { clamp?: boolean; title?: string } = {}) => {
  const el = document.body.appendChild(document.createElement('p'));
  el.className = 'essai'; el.textContent = text;
  el.style.cssText = clamp ? 'overflow: hidden' : 'overflow: hidden; text-overflow: ellipsis';
  el.dataset.clamp = clamp ? '2' : '';
  if (title) el.title = title;
  for (const [k, v] of Object.entries(clamp ? { scrollHeight: wide, clientHeight: 100, scrollWidth: 9, clientWidth: 9 } : { scrollWidth: wide, clientWidth: 100, scrollHeight: 9, clientHeight: 9 })) Object.defineProperty(el, k, { value: v });
  el.getBoundingClientRect = () => ({ x: 10, y: 10, width: 100, height: 20 }) as DOMRect;
  return el;
};
// Il ne connaît pas non plus -webkit-line-clamp.
beforeEach(() => {
  vi.useFakeTimers();
  const real = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((el) => {
    const s = real(el), read = s.getPropertyValue.bind(s);
    s.getPropertyValue = (name) => (name === '-webkit-line-clamp' ? (el as HTMLElement).dataset.clamp ?? '' : read(name));
    return s;
  });
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); document.querySelectorAll('.essai').forEach((e) => e.remove()); });

const tip = () => document.querySelector('.vc-full')?.textContent ?? null;
const over = (el: Element) => act(async () => { el.dispatchEvent(new PointerEvent('pointerover', { bubbles: true })); vi.advanceTimersByTime(1000); });

it('coupé en largeur ou en hauteur : le texte entier ; pas coupé : rien', async () => {
  await mount(createElement(FullText));
  await over(line('Une description très longue', 300));
  expect(tip()).toBe('Une description très longue');
  await over(line('Court', 80));
  expect(tip()).toBeNull();
  await over(line('Deux lignes et la suite', 300, { clamp: true }));
  expect(tip()).toBe('Deux lignes et la suite');
});

it('l\'infobulle du système dit déjà tout : rien ; elle dit autre chose : la bulle', async () => {
  await mount(createElement(FullText));
  await over(line('docs/a.md', 300, { title: 'Ouvrir docs/a.md' }));
  expect(tip()).toBeNull();
  await over(line('docs/b.md', 300, { title: 'Ouvrir' }));
  expect(tip()).toBe('docs/b.md');
});

it.each(['pointerdown', 'keydown', 'scroll', 'wheel'])('%s : la bulle se ferme', async (name) => {
  await mount(createElement(FullText));
  const el = line('Une description très longue', 300);
  await over(el);
  await act(async () => { el.dispatchEvent(new Event(name, { bubbles: true })); });
  expect(tip()).toBeNull();
});
