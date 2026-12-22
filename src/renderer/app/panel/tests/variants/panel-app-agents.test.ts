// @vitest-environment happy-dom
// PanelApp (panel-app.tsx), les agents : les espaces d'après onAgents (clic, clic droit, Ctrl+B), le bip quand agents:state
// porte beep (réglage Bip), les raccourcis (Ctrl+K, Ctrl+Tab, Ctrl+N, Ctrl+J : le suivant qui attend), les mouvements de la palette, l'accueil sans agent,
// l'historique dans la colonne, ⚙ Réglages (la page, ses réglages, ses commandes, ses micros).
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import type { AgentView, ConvApi } from 'technicals/bridge';
import { PanelApp } from '../../panel-app';
import { threadOf, vibeView } from '../fixtures';

const beeps: number[] = [];
vi.mock('technicals/audio', async (orig) => ({ ...(await orig<typeof import('technicals/audio')>()), beep: (f: number) => { beeps.push(f); } }));

const on: Record<string, (v: unknown) => void> = {};
const calls: string[] = [];
let shown = {};   // la page des réglages que le principal rend
let config: { sound?: boolean } = { sound: false };
const conv = new Proxy({}, {
  get: (_, k: string) => (...args: unknown[]) => {
    if (k.startsWith('on')) { on[k] = args[0] as (v: unknown) => void; return undefined; }
    calls.push(`${k}${args.length ? `:${args.map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(',')}` : ''}`);
    return k === 'history' ? Promise.resolve([{ sessionId: 's1', title: 'Hier', lastModified: 0, current: false }])
      : k === 'getConfig' ? Promise.resolve(config) : k === 'settings' ? Promise.resolve(shown) : Promise.resolve(null);
  },
}) as unknown as ConvApi;

const agent = (id: string, name: string): AgentView => ({ id, name, color: '#4ea1ff', repo: 'whisper', title: 'main', branch: 'master', activity: 'idle', wait: null, detail: null, parent: null });
const A = agent('a1', 'alpha'), B = agent('a2', 'beta');
const page = document.body.appendChild(document.createElement('div'));
await act(() => { createRoot(page).render(createElement(PanelApp, { conv })); });
const push = (shown: string | null, agents: AgentView[], beep?: true) => act(async () => { on.onAgents({ agents, shown, ...(beep ? { beep } : {}) }); });
const key = (init: KeyboardEventInit) => act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })); });
const vibeUp = () => act(() => { on.onThread(threadOf()); on.onVibe(vibeView()); });

it('onAgents : l\'agent affiché, allumé parmi les espaces ; l\'accueil seulement sans agent', async () => {
  await vibeUp();
  await push('a1', [A, B]);
  expect(page.querySelector('.vc-space[data-here]')?.textContent).toContain('whisper');
  expect(page.querySelector('.vc-noagent')).toBeNull();
  await push(null, []);
  expect(page.querySelector('.vc-noagent')).not.toBeNull();
  await push('a1', [A, B]);
  expect(page.querySelector('.vc-noagent')).toBeNull();
});

