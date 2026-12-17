// @vitest-environment happy-dom
// TodoView (todo-view.tsx) : la liste épurée. Un groupe et ses sous-tâches (classes de groupe et de retrait) ; le
// contexte entier dans l'infobulle ; l'état d'un lancé en badge (data-state) avec sa branche ; « Attend : <titre> » ;
// la pastille de Source (rien pour une issue ou sans Source) ; grisé : désactivé, son badge là ; un clic : onPick(rang) ;
// liste vide, Ouvrir le fichier et issues inchangés ; le texte jamais en HTML ; jamais --vc-wait.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { t } from 'core/vibecoder';
import type { VibeTodo, VibeView } from 'technicals/bridge';
import { TodoView } from '../../todo-view';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const s = t('fr');
type Todo = NonNullable<VibeView['todo']>;
const item = (title: string, over: Partial<VibeTodo> = {}): VibeTodo => ({ title, context: '', branch: null, ...over });
const list = (items: VibeTodo[], over: Partial<Todo> = {}): Todo => ({ items, onBase: 'main', root: null, ...over });

async function mount(todo: Todo, onPick: (rank: number) => void = () => {}, onOpen: () => void = () => {}) {
  const page = document.createElement('div');
  document.body.append(page);
  const root = createRoot(page);
  await act(() => root.render(createElement(TodoView, { todo, t: s, onPick, onOpen })));
  return { page, unmount: () => act(() => root.unmount()) };
}
const rows = (page: HTMLElement) => [...page.querySelectorAll('li')];
const button = (li: Element) => li.querySelector('button')!;

it('un groupe et ses sous-tâches : classes de groupe et de retrait, une tâche simple ni l\'une ni l\'autre', async () => {
  const { page, unmount } = await mount(list([
    item('Groupe', { kind: 'group' }), item('A', { kind: 'sub' }), item('B', { kind: 'sub' }), item('Seule'),
  ]));
  expect(rows(page).map((li) => li.className)).toEqual(['vc-todo-group', 'vc-todo-sub', 'vc-todo-sub', 'vc-todo-task']);
  await unmount();
});

it('le contexte entier dans l\'infobulle de l\'élément, le texte du champ coupé par la mise en page seulement', async () => {
  const context = 'Une très longue phrase de contexte. '.repeat(30).trim();
  const { page, unmount } = await mount(list([item('Corriger', { context }), item('Sans')]));
  const [a, b] = rows(page).map(button);
  expect(a.title).toContain(context);
  expect(a.querySelector('.vc-todo-context')!.textContent).toBe(context);   // coupé en CSS (line-clamp), pas dans le DOM
  expect(b.title).toBe(s.todo.pick('Sans'));
  expect(b.querySelector('.vc-todo-context')).toBeNull();
  await unmount();
});

it('un lancé : son badge d\'état (data-state) et sa branche à côté ; un pas lancé : ni l\'un ni l\'autre', async () => {
  const { page, unmount } = await mount(list([
    item('A', { branch: 'feat/a', state: 'doing' }), item('B', { branch: 'feat/b', state: 'testing' }),
    item('C', { branch: 'feat/c', state: 'done' }), item('D', { branch: 'feat/d' }), item('E'),
  ]));
  const badges = rows(page).map((li) => li.querySelector('.vc-todo-badge'));
  expect(badges.slice(0, 4).map((b) => [b!.getAttribute('data-state'), b!.textContent])).toEqual([
    ['doing', s.todo.stateLabel.doing], ['testing', s.todo.stateLabel.testing],
    ['done', s.todo.stateLabel.done], ['launched', s.todo.stateLabel.launched],
  ]);
  expect(rows(page).slice(0, 4).map((li) => li.querySelector('.vc-todo-branch')!.textContent))
    .toEqual(['feat/a', 'feat/b', 'feat/c', 'feat/d']);
  expect(badges[4]).toBeNull();
  expect(rows(page)[4].querySelector('.vc-todo-branch')).toBeNull();
  await unmount();
});

it('en attente : le badge « Attend : <titre> », désactivé, ni état ni branche', async () => {
  const { page, unmount } = await mount(list([item('B', { waits: 'A' })]));
  const badge = page.querySelector('.vc-todo-badge')!;
  expect(badge.textContent).toBe(s.todo.waits('A'));
  expect(badge.getAttribute('data-kind')).toBe('waits');
  expect(badge.hasAttribute('data-state')).toBe(false);
  expect(button(rows(page)[0]).disabled).toBe(true);
  await unmount();
});

