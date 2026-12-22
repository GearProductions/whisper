// @vitest-environment happy-dom
// Invariant du fil de la conversation (note 0.16.0-liste-a-faire,
// docs/tickets/feat/0.16.0-liste-a-faire.md, « Ce que ça ne doit pas faire ») :
// « Changer une demande d'autorisation. Elle montre toujours en entier ce
// qui va s'exécuter, avec ses boutons. Seules les lignes du fil après coup
// s'épurent. » — SPEC I-13, ici dans le fil : les actions de l'agent repliées
// en « 12 actions » n'emportent pas la demande avec elles.
// Le texte de la demande lui-même (permissionText) : core/conversation/tests/invariants.
// Protégé : si un test échoue, corriger le code.
//
// Le vrai fil (ThreadContent), monté par React (createRoot) dans une page
// happy-dom ; ce que la page affiche : le conteneur ; les réponses : ce que
// reçoit answer.
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { ThreadContent, type ThreadActions } from 'app/panel/components';
import { t } from 'core/vibecoder';
import type { Thread } from 'technicals/bridge';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: Root[] = [];
afterEach(() => {
  act(() => { for (const r of roots.splice(0)) r.unmount(); });
  document.body.replaceChildren();
});

// Une commande longue, sur plusieurs lignes, bien au-delà d'une ligne du fil.
const COMMAND = `cd /var/home/u/projet && rm -rf /var/home/u/projet/build\n&& npm test -- ${'--reporter=verbose '.repeat(20)}`;

// Douze actions de l'agent pendant le tour, avant sa demande.
const TWELVE_TOOLS = Array.from({ length: 12 }, (_, i) => `Lire le fichier : /var/home/u/projet/src/f${i}.ts`);

// Une conversation en cours : l'agent a fait douze actions, puis demande à exécuter COMMAND.
const asking = (): Thread => ({
  key: 'k', live: true, name: 'Agent', color: '#888888', title: 'Conversation', status: 'asking',
  messages: [
    { role: 'user', text: 'Lance les tests.', time: 0 },
    { role: 'assistant', text: 'Je lance les tests.', time: 0, tools: TWELVE_TOOLS },
  ],
  permission: { key: 7, title: 'Exécuter une commande', text: COMMAND, always: ['Bash(npm test:*)'] },
});

// Le fil affiché ; `answers` relève les réponses envoyées.
async function shown(data: Thread) {
  const answers: [string, number][] = [];
  const actions: ThreadActions = {
    openLink: () => {}, showFile: () => {}, listen: () => {}, zoom: () => {},
    answer: (d, key) => { answers.push([d, key]); return true; },
  };
  const page = document.createElement('div');
  document.body.append(page);
  const root = createRoot(page);
  roots.push(root);
  await act(async () => { root.render(createElement(ThreadContent, { data, t: t('fr'), act: actions })); });
  return { page, answers };
}

// Le plus profond des éléments qui affichent exactement ce texte.
const showing = (page: HTMLElement, text: string) =>
  [...page.querySelectorAll('*')].reverse().find((el) => el.textContent === text);

// Caché à l'écran : lui ou un parent porte hidden, ou il est dans un <details> fermé (hors de son titre).
function isHidden(el: Element | undefined): boolean {
  for (let e: Element | null = el ?? null; e; e = e.parentElement) {
    if (e.hasAttribute('hidden')) return true;
    const summary = e.parentElement?.tagName === 'DETAILS' && e.tagName === 'SUMMARY';
    if (e.parentElement?.tagName === 'DETAILS' && !e.parentElement.hasAttribute('open') && !summary) return true;
  }
  return false;
}

describe('une demande d’autorisation dans le fil épuré', () => {
  // Après douze actions repliées, la commande reste là, entière.
  it('la commande à autoriser s’affiche en entier, même après douze actions', async () => {
    const { page } = await shown(asking());

    const text = showing(page, COMMAND);

    // un élément montre la commande entière, telle quelle
    expect(text).toBeDefined();
    // il n'est ni caché ni replié
    expect(isHidden(text)).toBe(false);
  });

  // Les trois boutons de la demande restent visibles et répondent.
  it('ses trois boutons s’affichent et un clic répond à cette demande', async () => {
    const { page, answers } = await shown(asking());
    const allow = showing(page, 'Autoriser');

    await act(async () => { allow?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });

    // Autoriser est visible
    expect(isHidden(allow)).toBe(false);
    // Toujours autoriser est visible
    expect(isHidden(showing(page, 'Toujours autoriser'))).toBe(false);
    // Refuser est visible
    expect(isHidden(showing(page, 'Refuser'))).toBe(false);
    // le clic envoie la réponse, à cette demande-là
    expect(answers).toEqual([['allow', 7]]);
  });
});