it('Ctrl+K ouvre la palette ; Entrée sur un agent l\'affiche et ferme la palette ; Ctrl+N ajoute ; Ctrl+Tab revient à l\'agent d\'avant', async () => {
  calls.length = 0;
  await push('a2', [A, B]);
  await push('a1', [A, B]);
  await key({ key: 'k', ctrlKey: true });
  const input = page.querySelector<HTMLInputElement>('.vc-pal-input')!;
  expect(input).not.toBeNull();
  await act(() => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    set.call(input, 'beta');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(() => { input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
  expect(calls).toEqual(['showAgent:a2']);
  expect(page.querySelector('.vc-pal')).toBeNull();
  calls.length = 0;
  await key({ key: 'n', ctrlKey: true });
  await key({ key: 'Tab', ctrlKey: true });
  expect(calls).toEqual(['addAgent', 'showAgent:a2']);
});

it('la palette : ajouter un agent, montrer un bloc, lancer une opération, écrire une commande', async () => {
  const pick = async (label: string) => {
    await key({ key: 'k', ctrlKey: true });
    await act(() => { [...page.querySelectorAll<HTMLElement>('.vc-pal-row')].find((r) => r.textContent?.includes(label))!.click(); });
  };
  const tab = () => page.querySelector('[role="tab"][aria-selected="true"]')?.textContent;
  calls.length = 0;
  await pick('Nouvel agent');
  expect(tab()).toBe('Note');
  await pick('Branches');
  expect(tab()).toBe('Branches');
  await pick('Pull');
  await pick('Revue');
  expect(calls).toEqual(['addAgent', 'vibeRun:pull,{}']);
  expect(page.querySelector<HTMLTextAreaElement>('#message')!.value).toBe('/vibecoder:revue ');
});

it('Ctrl+Maj+B montre les branches ; Ctrl+n, le n-ième bloc', async () => {
  const tab = () => page.querySelector('[role="tab"][aria-selected="true"]')?.textContent;
  await key({ key: '1', code: 'Digit1', ctrlKey: true });
  expect(tab()).toBe('Note');
  await key({ key: 'B', ctrlKey: true, shiftKey: true });
  expect(tab()).toBe('Branches');
  await key({ key: '2', code: 'Digit2', ctrlKey: true });
  expect(tab()).toBe('Artefacts');
});

it('les espaces : même ordre quel que soit l\'affiché ; clic : l\'afficher ; clic droit : son menu ; Ctrl+B les réduit, et ça reste', async () => {
  calls.length = 0;
  const robots = () => [...page.querySelectorAll<HTMLElement>('.vc-space-go')];
  await push('a1', [A, B]);
  const order = () => robots().map((r) => r.getAttribute('aria-current'));
  expect(order()).toEqual(['true', null]);
  await push('a2', [A, B]);
  expect(order()).toEqual([null, 'true']);
  await act(() => { robots()[0].click(); });
  await act(() => { robots()[0].dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); });
  expect(calls).toEqual(['showAgent:a1', 'agentMenu:a1']);
  const open = () => page.querySelector('.vc-spaces')!.hasAttribute('data-open');
  expect(open()).toBe(true);
  await key({ key: 'b', ctrlKey: true });
  expect([open(), localStorage.getItem('spaces')]).toEqual([false, 'folded']);
  await key({ key: 'b', ctrlKey: true });
  expect([open(), localStorage.getItem('spaces')]).toEqual([true, 'open']);
  await push('a1', [A, B]);
});

it('Ctrl+J : montre l\'agent suivant qui attend (conv.showAgent), en boucle ; personne n\'attend : rien', async () => {
  const C = agent('a3', 'gamma');
  const waiting = (x: AgentView): AgentView => ({ ...x, activity: 'waiting' });
  calls.length = 0;
  await push('a1', [A, B, C]);
  await key({ key: 'j', ctrlKey: true });
  expect(calls).toEqual([]);
  await push('a2', [waiting(A), B, waiting(C)]);
  await key({ key: 'j', ctrlKey: true });
  await push('a3', [waiting(A), B, waiting(C)]);
  await key({ key: 'J', ctrlKey: true });
  expect(calls).toEqual(['showAgent:a3', 'showAgent:a1']);
  await push('a1', [A, B]);
});

it('le bip : quand agents:state porte beep et que le réglage Bip est actif, une fois par message ; sinon rien', async () => {
  beeps.length = 0;
  config = { sound: true };
  await push('a1', [A, B]);
  await push('a1', [A, { ...B, activity: 'waiting' }]);
  expect(beeps).toEqual([]);
  await push('a1', [A, { ...B, activity: 'waiting' }], true);
  expect(beeps).toEqual([660]);
  config = { sound: false };
  await push('a1', [A, { ...B, activity: 'waiting' }], true);
  expect(beeps).toEqual([660]);
  config = { sound: false };
  await push('a1', [A, B]);
});

it('🕘 : l\'historique à la place du fil ; choisir une conversation l\'ouvre et ferme l\'historique', async () => {
  calls.length = 0;
  await act(() => { page.querySelector<HTMLElement>('.vc-history')!.click(); });
  expect(calls).toEqual(['history']);
  const session = page.querySelector<HTMLElement>('.session')!;
  expect(session.textContent).toContain('Hier');
  await act(() => { session.click(); });
  expect(calls).toEqual(['history', 'open:s1']);
  expect(page.querySelector('.session')).toBeNull();
});

it('⚙ Réglages : la page s\'ouvre (relue, micros énumérés) ; un réglage ou une commande par conv.settings(op), la page rendue remplace l\'affichée ; un micro par setDevice', async () => {
  const page1 = (lang: string) => ({ categories: [{ id: 'dictation', items: [
    { kind: 'choice', key: 'lang', value: lang, choices: [['fr', 'Français'], ['en', 'English']] },
    { kind: 'mic', value: '' },
    { kind: 'run', key: 'whisperDir', disabled: false },
  ] }] });
  shown = page1('fr');
  calls.length = 0;
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { enumerateDevices: async () => [{ kind: 'audioinput', deviceId: 'm1', label: 'Micro' }] } });
  await act(async () => { page.querySelector<HTMLButtonElement>('.vc-top [aria-label="Réglages"]')!.click(); });
  expect(calls).toEqual(['settings:null']);
  const select = (i: number) => page.querySelectorAll<HTMLSelectElement>('.vc-set select')[i];
  const change = (el: HTMLSelectElement, v: string) => act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(el, v);
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect([...select(1).options].map((o) => o.value)).toEqual(['', 'm1']);
  shown = page1('en');
  await change(select(0), 'en');
  expect(calls).toEqual(['settings:null', 'settings:{"set":"lang","value":"en"}']);
  expect(select(0).value).toBe('en');
  await act(async () => { page.querySelector<HTMLButtonElement>('.vc-set-run')!.click(); });
  expect(calls[2]).toBe('settings:{"run":"whisperDir"}');
  await change(select(1), 'm1');
  expect(calls.slice(3)).toEqual(['setDevice:m1,Micro', 'settings:null']);
  await act(async () => { page.querySelector<HTMLButtonElement>('.vc-set-close')!.click(); });
  expect(page.querySelector('.vc-set')).toBeNull();
});

it('l\'agent montre l\'interface : le bloc du contrôle s\'ouvre, puis les réglages ; changer d\'agent ferme le guide', async () => {
  const tab = () => page.querySelector('[role="tab"][aria-selected="true"]')?.textContent;
  await push('a1', [A, B]);
  await vibeUp();
  shown = { categories: [{ id: 'speech', items: [] }] };
  await act(async () => { on.onGuide([{ target: 'branches.pull', text: 'Ici.' }, { target: 'settings.speech', text: 'Et là.' }]); });
  expect(tab()).toBe('Branches');
  expect(page.querySelector('.vc-guide-bubble')?.textContent).toContain('Ici.');
  await act(async () => { page.querySelector<HTMLElement>('.vc-guide-bubble [data-tone="accent"]')!.click(); });
  expect(page.querySelector('.vc-set')).not.toBeNull();
  await push('a2', [A, B]);
  expect(page.querySelector('.vc-guide')).toBeNull();
  await act(async () => { page.querySelector<HTMLElement>('.vc-set-close')!.click(); });
  await push('a1', [A, B]);
});
