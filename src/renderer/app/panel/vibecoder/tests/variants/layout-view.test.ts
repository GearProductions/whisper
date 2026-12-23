// @vitest-environment happy-dom
// LayoutView et useLayout : un groupe par bande d'onglets, l'actif, fermer, rouvrir, déplacer, la disposition d'origine,
// une poignée (flèches, glisser) ; la conversation ne se ferme pas ; elle et un panneau restent montés, cachés.
import { act, createElement, useState } from 'react';
import { expect, it } from 'vitest';
import type { BlockId, Layout } from 'shared/layout';
import type { VibePanel } from 'technicals/bridge';
import { click, mount, press, T, vibeView } from '../../../tests/fixtures';
import { LayoutView } from '../../layout-view';
import { useLayout } from '../../use-layout';

const PANEL = { name: 'mesures', title: 'Mesures', url: 'about:blank' } as VibePanel;

// L'écran réduit à sa disposition ; `mounts` : chaque bloc monté ; le relevé suit ce qui est enregistré.
async function shown(first?: Layout, without?: BlockId) {
  const saved: (Layout | null)[] = [];
  const mounts: string[] = [];
  const Block = ({ b }: { b: string }) => { useState(() => mounts.push(b)); return createElement('i', null, `bloc ${b}`); };
  const Screen = () => {
    const l = useLayout(vibeView({ panels: [PANEL], ...(first ? { layout: first } : {}) }), (x) => { saved.push(x); });
    return createElement(LayoutView, {
      tree: l.tree, closed: l.closed, recent: l.recent, t: T, without, tab: (b: BlockId) => ({ label: b }), tools: () => null,
      onPick: l.pick, onShow: l.reveal, onClose: l.close, onMove: l.move, onReset: l.reset, onResize: l.resize, onResized: l.resized,
      children: (b: BlockId) => createElement(Block, { b }),
    });
  };
  const ui = await mount(createElement(Screen));
  const body = ui.page.querySelector<HTMLElement>('.vc-body')!;
  body.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 500, right: 1000, bottom: 500, x: 0, y: 0, toJSON: () => null });
  const strips = () => [...ui.page.querySelectorAll('.vc-strip')].map((s) => [...s.querySelectorAll('.vc-tab')].map((b) => b.textContent));
  const visible = () => [...ui.page.querySelectorAll('.vc-pane:not([data-hidden])')].map((s) => s.getAttribute('data-block')).sort();
  const items = () => [...ui.page.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
  const item = (text: string) => click(items().find((b) => b.textContent === text)!);
  const tab = (b: string) => ui.find('.vc-tab', b);
  const menuOf = async (b: string) => { await act(async () => { tab(b).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); }); };
  return { ...ui, saved, mounts, strips, visible, items, item, tab, menuOf };
}

it('un groupe par bande ; un panneau placé nulle part rejoint les onglets principaux ; un clic change l\'actif', async () => {
  const { strips, visible, tab, saved } = await shown();
  expect(strips()).toEqual([['note', 'artifacts', 'branches', 'panel:mesures'], ['conversation', 'tasks', 'processes']]);
  expect(visible()).toEqual(['conversation', 'note']);
  await click(tab('branches'));
  expect(visible()).toEqual(['branches', 'conversation']);
  expect(tab('branches').getAttribute('aria-selected')).toBe('true');
  expect(saved).toEqual([]);
});

it('la conversation et un panneau déjà montré restent montés, cachés ; déplacés, ils ne sont pas recréés', async () => {
  const { page, mounts, tab, menuOf, item } = await shown();
  await click(tab('panel:mesures'));
  await click(tab('note'));
  await click(tab('tasks'));
  expect(page.querySelector('[data-block="panel:mesures"]')?.hasAttribute('data-hidden')).toBe(true);
  expect(page.querySelector('[data-block="conversation"]')?.hasAttribute('data-hidden')).toBe(true);
  await menuOf('panel:mesures');
  await item(T.tabMove.bottom);
  await click(tab('conversation'));
  expect(mounts.filter((b) => b === 'panel:mesures' || b === 'conversation').sort()).toEqual(['conversation', 'panel:mesures']);
});

it('fermer un onglet, le rouvrir par + ; la conversation ne se ferme pas', async () => {
  const { page, saved, strips, items, item, menuOf } = await shown();
  await menuOf('branches');
  await item(T.close);
  expect(strips()[0]).toEqual(['note', 'artifacts', 'panel:mesures']);
  expect(saved.at(-1)?.hidden).toEqual(['branches']);
  await click(page.querySelector(`[aria-label="${T.tabAdd}"]`)!);
  expect(items().map((b) => b.textContent)).toEqual(['branches', T.tabReset]);
  await item('branches');
  expect(strips()[0]).toContain('branches');
  await menuOf('conversation');
  expect(items().map((b) => b.textContent)).not.toContain(T.close);
});

it('déplacer contre un bord ; la disposition d\'origine rend null', async () => {
  const { page, saved, strips, item, menuOf } = await shown();
  await menuOf('note');
  await item(T.tabMove.left);
  expect(strips()[0]).toEqual(['note']);
  expect(saved.at(-1)?.layout).toMatchObject({ row: [{ tabs: ['note'], size: 35 }, {}] });
  await click(page.querySelector(`[aria-label="${T.tabAdd}"]`)!);
  await item(T.tabReset);
  expect(saved.at(-1)).toBeNull();
  expect(strips()[0][0]).toBe('note');
  expect(strips()).toHaveLength(2);
});

it('la poignée : une flèche, un glisser ; enregistré au lâcher seulement', async () => {
  const { page, saved } = await shown();
  const grip = () => page.querySelector<HTMLElement>('[role="separator"]')!;
  const sizes = () => (saved.at(-1)?.layout as { row: { size: number }[] }).row.map((c) => c.size);
  await press(grip(), 'ArrowLeft');
  expect(saved).toEqual([]);
  await act(async () => { grip().dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowLeft', bubbles: true })); });
  expect(sizes()).toEqual([59.6, 40.4]);
  await act(async () => { grip().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); });
  await act(async () => { window.dispatchEvent(new PointerEvent('pointermove', { clientX: 400 })); });
  expect(saved).toHaveLength(1);
  await act(async () => { window.dispatchEvent(new PointerEvent('pointerup')); });
  expect(sizes()).toEqual([40, 60]);
});

it('la conversation masquée : son groupe entier, toujours montée', async () => {
  const { page, strips, visible } = await shown(undefined, 'conversation');
  expect(strips()).toHaveLength(1);
  expect(visible()).toEqual(['note']);
  expect(page.querySelector('[data-block="conversation"][data-hidden]')).not.toBeNull();
});

it('une bande trop étroite : le côté où des onglets sont cachés est marqué ; la molette la fait défiler', async () => {
  const { page } = await shown();
  const tabs = page.querySelector<HTMLElement>('.vc-tabs')!;
  for (const [k, v] of Object.entries({ scrollWidth: 500, clientWidth: 200 })) Object.defineProperty(tabs, k, { value: v });
  const sides = () => ['data-more-left', 'data-more-right'].map((n) => tabs.hasAttribute(n));
  const at = (left: number) => act(async () => { tabs.scrollLeft = left; tabs.dispatchEvent(new Event('scroll')); });
  await at(0);
  expect(sides()).toEqual([false, true]);
  await act(async () => { tabs.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true })); });
  expect(tabs.scrollLeft).toBe(100);
  await at(100);
  expect(sides()).toEqual([true, true]);
  await at(300);
  expect(sides()).toEqual([true, false]);
});
