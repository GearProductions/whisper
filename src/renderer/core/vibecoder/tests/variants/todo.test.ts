import { describe, expect, it } from 'vitest';
import { todoBlocked, todoBranch, todoPick, todoText } from 'core/vibecoder';
import type { VibeTodo } from 'technicals/bridge';

const item = (over: Partial<VibeTodo> = {}): VibeTodo => (
  { title: 'Corriger le bip', context: 'Il claque au démarrage.', branch: null, ...over }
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
    expect(todoPick(todo, 0, 'a1')).toEqual({ text: 'Corriger le bip\nIl claque au démarrage.', show: null });
  });
  it('un autre est sur la base : on le montre d’abord', () => {
    expect(todoPick(todo, 0, 'a2')).toEqual({ text: 'Corriger le bip\nIl claque au démarrage.', show: 'a1' });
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

describe('todoBlocked : Dépend de et la racine', () => {
  it('waits présent : waits, même avec un agent sur la base', () => {
    expect(todoBlocked(item({ waits: 'Autre' }), 'a1')).toBe('waits');
    expect(todoBlocked(item({ waits: 'Autre' }), null, 'r')).toBe('waits');
  });
  it('lancé avant waits : la branche se dit', () => {
    expect(todoBlocked(item({ branch: 'feat/x', waits: 'Autre' }), 'a1')).toBe('launched');
  });
  it('onBase null, root présent : cliquable', () => {
    expect(todoBlocked(item(), null, 'r')).toBeNull();
  });
  it('onBase et root null (ou absent) : noBase', () => {
    expect(todoBlocked(item(), null, null)).toBe('noBase');
    expect(todoBlocked(item(), null)).toBe('noBase');
  });
});

describe('todoPick : aucun agent sur la base', () => {
  const todo = { items: [item(), item({ title: 'Attend', waits: 'Corriger le bip' })], onBase: null, root: 'r' };
  const TEXT = 'Corriger le bip\nIl claque au démarrage.';

  it('un agent sur la base : comme avant, sans branch', () => {
    const pick = todoPick({ ...todo, onBase: 'a1' }, 0, 'a1');
    expect(pick).toEqual({ text: TEXT, show: null });
    expect('branch' in pick!).toBe(false);
  });
  it('un agent sur la base, root rempli aussi : la base l’emporte', () => {
    expect(todoPick({ ...todo, onBase: 'a1' }, 0, 'a2')).toEqual({ text: TEXT, show: 'a1' });
  });
  it('la racine affichée : show null, branch', () => {
    expect(todoPick(todo, 0, 'r')).toEqual({ text: TEXT, show: null, branch: 'corriger-le-bip' });
  });
  it('la racine pas affichée : show, branch', () => {
    expect(todoPick(todo, 0, 'a2')).toEqual({ text: TEXT, show: 'r', branch: 'corriger-le-bip' });
  });
  it('un élément qui attend : null', () => {
    expect(todoPick(todo, 1, 'r')).toBeNull();
    expect(todoPick({ ...todo, onBase: 'a1' }, 1, 'a1')).toBeNull();
  });
  it('ni agent sur la base ni racine : null', () => {
    expect(todoPick({ ...todo, root: null }, 0, 'r')).toBeNull();
  });
});

describe('todoBranch : un nom de branche tiré du titre', () => {
  it('accents ôtés, minuscules, espaces et signes en tirets', () => {
    expect(todoBranch('Réécrire le menu À propos')).toBe('reecrire-le-menu-a-propos');
    expect(todoBranch('Corriger: le bip (Wayland) / KDE')).toBe('corriger-le-bip-wayland-kde');
  });
  it('pas de tiret au bord ni double', () => {
    expect(todoBranch('  --Un   titre--  ')).toBe('un-titre');
    expect(todoBranch('a ... b')).toBe('a-b');
  });
  it('borné, sans tiret final après la coupe', () => {
    const out = todoBranch('mot '.repeat(100));
    expect(out.length).toBeLessThanOrEqual(50);
    expect(out.endsWith('-')).toBe(false);
    expect(todoBranch('a'.repeat(49) + ' bbb')).toBe('a'.repeat(49));
  });
  it('un titre sans lettre ni chiffre : todo', () => {
    expect(todoBranch('???')).toBe('todo');
    expect(todoBranch('')).toBe('todo');
    expect(todoBranch('日本語')).toBe('todo');
  });
});
