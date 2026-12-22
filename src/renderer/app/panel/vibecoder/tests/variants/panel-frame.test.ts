// @vitest-environment happy-dom
// PanelFrame : le bac à sable (scripts seuls), les messages de sa page seule, les réponses par `id`, le thème à son
// départ, l'erreur en une ligne ; rien de proposé sans un geste ; un panneau qui ne répond plus est arrêté.
import { act, createElement } from 'react';
import { expect, it, vi } from 'vitest';
import type { VibePanel } from 'technicals/bridge';
import { click, gesture, mount, T } from '../../../tests/fixtures';
import { PanelFrame } from '../../panel-frame';

async function shown(over: Partial<VibePanel> = {}) {
  const on = {
    onRead: vi.fn(async (source: string) => (source === 'ko' ? Promise.reject(new Error('perdu')) : { ok: true as const, text: `lu ${source}` })),
    onSave: vi.fn(async () => ({ ok: true as const })), onPropose: vi.fn(), onOpen: vi.fn(), onError: vi.fn(),
  };
  const panel = { name: 'mesures', title: 'Mesures', url: 'about:blank', ...over } as VibePanel;
  const ui = await mount(createElement(PanelFrame, { panel, t: T, ...on } as never));
  const frame = ui.page.querySelector('iframe')!;
  const sent: Record<string, unknown>[] = [];
  const inside = { postMessage: (m: Record<string, unknown>) => { sent.push(m); } };
  Object.defineProperty(frame, 'contentWindow', { value: inside });
  const say = (data: unknown, source: unknown = inside) => act(async () => {
    const e = new MessageEvent('message', { data });
    Object.defineProperty(e, 'source', { value: source });
    window.dispatchEvent(e);
  });
  return { ...ui, on, frame, sent, say };
}

it('le bac à sable : les scripts, rien d\'autre ; son titre', async () => {
  const { frame } = await shown();
  expect(frame.getAttribute('sandbox')).toBe('allow-scripts');
  expect(frame.title).toBe('Mesures');
});

it('lire, garder : la réponse porte l\'id de la demande ; un rappel qui échoue répond aussi', async () => {
  const { on, sent, say } = await shown();
  await say({ vibe: 1, id: 7, type: 'read', source: 'note' });
  await say({ vibe: 1, id: 8, type: 'save', text: '{}' });
  await say({ vibe: 1, id: 9, type: 'read', source: 'ko' });
  expect(sent).toEqual([
    { vibe: 1, id: 7, ok: true, text: 'lu note' }, { vibe: 1, id: 8, ok: true }, { vibe: 1, id: 9, ok: false, error: 'Error: perdu' },
  ]);
  expect(on.onSave).toHaveBeenCalledWith('{}');
});

it('proposer après un clic, montrer, dire une erreur ; le thème à `ready`', async () => {
  const { on, frame, sent, say } = await shown();
  const release = gesture(frame);
  await say({ vibe: 1, type: 'propose', text: 'refais' });
  release();
  await say({ vibe: 1, type: 'open', name: 'note' });
  await say({ vibe: 1, type: 'error', message: 'boum' });
  await say({ vibe: 1, type: 'ready' });
  expect([on.onPropose, on.onOpen, on.onError].map((f) => f.mock.calls)).toEqual([[['refais']], [['note']], [['boum']]]);
  expect(sent).toEqual([{ vibe: 1, type: 'theme', theme: expect.stringMatching(/^(dark|light)$/), vars: expect.any(Object) }]);
});

it('un message d\'une autre page, ou mal formé : rien', async () => {
  const { on, sent, say } = await shown();
  await say({ vibe: 1, id: 1, type: 'read', source: 'note' }, window);
  await say({ vibe: 1, type: 'propose', text: 'x' }, null);
  await say({ id: 1, type: 'read', source: 'note' });
  expect(sent).toEqual([]);
  for (const f of Object.values(on)) expect(f).not.toHaveBeenCalled();
});

it('l\'erreur du panneau en une ligne, au-dessus de sa page', async () => {
  const { page } = await shown({ error: 'source inconnue' });
  expect(page.firstElementChild?.textContent).toContain('source inconnue');
  expect((await shown()).page.children).toHaveLength(1);
});

it('proposer sans geste dans le panneau : rien au champ, l\'agent sait pourquoi', async () => {
  const { on, frame, say } = await shown();
  await say({ vibe: 1, type: 'propose', text: 'tout seul' });          // le clavier est ailleurs
  const release = gesture(frame, false);
  await say({ vibe: 1, type: 'propose', text: 'bien après le clic' });
  release();
  expect(on.onPropose).not.toHaveBeenCalled();
  expect(on.onError.mock.calls.map(([m]) => m)).toEqual(Array(2).fill(expect.stringContaining('only after a click')));
});

it('un panneau qui ne répond plus est retiré et l\'agent prévenu ; « Réessayer » le relance', async () => {
  vi.useFakeTimers();
  const pass = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });
  const { page, find, on, sent, say } = await shown();
  for (let i = 0; i < 10; i++) { await pass(3000); await say({ vibe: 1, type: 'pong' }); }
  expect(sent.filter((m) => m.type === 'ping')).toHaveLength(10);
  expect(page.querySelector('iframe')).not.toBeNull();
  await pass(12000);
  expect(page.querySelector('iframe')).not.toBeNull();
  await pass(3000);
  expect(page.querySelector('iframe')).toBeNull();
  expect(on.onError.mock.calls).toEqual([[expect.stringContaining('stopped answering')]]);
  await click(find('button', T.retry));
  expect(page.querySelector('iframe')).not.toBeNull();
  vi.useRealTimers();
});
