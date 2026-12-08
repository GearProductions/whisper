// @vitest-environment happy-dom
// Invariant d'Express+, côté page (note 0.16.0, docs/tickets/feat/0.16.0-express-plus.md, « Ce que ça ne doit pas
// faire ») :
//   - « Trancher seul une question sans option recommandée » (la règle que l'appli tient : c'est par elle que ce qui
//     doit rester à l'utilisateur lui revient ; SPEC F-103).
// Passer en Express+ pendant qu'un questionnaire attend (précision du 8 déc.) : c'est la page qui envoie aussitôt
// Envoyer les réponses, comme un clic, avec les mêmes règles qu'à la fin d'une action : s'il n'y a que des questions
// sans réponse recommandée, elle n'envoie rien, le questionnaire attend l'utilisateur ; si elle envoie, aucune réponse
// proposée d'une question sans recommandée, laissée vide par l'utilisateur, n'y figure.
// Chaque absence a son témoin (le questionnaire attend, affiché ; le passage en Express+ est bien demandé).
// Le principal (la fin de Rédiger la note, d'Envoyer les réponses, de Vérifier) :
// main/app/controllers/tests/invariants/self-answers.test.ts ; les fonctions pures :
// main/core/vibecoder/tests/invariants/self-answers.test.ts.
// Protégé : si un test échoue, corriger le code.
//
// Le vrai écran (VibeCoder, ses vraies vues d'étape et son fil d'Ariane) monté par React (createRoot) dans une page
// happy-dom ; le pont est une suite de rappels : run relève chaque demande d'action au principal, set chaque réglage.
// Le relevé est celui que pousse le principal : la question recommandée porte son rang (recommended, lu par
// parseQuestions) ; passé en Express+, le relevé suivant porte expressPlus.
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { createKept } from 'core/vibecoder';
import type { Thread, VibeAction, VibeQuestion, VibeView } from 'technicals/bridge';
import { VibeCoder } from '../../vibe-coder';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Une question du skill note dont une réponse est recommandée (la seconde).
const RECOMMENDED: VibeQuestion = { n: 1, text: 'Où ranger le fichier ?', level: 'important', recommended: 1,
  options: ['Dans le projet', 'Dans les données de l’appli (recommandé: rien n’est écrit dans le projet)'] };
// Une question du skill note sans réponse recommandée : deux options qui se valent.
const OPEN_YES = 'Le bouton bleu';
const OPEN_NO = 'Le bouton rouge';
const OPEN: VibeQuestion = { n: 2, text: 'Quelle couleur pour le bouton ?', level: 'important', options: [OPEN_YES, OPEN_NO] };

const action = (id: string, label: string): VibeAction => ({
  id, step: 'note', label, hint: '', who: 'opus', models: [], model: null, kind: 'send', needs: 'none', usesText: false,
  primary: false, disabled: null, hidden: false,
});
const NOTE_TEXT = ['# 0.16.0 — essai', '', '## Ce que ça fait', '', '- un essai', ''].join('\n');

// Le relevé du créateur à l'étape Note : la note écrite, pas validée, le questionnaire qui attend, Envoyer les réponses
// libre (aucune course), le rythme Express.
function creatorView(agentId: string, questions: VibeQuestion[], over: Partial<VibeView> = {}): VibeView {
  return {
    agentId, lang: 'fr', flow: 'create', agent: { model: 'opus', effort: 'high', mode: 'default' },
    repo: { branch: 'feat/0.16.0-essai', base: 'main', changed: 1 }, error: null,
    steps: [{ id: 'note', status: 'current', facts: '' }],
    note: { id: 'n', path: 'docs/tickets/feat/0.16.0-essai.md', text: NOTE_TEXT, before: null, filled: true,
      mustNot: [], mark: null, formeMark: null },
    questions, modules: [], invariants: [], variants: [], commits: [], outputs: {}, checklist: [],
    actions: [action('note', 'Rédiger la note'), action('answers', 'Envoyer les réponses')], skills: [],
    pr: null, loaded: null, prs: null, screen: [], draft: [], runs: [], queued: [], processes: [], artifacts: [], artifactDirs: [],
    files: [], time: 1, express: true,
    ...over,
  } as VibeView;
}

