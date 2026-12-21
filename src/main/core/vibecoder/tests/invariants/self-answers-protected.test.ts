// Invariant d'Express+ sur les fichiers protégés (note 0.16.0, docs/tickets/fix/0.16.0-parcours-entre-tickets.md,
// « Ce que ça ne doit pas faire ») :
//   - « Envoyer seul, en Express+, une réponse à une question qui touche `tests/invariants/`, `src/preload/` ou
//     `src/shared/bridge/channels.ts` » (SPEC F-103).
// Les réponses qu'Express+ envoie seul (selfAnswers) ne répondent jamais à une question qui cite un de ces chemins (dans
// son titre, son contexte ou une de ses réponses) ou qui parle de test protégé, en français ou en anglais : sa réponse
// reste vide, même recommandée ; toutes ainsi : rien à envoyer. Chaque refus a son témoin : une question ordinaire
// recommandée, dans le même questionnaire, reçoit sa réponse (ou la question protégée est bien lue avec sa recommandée).
// Sur le vrai principal (avant et après la validation de la note) :
// app/controllers/tests/invariants/self-answers-protected.test.ts.
// Protégé : si un test échoue, corriger le code.
//
// Sur les fonctions pures : parseQuestions (questions.md tel que l'écrivent les skills note et conception), selfAnswers.
import { describe, expect, it } from 'vitest';
import { parseQuestions, selfAnswers } from 'core/vibecoder';

// Une question ordinaire du skill note, une réponse recommandée : le témoin.
const ORDINARY = ['## 1. [important] Où ranger le fichier ?', 'Le fichier doit vivre quelque part.',
  '- Dans le projet', '- Dans les données de l’appli (recommandé: rien n’est écrit dans le projet)'].join('\n');
const ORDINARY_ANSWER = 'Dans les données de l’appli';

describe('Express+ ne répond jamais seul à une question qui touche un fichier protégé', () => {
  // Le chemin n'est que dans une réponse proposée, pas dans le titre.
  it('les canaux du pont cités dans la réponse recommandée seule : la question reste sans réponse', () => {
    const protectedQ = ['## 2. [important] Comment la page joint-elle la nouvelle commande ?', 'Il faut un chemin.',
      '- Déclarer la commande dans src/shared/bridge/channels.ts (recommandé: un seul endroit)', '- Passer par la CLI'].join('\n');
    const questions = parseQuestions([ORDINARY, '', protectedQ, ''].join('\n'));

    const answers = selfAnswers(questions, 'fr');

    // témoin : la question ordinaire reçoit sa réponse recommandée
    expect(answers?.[0]).toContain(ORDINARY_ANSWER);
    // la question qui touche les canaux du pont reste sans réponse
    expect(answers?.[1]).toEqual('');
  });

  // Le chemin n'est que dans le contexte de la question.
  it('un test d’invariant cité dans le contexte seul : la question reste sans réponse', () => {
    const protectedQ = ['## 2. [important] Que faire du cas qui reste vert ?',
      'Le cas de src/core/hello/tests/invariants/hello.test.ts reste vert sur chaque mutant.',
      '- Le réécrire (recommandé: il ne prouve rien)', '- Le garder tel quel'].join('\n');
    const questions = parseQuestions([ORDINARY, '', protectedQ, ''].join('\n'));

    const answers = selfAnswers(questions, 'fr');

    // témoin : la question ordinaire reçoit sa réponse recommandée
    expect(answers?.[0]).toContain(ORDINARY_ANSWER);
    // la question qui touche un test d'invariant reste sans réponse
    expect(answers?.[1]).toEqual('');
  });

  // Le chemin est dans le titre ; c'est la seule question : rien n'est à envoyer.
  it('le pont cité dans le titre, seule question : rien à envoyer', () => {
    const protectedQ = ['## 1. [important] Exposer la lecture dans src/preload/panel.ts ?',
      '- Oui (recommandé: la page en a besoin)', '- Non'].join('\n');
    const questions = parseQuestions([protectedQ, ''].join('\n'));

    const answers = selfAnswers(questions, 'fr');

    // témoin : la question est bien lue, avec sa réponse recommandée
    expect(questions[0].recommended).toBeDefined();
    // rien n'est envoyé
    expect(answers).toBeNull();
  });

  // Aucun chemin : la question parle d'un test protégé.
  it('une question qui parle de test protégé sans le nommer : la question reste sans réponse', () => {
    const protectedQ = ['## 2. [important] Assouplir le test protégé de la preuve ?', 'Il refuse un cas légitime.',
      '- Oui, l’assouplir (recommandé: il est trop strict)', '- Non'].join('\n');
    const questions = parseQuestions([ORDINARY, '', protectedQ, ''].join('\n'));

    const answers = selfAnswers(questions, 'fr');

    // témoin : la question ordinaire reçoit sa réponse recommandée
    expect(answers?.[0]).toContain(ORDINARY_ANSWER);
    // la question sur le test protégé reste sans réponse
    expect(answers?.[1]).toEqual('');
  });

  // La même question en anglais.
  it('en anglais, une question qui parle de protected test : la question reste sans réponse', () => {
    const ordinaryEn = ['## 1. [important] Where does the file live?', '- In the project',
      '- In the app data (recommended: nothing written in the project)'].join('\n');
    const protectedQ = ['## 2. [important] Relax the protected test of the proof?', 'It refuses a legitimate case.',
      '- Yes, relax it (recommended: too strict)', '- No'].join('\n');
    const questions = parseQuestions([ordinaryEn, '', protectedQ, ''].join('\n'));

    const answers = selfAnswers(questions, 'en');

    // témoin : la question ordinaire reçoit sa réponse recommandée
    expect(answers?.[0]).toContain('In the app data');
    // la question sur le test protégé reste sans réponse
    expect(answers?.[1]).toEqual('');
  });
});
