import { describe, expect, it } from 'vitest';
import { answerOf, answersOf, NO_PICK, optionLabel, toggle, write } from 'core/conversation';
import type { Question } from 'technicals/bridge';

const question = (multiSelect: boolean, text = 'Q'): Question =>
  ({ question: text, header: '', multiSelect, options: ['A', 'B', 'C'].map((label) => ({ label, description: '' })) });
const one = question(false);
const many = question(true);

describe('toggle', () => {
  it('une seule réponse : la dernière cliquée, recliquée elle s\'enlève ; le texte libre s\'efface', () => {
    const a = toggle(one, { labels: [], free: 'libre' }, 'A');
    expect(a).toEqual({ labels: ['A'], free: '' });
    expect(toggle(one, a, 'B').labels).toEqual(['B']);
    expect(toggle(one, a, 'A').labels).toEqual([]);
  });

  it('plusieurs : dans l\'ordre proposé, le texte libre gardé', () => {
    const p = toggle(many, toggle(many, { labels: [], free: 'x' }, 'C'), 'A');
    expect(p).toEqual({ labels: ['A', 'C'], free: 'x' });
    expect(toggle(many, p, 'A').labels).toEqual(['C']);
  });
});

it('write : remplace le choix quand une seule réponse est possible', () => {
  expect(write(one, { labels: ['A'], free: '' }, 'libre')).toEqual({ labels: [], free: 'libre' });
  expect(write(one, { labels: ['A'], free: '' }, ' ').labels).toEqual(['A']);
  expect(write(many, { labels: ['A'], free: '' }, 'libre').labels).toEqual(['A']);
});

describe('les réponses', () => {
  it('answerOf : les libellés puis le texte libre, joints par « , »', () => {
    expect(answerOf({ labels: ['A', 'B'], free: ' autre ' })).toBe('A, B, autre');
    expect(answerOf(NO_PICK)).toBe('');
  });

  it('answersOf : null tant qu\'une question n\'a pas de réponse', () => {
    const qs = [question(false, 'Q1'), question(true, 'Q2')];
    expect(answersOf(qs, { Q1: { labels: ['A'], free: '' } })).toBeNull();
    expect(answersOf(qs, { Q1: { labels: ['A'], free: '' }, Q2: { labels: ['B', 'C'], free: '' } })).toEqual({ Q1: 'A', Q2: 'B, C' });
  });
});

it('optionLabel : la marque finale, dans les deux langues, est dite à part', () => {
  expect(optionLabel('Garder (recommandé)')).toEqual({ text: 'Garder', recommended: true });
  expect(optionLabel('Keep it (Recommended)')).toEqual({ text: 'Keep it', recommended: true });
  expect(optionLabel('Garder (recommandée : plus simple)')).toEqual({ text: 'Garder', recommended: true });
  expect(optionLabel('Garder (plus lent)')).toEqual({ text: 'Garder (plus lent)', recommended: false });
});
