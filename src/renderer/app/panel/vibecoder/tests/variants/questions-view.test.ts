// @vitest-environment happy-dom
// questions-view (questions-view.tsx) : la précision libre est un PromptField ; les pièces sont celles du questionnaire
// entier (une liste, montrée dans le champ de chaque question) ; le champ d'une question n'a pas d'Envoyer (le micro
// reste), « Envoyer les réponses » en bas envoie ; le niveau d'une question en badge ; une réponse en trois parties.
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { t } from 'core/vibecoder';
import type { VibeView } from 'technicals/bridge';
import { QuestionsView } from '../../questions-view';
import { Mic } from '../../prompt-tools';
import type { VibeActs } from '../../step-views';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const page = document.body.appendChild(document.createElement('div'));
const root = createRoot(page);
const answers = { 'Q1 ?': { choice: 0, free: '' }, 'Q2 ?': { choice: null, free: '' } };
const view = {
  lang: 'fr', actions: [{ id: 'answers', label: 'Envoyer les réponses', hint: '', who: 'agent', models: [], model: null, kind: 'send', needs: 'none', disabled: null, hidden: false }],
  questions: [{ n: 1, text: 'Q1 ?', options: ['oui'] }, { n: 2, text: 'Q2 ?', options: ['non'] }],
} as unknown as VibeView;

it('les pièces du questionnaire apparaissent dans chaque champ ; × et Joindre remontent ; Envoyer les réponses envoie', async () => {
  const calls: string[] = [];
  const act2 = { run: (id: string, x?: unknown) => calls.push(`run:${id}:${JSON.stringify(x)}`), openLink() {} } as unknown as VibeActs;
  await act(async () => {
    root.render(createElement(QuestionsView, {
      view, t: t('fr'), act: act2, busy: false, answers, onAnswer() {},
      pieces: [{ kind: 'file', name: 'a.ts', path: '/p/a.ts' }], onRemove: () => calls.push('remove'), onAttach: () => calls.push('attach'), onFiles() {},
    }));
  });
  expect(page.querySelectorAll('.vc-q-free .piece').length).toBe(2);
  await act(async () => page.querySelectorAll<HTMLElement>('.piece .remove')[1].click());
  await act(async () => page.querySelectorAll<HTMLElement>('.vc-attach')[0].click());
  await act(async () => [...page.querySelectorAll<HTMLElement>('.vc-q-send button')].at(-1)!.click());
  expect(calls).toEqual(['remove', 'attach', 'run:answers:{"answers":["oui",""]}']);
});

const render = async (v: VibeView, calls: string[] = []) => {
  const act2 = { run: (id: string, x?: unknown) => calls.push(`run:${id}:${JSON.stringify(x)}`), openLink() {} } as unknown as VibeActs;
  await act(async () => {
    root.render(createElement(Mic.Provider, { value: { phase: 'idle', down() {}, up() {} } },
      createElement(QuestionsView, { view: v, t: t('fr'), act: act2, busy: false, answers: {}, onAnswer() {}, pieces: [], onRemove() {}, onAttach() {}, onFiles() {} })));
  });
};
const withQuestions = (questions: unknown[]) => ({ ...view, questions }) as unknown as VibeView;

it('le niveau : important a son badge, secondary le sien, sans niveau rien', async () => {
  await render(withQuestions([
    { n: 1, text: 'A ?', options: [], level: 'important' }, { n: 2, text: 'B ?', options: [], level: 'secondary' }, { n: 3, text: 'C ?', options: [] },
  ]));
  const qs = page.querySelectorAll('.vc-q');
  expect(qs[0].querySelector('.vc-q-level')?.getAttribute('data-level')).toBe('important');
  expect(qs[0].querySelector('.vc-q-level')?.textContent).toBe(t('fr').levels.important);
  expect(qs[1].querySelector('.vc-q-level')?.getAttribute('data-level')).toBe('secondary');
  expect(qs[1].querySelector('.vc-q-level')?.textContent).toBe(t('fr').levels.secondary);
  expect(qs[2].querySelector('.vc-q-level')).toBeNull();
});

