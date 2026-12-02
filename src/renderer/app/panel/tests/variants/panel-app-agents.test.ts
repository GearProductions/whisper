// @vitest-environment happy-dom
// PanelApp (panel-app.tsx), les agents : leurs robots d'après onAgents (clic, clic droit), le bip quand agents:state
// porte beep (réglage Bip), les raccourcis (Ctrl+K, Ctrl+Tab, Ctrl+N, Ctrl+J : le suivant qui attend), les mouvements de la palette, l'accueil sans agent,
// l'historique dans la colonne, ⚙ Réglages (la page, ses réglages, ses commandes, ses micros).
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import type { AgentView, ConvApi } from 'technicals/bridge';
import { PanelApp } from '../../panel-app';

const beeps: number[] = [];
vi.mock('technicals/audio', async (orig) => ({ ...(await orig<typeof import('technicals/audio')>()), beep: (f: number) => { beeps.push(f); } }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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

const agent = (id: string, name: string): AgentView => ({ id, name, color: '#4ea1ff', repo: 'whisper', title: 'main', branch: 'master', step: null, activity: 'idle', detail: null, parent: null });
const A = agent('a1', 'alpha'), B = agent('a2', 'beta');
const page = document.body.appendChild(document.createElement('div'));
await act(() => { createRoot(page).render(createElement(PanelApp, { conv })); });
const push = (shown: string | null, agents: AgentView[], beep?: true) => act(async () => { on.onAgents({ agents, shown, ...(beep ? { beep } : {}) }); });
const key = (init: KeyboardEventInit) => act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })); });
const vibeUp = () => act(() => {
  on.onThread({ key: 'a1', live: true, name: 'alpha', color: '#fff', title: 't', status: 'idle', messages: [] });
  on.onVibe({ lang: 'fr', agentId: 'a1', steps: [], actions: [], runs: [], processes: [], commits: [], agent: {}, time: 0, flow: 'create', repo: { branch: 'master', base: 'master', changed: 0 } });
});

it('onAgents : l\'agent affiché en pastille parmi les robots de VibeCoder ; l\'accueil seulement sans agent', async () => {
  await vibeUp();
  await push('a1', [A, B]);
  expect(page.querySelector('.vc-agent[aria-pressed="true"]')?.textContent).toContain('whisper');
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

it('la palette : « Nouvel agent… » ajoute un agent, « Gérer les branches… » ouvre la vue des branches', async () => {
  calls.length = 0;
  await key({ key: 'k', ctrlKey: true });
  await act(() => { [...page.querySelectorAll<HTMLElement>('.vc-pal-row')].find((r) => r.textContent?.includes('Nouvel agent'))!.click(); });
  expect(calls).toEqual(['addAgent']);
  expect(page.querySelector('.vc-branch')?.getAttribute('aria-pressed')).toBe('false');
  await key({ key: 'k', ctrlKey: true });
  await act(() => { [...page.querySelectorAll<HTMLElement>('.vc-pal-row')].find((r) => r.textContent?.includes('branches'))!.click(); });
  expect(page.querySelector('.vc-branch')?.getAttribute('aria-pressed')).toBe('true');
});

it('les robots : même ordre quel que soit l\'affiché ; clic : l\'afficher (l\'affiché : la palette) ; clic droit : son menu', async () => {
  calls.length = 0;
  const robots = () => [...page.querySelectorAll<HTMLElement>('.vc-agent')];
  await push('a1', [A, B]);
  const order = () => robots().map((r) => r.getAttribute('aria-pressed'));
  expect(order()).toEqual(['true', 'false']);
  await push('a2', [A, B]);
  expect(order()).toEqual(['false', 'true']);
  await act(() => { robots()[0].click(); });
  await act(() => { robots()[0].dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); });
  expect(calls).toEqual(['showAgent:a1', 'agentMenu:a1']);
  await act(() => { robots()[1].click(); });
  expect(page.querySelector('.vc-pal')).not.toBeNull();
  await key({ key: 'Escape' });
  await act(() => { page.querySelector<HTMLElement>('.vc-pal-back')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); });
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
  const session = page.querySelector<HTMLElement>('.vc-history-view .session')!;
  expect(session.textContent).toContain('Hier');
  await act(() => { session.click(); });
  expect(calls).toEqual(['history', 'open:s1']);
  expect(page.querySelector('.vc-history-view')).toBeNull();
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
