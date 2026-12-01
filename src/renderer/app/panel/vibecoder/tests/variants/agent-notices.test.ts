// @vitest-environment happy-dom
// AgentNotices (agent-notices.tsx) : tous les robots dans l'ordre reçu, l'affiché en pastille allumée avec son nom ;
// le repère (une seule marque) sur qui attend, l'affiché aussi ; l'infobulle dit sa phrase ; clic : l'afficher
// (l'affiché : onOpen) ; clic droit : onMenu ; +.
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { t } from 'core/vibecoder';
import type { AgentView } from 'technicals/bridge';
import { AgentNotices } from '../../agent-notices';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const agent = (id: string, more: Partial<AgentView> = {}): AgentView =>
  ({ id, name: id, color: '#c00', repo: 'gear', title: 'main', branch: `fix/${id}`, step: null, activity: 'idle', detail: null, parent: null, ...more });
const agents = [agent('me'), agent('wt', { title: 'worktree', parent: 'me', activity: 'waiting', detail: 'Quelle branche ?' }), agent('b', { activity: 'working' })];

const page = document.createElement('div');
const root = createRoot(page);
const calls: string[] = [];
const draw = (shown: string) => act(() => root.render(createElement(AgentNotices, {
  agents, shown, t: t('fr'), onShow: (id) => calls.push(`show:${id}`), onOpen: () => calls.push('open'),
  onMenu: (id) => calls.push(`menu:${id}`), onAdd: () => calls.push('add'),
})));
const robots = () => [...page.querySelectorAll<HTMLElement>('.vc-agent')];

it('l\'ordre reçu ; l\'affiché : sa pastille et son nom ; un enfant : petit, son titre et sa phrase en infobulle', async () => {
  await draw('me');
  expect(robots().map((r) => [r.getAttribute('aria-pressed'), r.getAttribute('data-activity')]))
    .toEqual([['true', 'idle'], ['false', 'waiting'], ['false', 'working']]);
  expect(robots()[0].querySelector('.vc-agent-name')!.textContent).toBe('gear');
  expect(robots()[1].hasAttribute('data-child')).toBe(true);
  expect(robots()[1].title).toContain('gear · fix/wt (worktree) — t\'attend\nQuelle branche ?');
  expect(robots()[0].style.getPropertyValue('--vc-agent')).toBe('#c00');
  await draw('b');
  expect(robots().map((r) => r.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true']);
});

it('le repère : sur qui attend seulement (l\'affiché aussi), une marque par robot, plus de pastille', async () => {
  await draw('me');
  expect(robots().map((r) => r.querySelectorAll('.vc-agent-mark').length)).toEqual([0, 1, 0]);
  await draw('wt');
  expect(robots().map((r) => r.querySelectorAll('.vc-agent-mark').length)).toEqual([0, 1, 0]);
  expect(page.querySelector('.vc-agent-badge')).toBeNull();
});

it('clic : un autre → onShow, l\'affiché → onOpen ; clic droit → onMenu ; + → onAdd', async () => {
  calls.length = 0;
  await draw('me');
  await act(async () => { robots()[2].click(); robots()[0].click(); });
  const menu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
  await act(async () => { robots()[1].dispatchEvent(menu); (page.querySelector('.vc-agent-add') as HTMLElement).click(); });
  expect(calls).toEqual(['show:b', 'open', 'menu:wt', 'add']);
  expect(menu.defaultPrevented).toBe(true);
});

const drawOne = (a: AgentView) => act(() => root.render(createElement(AgentNotices, {
  agents: [a], shown: 'other', t: t('fr'), onShow: () => {}, onOpen: () => {}, onMenu: () => {}, onAdd: () => {},
})));

it('au travail ou au repos : pas de repère ; au repos, ses tâches de fond sont dans l\'infobulle, sans pulsation (plus de data-tasks)', async () => {
  for (const activity of ['working', 'idle'] as const) {
    await drawOne(agent('x', { activity }));
    expect(robots()[0].querySelector('.vc-agent-mark')).toBeNull();
  }
  await drawOne(agent('x', { activity: 'idle', tasks: 2 }));
  expect(robots()[0].hasAttribute('data-tasks')).toBe(false);
  expect(robots()[0].title).toContain('surveille 2 tâches de fond');
  await drawOne(agent('x', { activity: 'idle' }));
  expect(robots()[0].title).not.toContain('surveille');
});

it('un agent qui travaille ou qui attend : pas de tâches de fond dans l\'infobulle', async () => {
  for (const activity of ['working', 'waiting'] as const) {
    await drawOne(agent('x', { activity, tasks: 2 }));
    expect(robots()[0].title).not.toContain('surveille');
  }
});
