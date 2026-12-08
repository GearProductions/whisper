// Invariant d'Express+ (note 0.16.0, docs/tickets/feat/0.16.0-express-plus.md, « Ce que ça ne doit pas faire ») :
//   - « Trancher seul une question sans option recommandée » (la règle que l'appli tient : c'est par elle que ce qui
//     doit rester à l'utilisateur lui revient ; SPEC F-103).
// Les réponses qu'Express+ envoie seul (selfAnswers) ne répondent jamais à une question qui n'a pas de réponse
// recommandée : sa réponse reste vide, aucune de ses réponses proposées n'y figure ; aucune question recommandée : rien
// à envoyer. Une question dont les réponses ne sont recommandées que dans le doute (deux marquées, une marque dans le
// texte cité « … ») n'a pas de réponse recommandée (parseQuestions) : elle reste aussi à l'utilisateur.
// Sur le vrai principal (Express+, la course finie, l'envoi) : app/controllers/tests/invariants/self-answers.test.ts.
// Protégé : si un test échoue, corriger le code.
//
// Sur les fonctions pures : parseQuestions (questions.md tel que l'écrivent les skills note et conception), selfAnswers.
import { describe, expect, it } from 'vitest';
import { parseQuestions, selfAnswers } from 'core/vibecoder';

// Une question du skill note dont une réponse est recommandée.
const RECOMMENDED = ['## 1. [important] Où ranger le fichier ?', 'Le fichier doit vivre quelque part.',
  '- Dans le projet', '- Dans les données de l’appli (recommandé: rien n’est écrit dans le projet)'].join('\n');
// Une question du skill note sans réponse recommandée : deux options qui se valent.
const OPEN_YES = 'Le bouton bleu';
const OPEN_NO = 'Le bouton rouge';
const OPEN = ['## 2. [important] Quelle couleur pour le bouton ?', 'Les deux se valent.', `- ${OPEN_YES}`, `- ${OPEN_NO}`].join('\n');

describe('Express+ ne tranche pas seul une question sans réponse recommandée', () => {
  it('une question recommandée puis une sans : la seconde reste sans réponse', () => {
    const questions = parseQuestions([RECOMMENDED, '', OPEN, ''].join('\n'));

    const answers = selfAnswers(questions, 'fr');

    // témoin : quelque chose part, pour la question recommandée
    expect(answers).not.toBeNull();
    // la question sans réponse recommandée reçoit une réponse vide
    expect(answers![1]).toEqual('');
  });

  it('une question sans réponse recommandée : aucune de ses réponses proposées ne part', () => {
    const questions = parseQuestions([RECOMMENDED, '', OPEN, ''].join('\n'));

    const sent = (selfAnswers(questions, 'fr') ?? []).join('\n');

    // témoin : la réponse recommandée de la première question part
    expect(sent).toContain('Dans les données de l’appli');
    // la première réponse de la question ouverte ne part pas
    expect(sent).not.toContain(OPEN_YES);
    // la seconde non plus
    expect(sent).not.toContain(OPEN_NO);
  });

  it('que des questions sans réponse recommandée : rien à envoyer', () => {
    const questions = parseQuestions([OPEN, ''].join('\n'));

    const answers = selfAnswers(questions, 'fr');

    // témoin : la question est bien lue
    expect(questions).toHaveLength(1);
    // rien n'est envoyé
    expect(answers).toBeNull();
  });

  it('en anglais, une question sans réponse recommandée : rien à envoyer', () => {
    const questions = parseQuestions(['## 1. [important] Which colour?', '- Blue', '- Red', ''].join('\n'));

    const answers = selfAnswers(questions, 'en');

    // témoin : la question est bien lue
    expect(questions).toHaveLength(1);
    // rien n'est envoyé
    expect(answers).toBeNull();
  });

  // Dans le doute, aucune : deux réponses marquées ne font pas une réponse recommandée.
  it('une question dont deux réponses sont marquées recommandées : rien à envoyer', () => {
    const questions = parseQuestions(['## 1. [important] Où ranger le fichier ?',
      '- Dans le projet (recommandé: plus simple)', '- Dans les données de l’appli (recommandé: plus propre)', ''].join('\n'));

    const answers = selfAnswers(questions, 'fr');

    // témoin : la question est bien lue, avec ses deux réponses
    expect(questions[0].options).toHaveLength(2);
    // rien n'est envoyé
    expect(answers).toBeNull();
  });

  // Une suggestion de la vérification dont l'« Accepter » n'est pas marqué : « (recommandé » n'est que dans le texte cité.
  it('un « Accepter » dont seul le texte cité dit « (recommandé » : rien à envoyer', () => {
    const questions = parseQuestions(['## 1. [important] Dire où vit le fichier ?', 'La note ne le dit pas.',
      '- **Accepter** — *Ce que ça fait, puce 2* : « - le fichier vit dans les données (recommandé: par la doc) »',
      '- **Refuser**', ''].join('\n'));

    const answers = selfAnswers(questions, 'fr');

    // témoin : la question est bien lue, avec ses deux réponses
    expect(questions[0].options).toHaveLength(2);
    // rien n'est envoyé
    expect(answers).toBeNull();
  });
});
