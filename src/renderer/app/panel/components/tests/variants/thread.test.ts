// @vitest-environment happy-dom
// Le fil : seul un message de l'agent passe en Markdown, les autres restent leur texte ; les actions de l'agent repliées
// en une ligne.
import { createElement } from 'react';
import { expect, it } from 'vitest';
import { ThreadContent, type ThreadActions } from 'app/panel/components';
import { click, mount, T, threadOf } from 'app/panel/tests/fixtures';
import type { Message } from 'technicals/bridge';

const noop: ThreadActions = { openLink() {}, showFile() {}, listen() {}, zoom() {}, answer: () => true };
const withMessage = (m: Message) => mount(createElement(ThreadContent, { data: threadOf({ messages: [m] }), t: T, act: noop }));

const shown = async (role: Message['role']) => (await withMessage({ role, text: 'du **gras**', time: 0 })).find('.body');

it('l’agent en Markdown, les autres en texte', async () => {
  // l'agent : le gras rendu
  expect((await shown('assistant')).querySelector('strong')?.textContent).toBe('gras');
  // l'utilisateur et une sortie de commande : les ** affichés
  for (const role of ['user', 'system'] as const) expect((await shown(role)).textContent).toBe('du **gras**');
});

// Les actions de l'agent : une ligne grise repliée, une ligne par action dépliée.
const withTools = (tools: string[] | undefined, extra: Partial<Message> = {}) =>
  withMessage({ role: 'assistant', text: 'Fait.', time: 0, audio: ['Fait.'], files: ['/a/b.md'], context: 'sel', tools, ...extra });
const LONG = 'Exécuter la commande : ' + 'très long '.repeat(40);
const TWELVE = Array.from({ length: 11 }, (_, i) => `Lire le fichier : f${i}.ts`).concat(LONG);

it('12 actions : une ligne « 12 actions », fermée au départ', async () => {
  const { page } = await withTools(TWELVE);
  const fold = page.querySelector('.tools') as HTMLDetailsElement;
  expect(fold.querySelector('summary')?.textContent).toBe('12 actions');
  expect(fold.hasAttribute('open')).toBe(false);
});

it('un clic : une ligne par action, son texte entier en infobulle', async () => {
  const { page } = await withTools(TWELVE);
  const fold = page.querySelector('.tools') as HTMLDetailsElement;
  await click(fold.querySelector('summary')!);
  expect(fold.hasAttribute('open')).toBe(true);
  const lines = [...fold.querySelectorAll('div')];
  expect(lines).toHaveLength(12);
  expect(lines[11].getAttribute('title')).toBe(LONG);
  expect(lines[0].getAttribute('title')).toBe('Lire le fichier : f0.ts');
});

it('une action : « 1 action » ; aucune : rien', async () => {
  expect((await withTools(['Lire le fichier : a.md'])).page.querySelector('.tools summary')?.textContent).toBe('1 action');
  expect((await withTools([])).page.querySelector('.tools')).toBeNull();
  expect((await withTools(undefined)).page.querySelector('.tools')).toBeNull();
});

it('réponse, Écouter, pièces jointes, texte joint inchangés', async () => {
  const { page } = await withTools(TWELVE);
  expect(page.querySelector('.body')?.textContent).toBe('Fait.');
  expect(page.querySelector('.listen')?.hasAttribute('hidden')).toBe(false);
  expect(page.querySelector('.file-name')?.textContent).toBe('b.md');
  expect(page.querySelector('.context summary')?.textContent).toContain('Texte sélectionné joint');
});

it('un message système (sortie d’une commande, compaction) reste tel quel', async () => {
  const out = await withTools(undefined, { role: 'system', kind: 'output', text: 'sortie' });
  expect(out.page.querySelector('.body')?.textContent).toBe('sortie');
  expect(out.page.querySelector('.who')?.textContent).toContain('Sortie de la commande');
  const compact = await withTools(undefined, { role: 'system', kind: 'compact', text: 'résumé' });
  expect(compact.page.querySelector('details summary')?.textContent).toBe('Résumé de la conversation précédente');
});

it('une demande d’autorisation : sa raison au-dessus de ce qui va s’exécuter, rien sans raison', async () => {
  const p = { key: 1, title: 'alpha demande l’autorisation', text: 'gh pr merge 1', always: [] };
  const ask = (permission: typeof p & { reason?: string }) => mount(createElement(ThreadContent, { data: threadOf({ permission }), t: T, act: noop }));
  const { page } = await ask({ ...p, reason: 'cela ne se défait pas' });
  expect(page.querySelector('.permission-reason')?.textContent).toBe('cela ne se défait pas');
  expect(page.querySelector('.permission-reason + .permission-text')?.textContent).toBe('gh pr merge 1');
  expect((await ask(p)).page.querySelector('.permission-reason')).toBeNull();
});

it('pendant la lecture : le résumé oral dessous, la phrase dite surlignée, « Arrêter »', async () => {
  const data = threadOf({ messages: ['Un.', 'Deux.'].map((text) => ({ role: 'assistant', text, time: 0, audio: ['Voici.', 'Fin.'] })) });
  const { page } = await mount(createElement(ThreadContent, { data, t: T, act: noop, speaking: { index: 1, part: 1 } }));
  const spoken = page.querySelectorAll('.spoken');
  expect(spoken).toHaveLength(1);
  expect(spoken[0].closest('.message')?.querySelector('.body')?.textContent).toBe('Deux.');
  expect(spoken[0].querySelector('[data-on]')?.textContent?.trim()).toBe('Fin.');
  expect([...page.querySelectorAll('.listen')].map((b) => b.textContent)).toEqual(['▶ Écouter', '■ Arrêter']);
});

it('un tour en échec : « Le tour a échoué » et sa raison', async () => {
  const { find } = await withMessage({ role: 'system', kind: 'error', text: 'Limite d\'usage atteinte.', time: null });
  expect(find('.message').dataset.kind).toBe('error');
  expect(find('.who').textContent).toBe('Le tour a échoué');
  expect(find('.body').textContent).toBe('Limite d\'usage atteinte.');
});