const FULL = '**Garder** (recommandé: plus simple) — *note, § Forme* : « le texte »';

it('le titre seul est visible ; son contexte se montre au clic de Contexte, et se replie', async () => {
  await render(withQuestions([{ n: 1, text: 'Titre — long contexte', title: 'Titre', context: 'Le contexte `x`', options: [] }]));
  const q = page.querySelector('.vc-q')!;
  expect(q.querySelector('.vc-q-text')?.textContent).toContain('Titre');
  expect(q.textContent).not.toContain('Le contexte');
  const button = q.querySelector<HTMLElement>('.vc-q-ctx')!;
  expect(button.textContent).toBe(t('fr').context);
  await act(async () => button.click());
  expect(q.querySelector('.vc-q-context')?.textContent).toBe('Le contexte x');
  expect(q.querySelector('.vc-q-context code')?.textContent).toBe('x');
  await act(async () => button.click());
  expect(q.querySelector('.vc-q-context')).toBeNull();
});

/** Le texte affiché, sans l'infobulle (.vc-q-tip, cachée tant qu'on ne survole pas). */
const shown = (el: Element) => { const c = el.cloneNode(true) as Element; c.querySelectorAll('.vc-q-tip').forEach((x) => x.remove()); return c.textContent; };

it('sans contexte : pas de bouton Contexte ; un titre vide : le texte de la question ; le texte entier toujours dans l\'infobulle (la ligne peut être coupée)', async () => {
  await render(withQuestions([{ n: 1, text: 'Q seule ?', title: '', options: [] }, { n: 2, text: 'Q2 ?', title: 'T2', options: [] }]));
  expect(page.querySelector('.vc-q-ctx')).toBeNull();
  const [a, b] = page.querySelectorAll('.vc-q-text');
  expect(a.textContent).toContain('Q seule ?');
  expect(a.querySelector('.vc-q-tip')?.textContent).toBe('Q seule ?');
  expect(shown(b)).toContain('T2');
  expect(shown(b)).not.toContain('Q2 ?');
  expect(b.querySelector('.vc-q-tip')?.textContent).toBe('Q2 ?');
  expect(page.querySelector('.vc-q-text [title], .vc-q-opt[title]')).toBeNull();
});

it('un bouton par réponse : son libellé et la marque recommandé, la réponse entière dans l\'infobulle, mise en forme ; sans libellé : la réponse entière', async () => {
  await render(withQuestions([{ n: 1, text: 'Q ?', options: [FULL, '**Jeter** — *note* : « autre »', 'oui `x`'], recommended: 0 }]));
  const [rec, plain, none] = page.querySelectorAll<HTMLElement>('.vc-q-opt');
  expect(rec.querySelector('strong')?.textContent).toBe('Garder');
  expect(rec.querySelector('.vc-q-rec')?.textContent).toBe('recommandé');
  const tip = rec.querySelector('.vc-q-tip')!;
  expect(tip.getAttribute('role')).toBe('tooltip');
  expect(tip.textContent).toBe('Garder (recommandé: plus simple) — note, § Forme : « le texte »');
  expect(tip.querySelector('strong')?.textContent).toBe('Garder');
  expect(rec.hasAttribute('title')).toBe(false);
  expect(shown(rec)).not.toContain('plus simple');
  expect(shown(rec)).not.toContain('le texte');
  expect(plain.querySelector('.vc-q-rec')).toBeNull();
  expect(shown(plain)).toBe('Jeter');
  expect(none.textContent).toBe('oui x');
  expect(none.querySelector('.vc-q-tip')).toBeNull();
  expect(none.querySelector('code')?.textContent).toBe('x');
});

it('la marque recommandé suit q.recommended : deux réponses marquées sans recommandée retenue (Express+) n\'en montrent aucune', async () => {
  await render(withQuestions([{ n: 1, text: 'Q ?', options: [FULL, '**Autre** (recommandé: aussi) — *note* : « t »'] }]));
  expect(page.querySelectorAll('.vc-q-rec')).toHaveLength(0);
  await render(withQuestions([{ n: 1, text: 'Q ?', options: [FULL, '**Autre** — *note* : « t »'], recommended: 1 }]));
  const [a, b] = page.querySelectorAll<HTMLElement>('.vc-q-opt');
  expect(a.querySelector('.vc-q-rec')).toBeNull();
  expect(b.querySelector('.vc-q-rec')?.textContent).toBe('recommandé');
});

