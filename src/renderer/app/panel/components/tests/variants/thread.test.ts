// @vitest-environment happy-dom
// Variant du fil (note 0.13.0, « Épurer encore ») : seul un message de l'agent
// passe en Markdown ; celui de l'utilisateur (ou une sortie de commande) reste
// le texte tel quel.
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { ThreadContent, type ThreadActions } from 'app/panel/components';
import type { Message, Thread } from 'technicals/bridge';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const noop: ThreadActions = { openLink() {}, showFile() {}, listen() {}, zoom() {}, answer: () => true };

async function shown(role: Message['role']) {
  const data: Thread = { key: 'k', live: false, name: 'Agent', color: '#888', title: 'T', status: 'idle',
    messages: [{ role, text: 'du **gras**', time: 0 }] };
  const page = document.createElement('div');
  const root = createRoot(page);
  await act(async () => { root.render(createElement(ThreadContent, { data, act: noop })); });
  const body = page.querySelector('.body')!;
  act(() => root.unmount());
  return body;
}

it('l’agent en Markdown, les autres en texte', async () => {
  // l'agent : le gras rendu
  expect((await shown('assistant')).querySelector('strong')?.textContent).toBe('gras');
  // l'utilisateur et une sortie de commande : les ** affichés
  for (const role of ['user', 'system'] as const) expect((await shown(role)).textContent).toBe('du **gras**');
});

// Les actions de l'agent (note 0.16.0-liste-a-faire) : une ligne grise repliée, une ligne par action dépliée.
async function withTools(tools: string[] | undefined, extra: Partial<Message> = {}) {
  const data: Thread = { key: 'k', live: false, name: 'Agent', color: '#888', title: 'T', status: 'idle',
    messages: [{ role: 'assistant', text: 'Fait.', time: 0, audio: true, files: ['/a/b.md'], context: 'sel', tools, ...extra }] };
  const page = document.createElement('div');
  const root = createRoot(page);
  await act(async () => { root.render(createElement(ThreadContent, { data, act: noop })); });
  return { page, root };
}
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
  await act(async () => { fold.querySelector('summary')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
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