const thread = { name: 'projet', status: 'idle', tasks: [] } as unknown as Thread;
const noop = () => {};

// L'écran d'un agent monté ; run relève chaque demande d'action, set chaque réglage ; draw affiche un relevé.
function screen() {
  const page = document.createElement('div');
  document.body.appendChild(page);
  const root = createRoot(page);
  const kept = createKept();
  const run = vi.fn(async (..._args: unknown[]) => true);
  const set = vi.fn();
  const acts = {
    run, set, prefill: noop, follow: noop, save: async () => false, drop: noop, mark: noop, draft: noop, open: noop,
    openLink: noop, refresh: noop, attach: noop, pieces: async () => [], process: noop, runOp: noop,
  };
  const draw = (view: VibeView) => act(() => {
    root.render(createElement(VibeCoder, {
      view, thread, act: acts as never, tasks: null, tasksOpen: false, contextOpen: false, onGauge: noop, onTasks: noop,
      onSearch: noop, onSettings: noop, historyOpen: false, onHistory: noop, history: null,
      side: { open: true, width: 400 }, onSide: noop, kept, code: null, children: null,
    }));
  });
  // L'interrupteur du rythme, au fil d'Ariane ; les questions affichées du questionnaire.
  const rhythm = () => page.querySelector<HTMLButtonElement>('button.vc-express')!;
  const questions = () => [...page.querySelectorAll<HTMLElement>('.vc-q')];
  // Les réponses de chaque Envoyer les réponses demandé au principal.
  const sentAnswers = () => run.mock.calls.filter(([id]) => id === 'answers').map(([, args]) => (args as { answers: string[] }).answers);
  return { run, set, draw, rhythm, questions, sentAnswers };
}

// Passer d'Express à Express+ par l'interrupteur, comme l'utilisateur ; puis le relevé qui suit, en Express+.
async function toExpressPlus(s: ReturnType<typeof screen>, view: VibeView) {
  await act(async () => { s.rhythm().click(); });
  await s.draw({ ...view, expressPlus: true, time: view.time + 1 });
  await act(async () => {});
}

describe('passer en Express+ pendant qu’un questionnaire attend : la page ne tranche pas seule une question sans réponse recommandée', () => {
  it('Passer en Express+ pendant qu’un questionnaire attend une question sans réponse recommandée : rien n’est envoyé', async () => {
    const s = screen();
    const view = creatorView('ouverte', [OPEN]);
    await s.draw(view);
    // témoin : le questionnaire attend, affiché, sa question laissée vide
    expect(s.questions()).toHaveLength(1);
    expect(s.questions()[0].dataset.answered).toBeUndefined();

    await toExpressPlus(s, view);

    // témoin : le passage en Express+ est bien demandé au principal
    expect(s.set).toHaveBeenLastCalledWith({ express: 'plus' });
    // aucune réponse n'est envoyée
    expect(s.sentAnswers()).toHaveLength(0);
  });

  it('Passer en Express+ pendant qu’un questionnaire attend une question recommandée et une sans : aucune réponse de la seconde ne part', async () => {
    const s = screen();
    const view = creatorView('mixte', [RECOMMENDED, OPEN]);
    await s.draw(view);
    // témoin : le questionnaire attend, affiché, ses deux questions laissées vides
    expect(s.questions()).toHaveLength(2);
    expect(s.questions().map((q) => q.dataset.answered)).toEqual([undefined, undefined]);

    await toExpressPlus(s, view);

    // témoin : le passage en Express+ est bien demandé au principal
    expect(s.set).toHaveBeenLastCalledWith({ express: 'plus' });
    // témoin : les réponses sont bien parties, avec la recommandée de la première question
    expect(s.sentAnswers()).toHaveLength(1);
    const sent = s.sentAnswers()[0].join('\n');
    expect(sent).toContain('Dans les données de l’appli');
    // la première réponse de la question sans recommandée ne part pas
    expect(sent).not.toContain(OPEN_YES);
    // la seconde non plus
    expect(sent).not.toContain(OPEN_NO);
  });
});
