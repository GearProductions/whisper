// Variants de selfAnswers (note 0.16.0, Express+) : les réponses envoyées seules, la recommandée mot pour mot + la marque.
import { describe, expect, it } from 'vitest';
import type { VibeQuestion } from 'shared/bridge';
import { selfAnswers } from 'core/vibecoder';

const q = (n: number, options: string[], recommended?: number): VibeQuestion =>
  ({ n, text: `Question ${n} ?`, options, ...(recommended === undefined ? {} : { recommended }) });
const MARK_FR = " — décidé seul par l'agent (Express+)";
const MARK_EN = ' — decided by the agent alone (Express+)';

describe('selfAnswers', () => {  it.each<[string, () => unknown, unknown]>([
    ['deux questions recommandées : leurs réponses marquées, dans l’ordre', () => selfAnswers([q(1, ['A', 'B'], 1), q(2, ['C', 'D'], 0)], 'fr'), [`B${MARK_FR}`, `C${MARK_FR}`]],
    ['une recommandée, une sans : la marquée puis \'\'', () => selfAnswers([q(1, ['A', 'B'], 0), q(2, ['C', 'D'])], 'fr'), [`A${MARK_FR}`, '']],
    ['une sans puis une recommandée : \'\' puis la marquée (l’ordre des questions est gardé)', () => selfAnswers([q(1, ['A', 'B']), q(2, ['C', 'D'], 1)], 'fr'), ['', `D${MARK_FR}`]],
  ])('%s', (_, actual, expected) => {
    expect(actual()).toEqual(expected);
  });

  it('aucune recommandée : null', () => {
    expect(selfAnswers([q(1, ['A', 'B']), q(2, ['C', 'D'])], 'fr')).toBeNull();
  });

  it('aucune question : null', () => {
    expect(selfAnswers([], 'fr')).toBeNull();
  });

  it('en anglais : « — decided by the agent alone (Express+) »', () => {
    expect(selfAnswers([q(1, ['A', 'B'], 0)], 'en')).toEqual([`A${MARK_EN}`]);
  });

  it('un « Accepter » recommandé : sa ligne entière, puis la marque', () => {
    const accept = '**Accepter** — *Ce que ça fait, puce 2* : « - le fichier vit dans les données »';

    expect(selfAnswers([q(1, [accept, '**Refuser**'], 0)], 'fr')).toEqual([`${accept}${MARK_FR}`]);
  });

  // Hors de la note : un rang qui ne désigne aucune option n'est pas une recommandation, rien ne part.
  it('un rang recommandé hors des options : traité comme sans recommandée', () => {
    expect(selfAnswers([q(1, ['A', 'B'], 5)], 'fr')).toBeNull();
    expect(selfAnswers([q(1, ['A', 'B'], -1)], 'fr')).toBeNull();
  });

  // Fichiers protégés (note 0.16.0-parcours-entre-tickets) : jamais de réponse seule, recommandée ou non.
  describe('questions qui touchent un fichier protégé', () => {
    const ordinary = q(1, ['A', 'B'], 0);
    const withText = (text: string, options: string[], extra: Partial<VibeQuestion> = {}): VibeQuestion =>
      ({ ...q(2, options, 0), text, ...extra });

    it('channels.ts cité dans une réponse, pas dans le titre : \'\'', () => {
      const p = withText('Comment la page joint-elle la commande ?', ['Déclarer dans src/shared/bridge/channels.ts', 'Passer par la CLI']);

      expect(selfAnswers([ordinary, p], 'fr')).toEqual([`A${MARK_FR}`, '']);
    });

    it('« tests/invariants » dans le contexte seul : \'\'', () => {
      const p = withText('Que faire du cas vert ? Le cas de src/core/hello/tests/invariants/hello.test.ts reste vert.', ['Le réécrire', 'Le garder'],
        { title: 'Que faire du cas vert ?', context: 'Le cas de src/core/hello/tests/invariants/hello.test.ts reste vert.' });

      expect(selfAnswers([ordinary, p], 'fr')).toEqual([`A${MARK_FR}`, '']);
    });

    it('une protégée et une autre recommandée : \'\' puis la marquée', () => {
      const p = withText('Exposer la lecture dans src/preload/panel.ts ?', ['Oui', 'Non']);

      expect(selfAnswers([p, { ...ordinary, n: 3 }], 'fr')).toEqual(['', `A${MARK_FR}`]);
    });

    it('seule question protégée : null', () => {
      expect(selfAnswers([withText('Exposer dans src/preload/panel.ts ?', ['Oui', 'Non'])], 'fr')).toBeNull();
    });

    it.each([
      ['« protected test » en anglais', 'Relax the protected test of the proof?'],
      ['« protected tests » au pluriel', 'Relax the protected tests?'],
      ['« test protégé » en français', 'Assouplir le test protégé de la preuve ?'],
      ['« tests protégés » au pluriel', 'Assouplir les tests protégés ?'],
      ['majuscules et sans accent', 'Assouplir le TEST PROTEGE ?'],
      ['« src/preload » sans barre finale', 'Que change src/preload ?'],
      ['« tests/invariants » sans barre finale', 'Corriger tests/invariants ?'],
      ['chemin à l’envers (Windows)', 'Corriger src\\preload\\panel.ts ?'],
    ])('%s : \'\'', (_, text) => {
      expect(selfAnswers([ordinary, withText(text, ['Oui', 'Non'])], 'en')).toEqual([`A${MARK_EN}`, '']);
    });

    it('la recommandée seule cite le chemin : \'\'', () => {
      const p = withText('Où ranger ?', ['Dans le projet', 'Dans src/shared/bridge/channels.ts']);

      expect(selfAnswers([ordinary, { ...p, recommended: 1 }], 'fr')).toEqual([`A${MARK_FR}`, '']);
    });

    it('une question ordinaire qui parle de tests ou de ponts sans les protégés : marquée', () => {
      const p = withText('Ajouter un test de plus au pont de la page, dans src/renderer ?', ['Oui', 'Non']);

      expect(selfAnswers([p], 'fr')).toEqual([`Oui${MARK_FR}`]);
    });
  });

  it('ne modifie pas les questions reçues', () => {
    const questions = [q(1, ['A', 'B'], 0)];

    selfAnswers(questions, 'fr');

    expect(questions).toEqual([q(1, ['A', 'B'], 0)]);
  });
});