it('Source : une pastille par source ; une issue, une Source absente : aucune', async () => {
  const { page, unmount } = await mount(list([
    item('A', { origin: 'request' }), item('B', { origin: 'defect' }), item('C', { origin: 'review' }),
    item('D'), item('E', { issue: 7 }),
  ]));
  const pills = rows(page).map((li) => li.querySelector('.vc-todo-origin'));
  expect(pills.slice(0, 3).map((p) => [p!.getAttribute('data-origin'), p!.textContent])).toEqual([
    ['request', s.todo.origin.request], ['defect', s.todo.origin.defect], ['review', s.todo.origin.review]]);
  expect(pills[3]).toBeNull();
  expect(pills[4]).toBeNull();
  await unmount();
});

it('grisé : désactivé, son badge toujours là ; un groupe sans sous-tâche libre : désactivé, sans badge', async () => {
  const { page, unmount } = await mount(list([
    item('Lancé', { branch: 'feat/x', state: 'doing' }),
    item('Groupe', { kind: 'group' }), item('S', { kind: 'sub', branch: 'feat/s', state: 'testing' }),
  ]));
  const [launched, group, sub] = rows(page).map(button);
  expect(launched.disabled).toBe(true);
  expect(launched.querySelector('.vc-todo-badge')!.textContent).toBe(s.todo.stateLabel.doing);
  expect(group.disabled).toBe(true);
  expect(group.querySelector('.vc-todo-badge')).toBeNull();
  expect(sub.disabled).toBe(true);
  expect(sub.querySelector('.vc-todo-badge')!.textContent).toBe(s.todo.stateLabel.testing);
  await unmount();
});

it('un clic : onPick(rang) pour un groupe, une sous-tâche et une tâche ; un grisé n\'envoie rien', async () => {
  const picks: number[] = [];
  const { page, unmount } = await mount(list([
    item('G', { kind: 'group' }), item('S', { kind: 'sub' }), item('T'), item('L', { branch: 'feat/l' }),
  ]), (r) => picks.push(r));
  for (const li of rows(page)) await act(() => button(li).click());
  expect(picks).toEqual([0, 1, 2]);
  await unmount();
});

it('aucun agent sur la copie principale : la raison une seule fois, au-dessus, la liste grisée ; avec une racine : rien', async () => {
  const { page, unmount } = await mount(list([item('A'), item('B')], { onBase: null, root: null }));
  expect(page.querySelectorAll('.vc-todo-reason')).toHaveLength(1);
  expect(page.querySelector('.vc-todo-reason')!.textContent).toBe(s.todo.noBase);
  expect(rows(page).map((li) => button(li).disabled)).toEqual([true, true]);
  await unmount();
  const again = await mount(list([item('A')], { onBase: null, root: '/p' }));
  expect(again.page.querySelector('.vc-todo-reason')).toBeNull();
  await again.unmount();
});

it('liste vide : une phrase et Ouvrir le fichier ; Ouvrir le fichier appelle onOpen', async () => {
  let opened = 0;
  const { page, unmount } = await mount(list([]), () => {}, () => opened++);
  expect(page.querySelector('.vc-todo-empty')!.textContent).toBe(s.todo.empty);
  expect(page.querySelector('ul')).toBeNull();
  const open = page.querySelector('.vc-todo-open') as HTMLButtonElement;
  expect(open.textContent).toBe(s.todo.openFile);
  await act(() => open.click());
  expect(opened).toBe(1);
  await unmount();
});

it('issues GitHub : « #42 » devant le titre, Ouvrir les issues ; vide ou indisponible : sa phrase', async () => {
  const gh = await mount(list([item('Corriger', { issue: 42 })], { source: 'github' }));
  expect(gh.page.querySelector('.vc-todo-title')!.textContent).toBe('#42 Corriger');
  expect(gh.page.querySelector('.vc-todo-open')!.textContent).toBe(s.todo.openIssues);
  await gh.unmount();
  const empty = await mount(list([], { source: 'github' }));
  expect(empty.page.querySelector('.vc-todo-empty')!.textContent).toBe(s.todo.emptyIssues);
  await empty.unmount();
  const down = await mount(list([], { source: 'github', unavailable: true }));
  expect(down.page.querySelector('.vc-todo-empty')!.textContent).toBe(s.todo.issuesUnavailable);
  await down.unmount();
});

it('le texte d\'un élément est rendu en texte, jamais comme du HTML', async () => {
  const { page, unmount } = await mount(list([item('<b>gras</b>', { context: '<img src=x onerror=alert(1)>', origin: 'request' })]));
  expect(page.querySelector('b, img')).toBeNull();
  expect(page.querySelector('.vc-todo-title')!.textContent).toBe('<b>gras</b>');
  await unmount();
});

it('la feuille de style n\'emploie jamais --vc-wait (réservée à « un agent t\'attend »)', () => {
  const css = readFileSync(resolve(__dirname, '../../todo-view.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  expect(css).not.toContain('--vc-wait');
});