it('un libellé reste du texte (jamais de HTML)', async () => {
  await render(withQuestions([{ n: 1, text: 'Q ?', options: ['**<b>A</b>** — *b* : « c »'] }]));
  const opt = page.querySelector('.vc-q-opt')!;
  expect(opt.querySelector('b')).toBeNull();
  expect(opt.textContent).toContain('<b>A</b>');
});

it('un bouton choisi puis Envoyer : la ligne entière part, gras compris ; une précision de « Autre » suit (« — »)', async () => {
  const calls: string[] = [];
  const act2 = { run: (id: string, x?: unknown) => calls.push(`run:${id}:${JSON.stringify(x)}`), openLink() {} } as unknown as VibeActs;
  const questions = [{ n: 1, text: 'Q ?', options: [FULL] }, { n: 2, text: 'R ?', options: ['x'] }];
  await act(async () => {
    root.render(createElement(Mic.Provider, { value: { phase: 'idle', down() {}, up() {} } },
      createElement(QuestionsView, {
        view: withQuestions(questions), t: t('fr'), act: act2, busy: false, pieces: [], onRemove() {}, onAttach() {}, onFiles() {},
        answers: { 'Q ?': { choice: 0, free: 'mais vite' }, 'R ?': { choice: 'decide', free: '' } }, onAnswer() {},
      })));
  });
  await act(async () => page.querySelector<HTMLElement>('.vc-q-send button')!.click());
  expect(calls).toEqual([`run:answers:${JSON.stringify({ answers: [`${FULL} — mais vite`, 'Je te laisse trancher.'] })}`]);
});

it('un clic sur un bouton répond avec son rang ; Autre est le champ libre', async () => {
  const got: unknown[] = [];
  const act2 = { run() {}, openLink() {} } as unknown as VibeActs;
  await act(async () => {
    root.render(createElement(Mic.Provider, { value: { phase: 'idle', down() {}, up() {} } },
      createElement(QuestionsView, {
        view: withQuestions([{ n: 1, text: 'Q ?', options: [FULL] }]), t: t('fr'), act: act2, busy: false, pieces: [], onRemove() {}, onAttach() {}, onFiles() {},
        answers: {}, onAnswer: (q: string, a: unknown) => got.push([q, a]),
      })));
  });
  await act(async () => page.querySelector<HTMLElement>('.vc-q-opt')!.click());
  expect(got).toEqual([['Q ?', { choice: 0, free: '' }]]);
  expect(page.querySelector('.vc-q-free textarea')?.getAttribute('placeholder')).toBe('Autre…');
});

it('la progression « 1 / 2 » ; une .vc-q par question et son data-answered', async () => {
  const act2 = { run() {}, openLink() {} } as unknown as VibeActs;
  await act(async () => {
    root.render(createElement(Mic.Provider, { value: { phase: 'idle', down() {}, up() {} } },
      createElement(QuestionsView, {
        view, t: t('fr'), act: act2, busy: false, pieces: [], onRemove() {}, onAttach() {}, onFiles() {}, answers, onAnswer() {},
      })));
  });
  expect(page.querySelector('.vc-q-count')?.textContent).toBe('1 / 2');
  const qs = [...page.querySelectorAll<HTMLElement>('.vc-q')];
  expect(qs.map((q) => q.dataset.answered)).toEqual(['true', undefined]);
});

it('le champ d\'une question : le micro, pas d\'Envoyer ; Envoyer les réponses en bas', async () => {
  await render(view);
  expect(page.querySelectorAll('.vc-q-free .vc-mic').length).toBe(2);
  expect(page.querySelectorAll('.vc-q-free .vc-send').length).toBe(0);
  expect(page.querySelectorAll('.vc-q-send button').length).toBe(1);
});
