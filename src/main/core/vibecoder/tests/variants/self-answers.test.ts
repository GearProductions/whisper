// Variants de selfAnswers (note 0.16.0, Express+) : les réponses envoyées seules, la recommandée mot pour mot + la marque.
import { describe, expect, it } from 'vitest';
import type { VibeQuestion } from 'shared/bridge';
import { selfAnswers } from 'core/vibecoder';

const q = (n: number, options: string[], recommended?: number): VibeQuestion =>
  ({ n, text: `Question ${n} ?`, options, ...(recommended === undefined ? {} : { recommended }) });
const MARK_FR = " — décidé seul par l'agent (Express+)";
const MARK_EN = ' — decided by the agent alone (Express+)';

describe('selfAnswers', () => {
  it('deux questions recommandées : leurs réponses marquées, dans l’ordre', () => {
    expect(selfAnswers([q(1, ['A', 'B'], 1), q(2, ['C', 'D'], 0)], 'fr')).toEqual([`B${MARK_FR}`, `C${MARK_FR}`]);
  });

  it('une recommandée, une sans : la marquée puis \'\'', () => {
    expect(selfAnswers([q(1, ['A', 'B'], 0), q(2, ['C', 'D'])], 'fr')).toEqual([`A${MARK_FR}`, '']);
  });

  it('une sans puis une recommandée : \'\' puis la marquée (l’ordre des questions est gardé)', () => {
    expect(selfAnswers([q(1, ['A', 'B']), q(2, ['C', 'D'], 1)], 'fr')).toEqual(['', `D${MARK_FR}`]);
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

  it('ne modifie pas les questions reçues', () => {
    const questions = [q(1, ['A', 'B'], 0)];

    selfAnswers(questions, 'fr');

    expect(questions).toEqual([q(1, ['A', 'B'], 0)]);
  });
});
