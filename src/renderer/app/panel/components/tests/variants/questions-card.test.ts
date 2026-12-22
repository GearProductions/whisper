// @vitest-environment happy-dom
// Le formulaire des questions de l'agent, dans le fil : choisir, écrire, Envoyer une fois chaque question répondue,
// Ignorer ; l'aperçu ; ce qui est choisi survit à un démontage. Et son plan, à approuver ou refuser.
import { createElement } from 'react';
import { expect, it } from 'vitest';
import { ThreadContent, type ThreadActions } from 'app/panel/components';
import { click, mount, T, threadOf, type } from 'app/panel/tests/fixtures';
import { KeptScope } from 'app/panel/vibecoder/kept-scope';
import { createKept, scoped } from 'core/vibecoder';
import type { Permission } from 'technicals/bridge';

const QUESTIONS: Permission = {
  key: 5, title: '', text: '', always: [], questions: [
    { question: 'Quelle base ?', header: 'Base', multiSelect: false, options: [
      { label: 'Mongo (recommandé)', description: 'Déjà **là**', preview: '# Aperçu Mongo' },
      { label: 'Postgres', description: 'À installer', preview: 'Aperçu Postgres' },
    ] },
    { question: 'Quels blocs ?', header: '', multiSelect: true, options: ['Note', 'Tâches', 'Branches'].map((label) => ({ label, description: '' })) },
  ],
};

async function shown(permission: Permission, kept = createKept()) {
  const answers: unknown[] = [];
  const act: ThreadActions = { openLink() {}, showFile() {}, listen() {}, zoom() {}, answer: (...a) => { answers.push(a); return true; } };
  const ui = await mount(createElement(KeptScope.Provider, { value: scoped(kept, 'a1', 'conversation') },
    createElement(ThreadContent, { data: threadOf({ status: 'asking', permission }), t: T, act })));
  const option = (label: string) => ui.find('.vc-q-opt', label);
  const checked = () => [...ui.page.querySelectorAll('.vc-q-opt[aria-checked="true"] strong')].map((x) => x.textContent);
  return { ...ui, answers, option, checked, send: () => ui.find<HTMLButtonElement>('button', T.questions.send) };
}

it('chaque question, ses réponses, la recommandée marquée, l\'aperçu en Markdown', async () => {
  const { page, option } = await shown(QUESTIONS);
  expect([...page.querySelectorAll('.vc-q h3')].map((x) => x.textContent)).toEqual(['Quelle base ?', 'Quels blocs ?']);
  expect(option('Mongo').querySelector('strong')!.textContent).toBe('Mongo');
  expect(option('Mongo').querySelector('.vc-q-rec')!.textContent).toBe('recommandé');
  expect(option('Postgres').querySelector('.vc-q-rec')).toBeNull();
  expect(page.querySelector('.vc-q-preview h1')?.textContent).toBe('Aperçu Mongo');
  await click(option('Postgres'));
  expect(page.querySelector('.vc-q-preview')?.textContent).toBe('Aperçu Postgres');
});

it('Envoyer attend une réponse à chaque question ; les libellés partent tels que l\'agent les a écrits', async () => {
  const { answers, option, send } = await shown(QUESTIONS);
  await click(option('Mongo'));
  expect(send().disabled).toBe(true);
  await click(option('Branches'));
  await click(option('Note'));
  expect(send().disabled).toBe(false);
  await click(send());
  expect(answers).toEqual([['allow', 5, { 'Quelle base ?': 'Mongo (recommandé)', 'Quels blocs ?': 'Note, Branches' }]]);
  expect(send().disabled).toBe(true);
});

it('une réponse libre remplace le choix unique', async () => {
  const { page, answers, option, checked, send } = await shown(QUESTIONS);
  await click(option('Postgres'));
  const [first, second] = [...page.querySelectorAll('textarea')];
  await type(first, 'SQLite');
  expect(checked()).toEqual([]);
  await type(second, 'aucun');
  await click(send());
  expect(answers).toEqual([['allow', 5, { 'Quelle base ?': 'SQLite', 'Quels blocs ?': 'aucun' }]]);
});

it('Ignorer refuse la demande, sans réponse à donner', async () => {
  const { answers, find } = await shown(QUESTIONS);
  await click(find('button', T.questions.skip));
  expect(answers).toEqual([['deny', 5, undefined]]);
});

it('ce qui est choisi revient après un démontage ; une autre demande repart de rien', async () => {
  const kept = createKept();
  const one = await shown(QUESTIONS, kept);
  await click(one.option('Postgres'));
  await one.unmount();
  const two = await shown(QUESTIONS, kept);
  expect(two.checked()).toEqual(['Postgres']);
  await two.unmount();
  expect((await shown({ ...QUESTIONS, key: 6 }, kept)).checked()).toEqual([]);
});

it('un plan : rendu, approuvé ou refusé', async () => {
  const { page, answers, find } = await shown({ key: 8, title: '', text: '', always: [], plan: '# Le plan\n\n1. Faire' });
  expect(page.querySelector('.vc-questions h1')?.textContent).toBe('Le plan');
  await click(find('button', T.plan.approve));
  expect(answers).toEqual([['allow', 8, undefined]]);
});
