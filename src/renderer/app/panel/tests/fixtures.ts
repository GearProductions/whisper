/** fixtures — le décor des tests de la fenêtre : un relevé (vibeView), un fil
 *  (threadOf), une page où monter une vue (mount), taper dans un champ (type).
 *  Aucune vérification. Utilisé par : les tests de app/panel. */
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { t } from 'core/vibecoder';
import { DEFAULT_LAYOUT } from 'shared/layout';
import type { Thread, VibeView } from 'technicals/bridge';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// happy-dom ne les a pas : les variables du thème, la page d'un panneau (jamais chargée).
Element.prototype.computedStyleMap ??= () => new Map() as unknown as StylePropertyMapReadOnly;
(window as unknown as { happyDOM: { settings: Record<string, unknown> } }).happyDOM.settings.handleDisabledFileLoadingAsSuccess = true;

export const T = t('fr');

export const vibeView = (over: Partial<VibeView> = {}): VibeView => ({
  agentId: 'a1', lang: 'fr', agent: { model: '', effort: '', mode: 'default' }, repo: { branch: 'feat/x', base: 'master', changed: 0 },
  error: null, child: false, note: null, branches: ['master', 'feat/x', 'fix/y'], sync: { behind: 0, ahead: 0, baseAhead: 0 }, ops: {},
  processes: [], projectFile: false, setup: false, recipe: null, artifacts: [], artifactsDir: '/art', artifactDirs: [],
  panels: [], layout: DEFAULT_LAYOUT, layoutError: null, dev: null, time: 0, ...over,
});

export const threadOf = (over: Partial<Thread> = {}): Thread =>
  ({ key: 'a1', live: true, name: 'alpha', color: '#fff', title: 'Titre', status: 'idle', messages: [], ...over });

// La vue montée ; `render` la remet à jour, `find` rend le premier élément de `sel` qui contient `text`.
export async function mount(node: ReactNode) {
  const page = document.body.appendChild(document.createElement('div'));
  const root = createRoot(page);
  const render = (n: ReactNode) => act(async () => { root.render(n); });
  await render(node);
  const find = <E extends HTMLElement = HTMLElement>(sel: string, text = '') => {
    const el = [...page.querySelectorAll<E>(sel)].find((x) => x.textContent?.includes(text));
    if (!el) throw new Error(`absent : ${sel} « ${text} »`);
    return el;
  };
  return { page, render, find, unmount: () => act(async () => { root.unmount(); page.remove(); }) };
}

export const click = (el: Element) => act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
// Un clic vient d'être fait dans le panneau `frame` : le clavier est à lui, la fenêtre a vu le geste.
export function gesture(frame: HTMLElement, active = true) {
  Object.defineProperty(navigator, 'userActivation', { value: { isActive: active }, configurable: true });
  Object.defineProperty(document, 'activeElement', { get: () => frame, configurable: true });
  return () => { delete (document as { activeElement?: unknown }).activeElement; };
}
export const press = (el: EventTarget, key: string, init: KeyboardEventInit = {}) =>
  act(async () => { el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })); });

// Taper `value` dans un champ : React ne voit un changement que par le setter natif.
export const type = (el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string) => act(async () => {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, value);
  el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
});
