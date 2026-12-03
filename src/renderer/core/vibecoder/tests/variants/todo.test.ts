import { describe, expect, it } from 'vitest';
import { todoBlocked, todoPick, todoText } from 'core/vibecoder';
import type { VibeTodo } from 'technicals/bridge';

const item = (over: Partial<VibeTodo> = {}): VibeTodo => (
  { title: 'Corriger le bip', context: 'Il claque au démarrage.', source: 'défaut', branch: null, ...over }
);

describe('todoText : ce qui remplit le champ', () => {
  it('le titre, puis sa phrase de contexte', () => {
    expect(todoText(item())).toBe('Corriger le bip\nIl claque au démarrage.');
  });
  it('sans contexte : le titre seul', () => {
    expect(todoText(item({ context: '' }))).toBe('Corriger le bip');
  });
  it('un contexte d’espaces : le titre seul', () => {
    expect(todoText(item({ context: '  ' }))).toBe('Corriger le bip');
  });
});

describe('todoBlocked : pourquoi un élément est grisé', () => {
  it('une branche : lancé, même sans agent sur la base', () => {
    expect(todoBlocked(item({ branch: 'feat/x' }), 'a1')).toBe('launched');
    expect(todoBlocked(item({ branch: 'feat/x' }), null)).toBe('launched');
  });
  it('aucun agent sur la base : noBase', () => {
    expect(todoBlocked(item(), null)).toBe('noBase');
  });
  it('pas lancé, un agent sur la base : cliquable', () => {
    expect(todoBlocked(item(), 'a1')).toBeNull();
  });
});

describe('todoPick : le clic sur l’élément d’un rang', () => {
  const todo = { items: [item(), item({ title: 'Lancé', branch: 'feat/x' })], onBase: 'a1' };

  it('l’affiché est sur la base : rien à montrer', () => {
    expect(todoPick(todo, 0, 'a1')).toEqual({ rank: 0, text: 'Corriger le bip\nIl claque au démarrage.', show: null });
  });
  it('un autre est sur la base : on le montre d’abord', () => {
    expect(todoPick(todo, 0, 'a2')).toEqual({ rank: 0, text: 'Corriger le bip\nIl claque au démarrage.', show: 'a1' });
    expect(todoPick(todo, 0, null)?.show).toBe('a1');
  });
  it('grisé : lancé, ou aucun agent sur la base', () => {
    expect(todoPick(todo, 1, 'a1')).toBeNull();
    expect(todoPick({ ...todo, onBase: null }, 0, 'a1')).toBeNull();
  });
  it('rang inconnu, négatif ou pas un entier, liste absente : null', () => {
    expect(todoPick(todo, 2, 'a1')).toBeNull();
    expect(todoPick(todo, -1, 'a1')).toBeNull();
    expect(todoPick(todo, 0.5, 'a1')).toBeNull();
    expect(todoPick(undefined, 0, 'a1')).toBeNull();
  });
});
