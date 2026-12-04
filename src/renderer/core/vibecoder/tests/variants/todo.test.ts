import { describe, expect, it } from 'vitest';
import { todoBlocked, todoBranch, todoFree, todoHeld, todoPick, todoText } from 'core/vibecoder';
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
    expect(todoBlocked(item({ branch: 'feat/x' }), 'a1', null)).toBe('launched');
    expect(todoBlocked(item({ branch: 'feat/x' }), null, null)).toBe('launched');
  });
  it('aucun agent sur la base : noBase', () => {
    expect(todoBlocked(item(), null, null)).toBe('noBase');
  });
  it('pas lancé, un agent sur la base : cliquable', () => {
    expect(todoBlocked(item(), 'a1', null)).toBeNull();
  });
});

describe('todoPick : le clic sur l’élément d’un rang', () => {
  const todo = { items: [item(), item({ title: 'Lancé', branch: 'feat/x' })], onBase: 'a1', root: null };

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
    expect(todoBlocked(item({ waits: 'Autre' }), 'a1', null)).toBe('waits');
    expect(todoBlocked(item({ waits: 'Autre' }), null, 'r')).toBe('waits');
  });
  it('lancé avant waits : la branche se dit', () => {
    expect(todoBlocked(item({ branch: 'feat/x', waits: 'Autre' }), 'a1', null)).toBe('launched');
  });
  it('onBase null, root présent : cliquable', () => {
    expect(todoBlocked(item(), null, 'r')).toBeNull();
  });
  it('onBase et root null : noBase', () => {
    expect(todoBlocked(item(), null, null)).toBe('noBase');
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

describe('todoHeld : la carte tenue vaut encore', () => {
  const todo = { items: [item(), item({ title: 'Autre' })], onBase: null, root: 'r' };
  const hold = { rank: 0, text: 'Corriger le bip\nIl claque au démarrage.' };

  it('l’élément du rang a le même texte : oui', () => {
    expect(todoHeld(todo, hold)).toBe(true);
  });
  it('le rang porte un autre texte (liste décalée) : non', () => {
    expect(todoHeld({ ...todo, items: [todo.items[1], todo.items[0]] }, hold)).toBe(false);
    expect(todoHeld({ ...todo, items: [item({ context: 'Autre phrase.' })] }, hold)).toBe(false);
  });
  it('rang disparu ou liste absente : non', () => {
    expect(todoHeld({ ...todo, items: [] }, hold)).toBe(false);
    expect(todoHeld(undefined, hold)).toBe(false);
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

// Une liste plate : un groupe, puis ses sous-tâches ; les sous-tâches d'un groupe qui attend héritent de son waits.
const sub = (title: string, over: Partial<VibeTodo> = {}): VibeTodo =>
  item({ title, context: `Phrase de ${title}.`, kind: 'sub', ...over });
const group = (over: Partial<VibeTodo> = {}): VibeTodo =>
  item({ title: 'Groupe', context: 'Le groupe.', kind: 'group', ...over });
const GROUP_TEXT = 'Groupe\nLe groupe.\n- A : Phrase de A.\n- C : Phrase de C.';
const list = [group(), sub('A'), sub('B', { branch: 'feat/b' }), sub('C'), sub('D', { waits: 'Autre' })];
const todo = { items: list, onBase: 'a1', root: null };

describe('todoFree : les sous-tâches libres d’un groupe', () => {
  it('ni lancées ni en attente, dans l’ordre', () => {
    expect(todoFree(list, 0).map((s) => s.title)).toEqual(['A', 'C']);
  });
  it('s’arrête au prochain élément : une tâche simple, un autre groupe', () => {
    const items = [group(), sub('A'), item({ title: 'Simple' }), sub('Z'), group({ title: 'G2' }), sub('E')];
    expect(todoFree(items, 0).map((s) => s.title)).toEqual(['A']);
    expect(todoFree(items, 4).map((s) => s.title)).toEqual(['E']);
  });
  it('un groupe en fin de liste, ou sans sous-tâche : aucune', () => {
    expect(todoFree([item(), group()], 1)).toEqual([]);
    expect(todoFree([group(), item()], 0)).toEqual([]);
  });
  it('pas un groupe : aucune', () => {
    expect(todoFree(list, 1)).toEqual([]);
    expect(todoFree([item(), sub('A')], 0)).toEqual([]);
  });
  it('rang inconnu, négatif ou pas un entier : aucune', () => {
    expect(todoFree(list, 9)).toEqual([]);
    expect(todoFree(list, -1)).toEqual([]);
    expect(todoFree(list, 0.5)).toEqual([]);
  });
});

describe('todoText : un groupe', () => {
  it('son titre, sa phrase, puis une ligne par sous-tâche libre', () => {
    expect(todoText(list[0], todoFree(list, 0))).toBe(GROUP_TEXT);
  });
  it('une sous-tâche sans phrase : son titre seul', () => {
    expect(todoText(group(), [sub('A', { context: '' })])).toBe('Groupe\nLe groupe.\n- A');
  });
  it('un groupe sans phrase', () => {
    expect(todoText(group({ context: '' }), [sub('A')])).toBe('Groupe\n- A : Phrase de A.');
  });
  it('une tâche ou une sous-tâche : comme avant', () => {
    expect(todoText(item())).toBe('Corriger le bip\nIl claque au démarrage.');
    expect(todoText(list[1])).toBe('A\nPhrase de A.');
  });
});

describe('todoBlocked : un groupe', () => {
  it('sans sous-tâche libre : noFree', () => {
    expect(todoBlocked(group(), 'a1', null, 0)).toBe('noFree');
  });
  it('avec des sous-tâches libres : cliquable', () => {
    expect(todoBlocked(group(), 'a1', null, 2)).toBeNull();
  });
  it('qui attend : waits, avant noFree', () => {
    expect(todoBlocked(group({ waits: 'Autre' }), 'a1', null, 0)).toBe('waits');
  });
  it('libres mais ni agent ni racine : noBase', () => {
    expect(todoBlocked(group(), null, null, 2)).toBe('noBase');
  });
});

describe('todoPick : un groupe, une sous-tâche', () => {
  it('un groupe : le texte du groupe', () => {
    expect(todoPick(todo, 0, 'a1')).toEqual({ text: GROUP_TEXT, show: null });
  });
  it('un groupe, aucun agent sur la base : la racine, la branche tirée du titre du groupe', () => {
    expect(todoPick({ ...todo, onBase: null, root: 'r' }, 0, null))
      .toEqual({ text: GROUP_TEXT, show: 'r', branch: 'groupe' });
  });
  it('un groupe sans sous-tâche libre : null', () => {
    expect(todoPick({ ...todo, items: [group(), sub('B', { branch: 'feat/b' })] }, 0, 'a1')).toBeNull();
    expect(todoPick({ ...todo, items: [group()] }, 0, 'a1')).toBeNull();
  });
  it('un groupe qui attend : null', () => {
    expect(todoPick({ ...todo, items: [group({ waits: 'Autre' }), sub('A', { waits: 'Autre' })] }, 0, 'a1')).toBeNull();
  });
  it('une sous-tâche libre : son texte seul', () => {
    expect(todoPick(todo, 1, 'a1')).toEqual({ text: 'A\nPhrase de A.', show: null });
  });
  it('une sous-tâche lancée ou en attente : null', () => {
    expect(todoPick(todo, 2, 'a1')).toBeNull();
    expect(todoPick(todo, 4, 'a1')).toBeNull();
  });
  it('une liste sans groupe : comme avant', () => {
    expect(todoPick({ items: [item()], onBase: 'a1', root: null }, 0, 'a1'))
      .toEqual({ text: 'Corriger le bip\nIl claque au démarrage.', show: null });
  });
});

// Issues GitHub (note 0.16.0-a-faire-issues-github) : les éléments portent leur numéro.
describe('todoText : une issue', () => {
  const issue = (n: number, title: string, over: Partial<VibeTodo> = {}): VibeTodo =>
    item({ title, context: `Phrase de ${title}.`, issue: n, ...over });
  const isub = (n: number, title: string, over: Partial<VibeTodo> = {}): VibeTodo =>
    issue(n, title, { kind: 'sub', ...over });
  const igroup = (over: Partial<VibeTodo> = {}): VibeTodo => issue(12, 'Groupe', { kind: 'group', ...over });
  const WHOLE = '#12 Groupe\nPhrase de Groupe.\n- #13 A : Phrase de A.\n- #14 B : Phrase de B.';

  it('une issue : « #42 Titre » puis sa phrase', () => {
    expect(todoText(issue(42, 'Corriger'))).toBe('#42 Corriger\nPhrase de Corriger.');
    expect(todoText(issue(42, 'Corriger', { context: '' }))).toBe('#42 Corriger');
  });
  it('un groupe entier : son numéro, puis « - #13 … » par sous-issue libre', () => {
    expect(todoText(igroup(), [isub(13, 'A'), isub(14, 'B')], true)).toBe(WHOLE);
    expect(todoText(igroup(), [isub(13, 'A', { context: '' })], true)).toBe('#12 Groupe\nPhrase de Groupe.\n- #13 A');
  });
  it('un groupe dont une sous-issue attend : sans son numéro', () => {
    expect(todoText(igroup(), [isub(13, 'A')], false))
      .toBe('Groupe\nPhrase de Groupe.\n- #13 A : Phrase de A.');
    expect(todoText(igroup(), [isub(13, 'A')])).toBe('Groupe\nPhrase de Groupe.\n- #13 A : Phrase de A.');
  });
  it('une sous-issue seule : son numéro', () => {
    expect(todoText(isub(13, 'A'))).toBe('#13 A\nPhrase de A.');
  });
  it('todoPick : un groupe d’issues, whole d’après ses sous-issues', () => {
    const items = [igroup(), isub(13, 'A'), isub(14, 'B')];
    const at = (list: VibeTodo[], rank = 0) => todoPick({ items: list, onBase: 'a1', root: null }, rank, 'a1')?.text;
    expect(at(items)).toBe(WHOLE);
    // une sous-issue lancée ou en attente : le groupe sans son numéro
    expect(at([igroup(), isub(13, 'A'), isub(14, 'B', { branch: 'feat/b' })]))
      .toBe('Groupe\nPhrase de Groupe.\n- #13 A : Phrase de A.');
    expect(at([igroup(), isub(13, 'A'), isub(14, 'B', { waits: 'Autre' })]))
      .toBe('Groupe\nPhrase de Groupe.\n- #13 A : Phrase de A.');
    // les sous-issues d'un autre groupe plus loin ne comptent pas
    expect(at([igroup(), isub(13, 'A'), issue(20, 'Simple'), isub(21, 'Z', { branch: 'x' })])).toBe(
      '#12 Groupe\nPhrase de Groupe.\n- #13 A : Phrase de A.');
    expect(at(items, 1)).toBe('#13 A\nPhrase de A.');
  });
  it('todoHeld : suit le numéro du groupe', () => {
    const items = [igroup(), isub(13, 'A'), isub(14, 'B')];
    const view = { items, onBase: 'a1', root: null };
    expect(todoHeld(view, { rank: 0, text: WHOLE })).toBe(true);
    expect(todoHeld({ ...view, items: [items[0], items[1], { ...items[2], waits: 'Autre' }] }, { rank: 0, text: WHOLE })).toBe(false);
  });
  it('un élément du fichier : comme avant', () => {
    expect(todoText(item(), undefined, true)).toBe('Corriger le bip\nIl claque au démarrage.');
    expect(todoText(group(), [sub('A')], true)).toBe('Groupe\nLe groupe.\n- A : Phrase de A.');
  });
});

describe('todoHeld : un groupe', () => {
  const hold = { rank: 0, text: GROUP_TEXT };
  it('les mêmes sous-tâches libres : oui', () => {
    expect(todoHeld(todo, hold)).toBe(true);
  });
  it('une sous-tâche libérée entre-temps : non', () => {
    const freed = list.map((s) => (s.title === 'D' ? { ...s, waits: undefined } : s));
    expect(todoHeld({ ...todo, items: freed }, hold)).toBe(false);
  });
  it('une sous-tâche lancée ou retirée entre-temps : non', () => {
    expect(todoHeld({ ...todo, items: list.map((s) => (s.title === 'A' ? { ...s, branch: 'feat/a' } : s)) }, hold)).toBe(false);
    expect(todoHeld({ ...todo, items: list.filter((s) => s.title !== 'C') }, hold)).toBe(false);
  });
});
