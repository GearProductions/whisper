import { describe, expect, it } from 'vitest';
import { CONTEXT_MAX, ISSUES_FILE, TODO_MAX, issueTodo, parseLaunched, withLaunched, withoutClosed } from 'core/vibecoder';

const issue = (number: number, title: string, body = '') => ({ number, title, body });
const none = new Map<number, string>();
const shape = (items: ReturnType<typeof issueTodo>) => items.map((i) => [i.issue, i.kind ?? null]);

describe('issueTodo', () => {
  it('des issues sans « - [ ] #n » : des tâches simples, dans l’ordre de GitHub', () => {
    const items = issueTodo([issue(9, 'Neuf'), issue(3, 'Trois', 'du texte')], none);
    expect(items).toEqual([
      { issue: 9, title: 'Neuf', context: '', branch: null },
      { issue: 3, title: 'Trois', context: 'du texte', branch: null },
    ]);
  });

  it('un groupe : ses sous-issues ouvertes à sa suite, dans l’ordre de ses lignes, absentes de leur place', () => {
    const items = issueTodo([
      issue(1, 'A'), issue(2, 'Groupe', 'Intro\n- [ ] #4\n- [ ] #1'), issue(3, 'B'), issue(4, 'C'),
    ], none);
    expect(shape(items)).toEqual([[2, 'group'], [4, 'sub'], [1, 'sub'], [3, null]]);
  });

  it('une ligne « - [x] #n » compte comme une ligne de groupe', () => {
    const items = issueTodo([issue(1, 'G', '- [x] #2'), issue(2, 'S')], none);
    expect(shape(items)).toEqual([[1, 'group'], [2, 'sub']]);
  });

  it('une sous-issue fermée (absente) : ni montrée ni comptée', () => {
    const items = issueTodo([issue(1, 'G', '- [ ] #2\n- [ ] #3'), issue(3, 'S')], none);
    expect(shape(items)).toEqual([[1, 'group'], [3, 'sub']]);
  });

  it('un groupe sans sous-issue ouverte : reste un groupe', () => {
    const items = issueTodo([issue(1, 'G', '- [ ] #2'), issue(5, 'T')], none);
    expect(shape(items)).toEqual([[1, 'group'], [5, null]]);
  });

  it('une sous-issue de deux groupes : sous le premier seulement', () => {
    const items = issueTodo([issue(1, 'G1', '- [ ] #3'), issue(2, 'G2', '- [ ] #3'), issue(3, 'S')], none);
    expect(shape(items)).toEqual([[1, 'group'], [3, 'sub'], [2, 'group']]);
  });

  it('une sous-issue avant son groupe chez GitHub : sous son groupe tout de même', () => {
    const items = issueTodo([issue(3, 'S'), issue(1, 'G', '- [ ] #3')], none);
    expect(shape(items)).toEqual([[1, 'group'], [3, 'sub']]);
  });

  it('Dépend de : #n ouverte : waits « #n titre » ; fermée : rien', () => {
    const items = issueTodo([issue(1, 'Un', 'Dépend de : #2'), issue(2, 'Deux'), issue(3, 'Trois', 'Dépend de : #99')], none);
    expect(items[0].waits).toBe('#2 Deux');
    expect(items[2]).not.toHaveProperty('waits');
  });

  it('Dépend de : la première encore ouverte, plusieurs lignes ou plusieurs numéros sur une ligne', () => {
    const issues = [issue(1, 'Un', 'Dépend de : #9\nDépend de : #3, #2'), issue(2, 'Deux'), issue(3, 'Trois')];
    expect(issueTodo(issues, none)[0].waits).toBe('#3 Trois');
  });

  it('Dépend de sous un groupe : waits sur ses sous-issues aussi (les leurs d’abord)', () => {
    const items = issueTodo([
      issue(1, 'G', '- [ ] #2\n- [ ] #3\nDépend de : #4'), issue(2, 'S1', 'Dépend de : #3'), issue(3, 'S2'), issue(4, 'Autre'),
    ], none);
    expect(items.map((i) => i.waits)).toEqual(['#4 Autre', '#3 S2', '#4 Autre', undefined]);
  });

  it('une issue qui dépend d’elle-même : rien de spécial, elle attend', () => {
    expect(issueTodo([issue(1, 'Un', 'Dépend de : #1')], none)[0].waits).toBe('#1 Un');
  });

  it('context : le texte sans ces lignes, en une ligne bornée', () => {
    const body = 'Un\r\n\r\n  deux  \n- [ ] #2\nDépend de : #2\n- [ ] #abc\n';
    const [item] = issueTodo([issue(1, 'G', body), issue(2, 'S')], none);
    expect(item.context).toBe('Un deux - [ ] #abc');
    const [long] = issueTodo([issue(1, 'L', `${'x'.repeat(CONTEXT_MAX)}\ny`)], none);
    expect(long.context).toHaveLength(CONTEXT_MAX);
  });

  it('CRLF : les lignes de groupe et de dépendance sont lues', () => {
    const items = issueTodo([issue(1, 'G', 'a\r\n- [ ] #2\r\nDépend de : #3\r\n'), issue(2, 'S'), issue(3, 'D')], none);
    expect(shape(items)).toEqual([[1, 'group'], [2, 'sub'], [3, null]]);
    expect(items[0].waits).toBe('#3 D');
  });

  it('« - [ ] #n » vers elle-même : ignorée, ni sous-issue ni groupe', () => {
    const [item] = issueTodo([issue(1, 'Un', 'x\n- [ ] #1')], none);
    expect(item).toEqual({ issue: 1, title: 'Un', context: 'x', branch: null });
  });

  it('un groupe qui en liste un autre : l’autre est une sous-issue, ses propres lignes ne comptent plus', () => {
    const items = issueTodo([issue(1, 'A', '- [ ] #2'), issue(2, 'B', '- [ ] #3'), issue(3, 'C')], none);
    expect(shape(items)).toEqual([[1, 'group'], [2, 'sub'], [3, null]]);
    const reverse = issueTodo([issue(2, 'B', '- [ ] #3'), issue(1, 'A', '- [ ] #2'), issue(3, 'C')], none);
    expect(shape(reverse)).toEqual([[1, 'group'], [2, 'sub'], [3, null]]);
  });

  it('deux groupes qui se listent : chaque issue une seule fois, aucune perdue', () => {
    const items = issueTodo([issue(1, 'A', '- [ ] #2'), issue(2, 'B', '- [ ] #1')], none);
    expect(shape(items)).toEqual([[1, 'group'], [2, 'sub']]);
  });

  it('un numéro listé deux fois dans le même groupe : montré une fois', () => {
    const items = issueTodo([issue(1, 'G', '- [ ] #2\n- [x] #2\n- [ ] #2'), issue(2, 'S')], none);
    expect(shape(items)).toEqual([[1, 'group'], [2, 'sub']]);
  });

  it('« #abc » ou « - [ ] # » : du contexte, pas une ligne de groupe', () => {
    const [item] = issueTodo([issue(1, 'T', '- [ ] #abc\n- [ ] #')], none);
    expect(item.kind).toBeUndefined();
    expect(item.context).toBe('- [ ] #abc - [ ] #');
  });

  it('issue, title ; branch d’après launched, sinon null', () => {
    const items = issueTodo([issue(7, '  Sept  '), issue(8, 'Huit')], new Map([[7, 'feat/sept']]));
    expect(items.map((i) => [i.issue, i.title, i.branch])).toEqual([[7, 'Sept', 'feat/sept'], [8, 'Huit', null]]);
  });

  it('une sous-issue lancée porte sa branche', () => {
    const items = issueTodo([issue(1, 'G', '- [ ] #2'), issue(2, 'S')], new Map([[2, 'b']]));
    expect(items.map((i) => i.branch)).toEqual([null, 'b']);
  });

  it('au plus TODO_MAX éléments, mais les dépendances se cherchent parmi toutes les issues', () => {
    const issues = Array.from({ length: TODO_MAX + 5 }, (_, i) => issue(i + 1, `T${i + 1}`));
    issues[0] = issue(1, 'T1', `Dépend de : #${TODO_MAX + 5}`);
    const items = issueTodo(issues, none);
    expect(items).toHaveLength(TODO_MAX);
    expect(items[0].waits).toBe(`#${TODO_MAX + 5} T${TODO_MAX + 5}`);
  });

  it('le texte reste du texte : aucune transformation du HTML', () => {
    const [item] = issueTodo([issue(1, '<b>x</b>', '<img src=x onerror=alert(1)>')], none);
    expect(item.title).toBe('<b>x</b>');
    expect(item.context).toBe('<img src=x onerror=alert(1)>');
  });
});

describe('ISSUES_FILE', () => {
  it('le nom du fichier des issues lancées', () => {
    expect(ISSUES_FILE).toBe('a-faire-issues.md');
  });
});

describe('parseLaunched', () => {
  it('« #n → branche » lues, espaces autour de la flèche et fins de ligne admis', () => {
    const m = parseLaunched('#12 → feat/a\r\n#7→fix/b  \n  #3   →   x/y z\n');
    expect([...m]).toEqual([[12, 'feat/a'], [7, 'fix/b'], [3, 'x/y z']]);
  });

  it('mal formées ignorées', () => {
    const m = parseLaunched('texte\n#abc → b\n# → b\n#4 →\n#5 -> b\n12 → b\n#0 → b\n#8 → ok\n');
    expect([...m]).toEqual([[8, 'ok']]);
  });

  it('un numéro deux fois : la première', () => {
    expect(parseLaunched('#1 → a\n#1 → b\n').get(1)).toBe('a');
  });

  it('texte vide : rien', () => {
    expect(parseLaunched('').size).toBe(0);
  });
});

describe('withLaunched', () => {
  it('une ligne par numéro pas encore lancé, à la suite', () => {
    expect(withLaunched('', [3, 4], 'b')).toBe('#3 → b\n#4 → b\n');
    expect(withLaunched('#1 → a\n', [3], ' b ')).toBe('#1 → a\n#3 → b\n');
    expect(withLaunched('#1 → a', [3], 'b')).toBe('#1 → a\n#3 → b\n');
  });

  it('un numéro déjà lancé : pas réécrit ; tous lancés : null', () => {
    expect(withLaunched('#1 → a\n', [1, 2], 'b')).toBe('#1 → a\n#2 → b\n');
    expect(withLaunched('#1 → a\n', [1], 'b')).toBeNull();
  });

  it('un numéro deux fois dans numbers : une seule ligne', () => {
    expect(withLaunched('', [2, 2], 'b')).toBe('#2 → b\n');
  });

  it('CRLF : la fin de ligne du fichier est gardée', () => {
    expect(withLaunched('#1 → a\r\n', [2], 'b')).toBe('#1 → a\r\n#2 → b\r\n');
  });

  it('aucun numéro, branche vide ou sur deux lignes : null', () => {
    expect(withLaunched('', [], 'b')).toBeNull();
    expect(withLaunched('', [1], '  ')).toBeNull();
    expect(withLaunched('', [1], 'a\nb')).toBeNull();
    expect(withLaunched('', [1], 'a\rb')).toBeNull();
  });
});

describe('withoutClosed', () => {
  it('retire les numéros absents de open, garde le reste tel quel', () => {
    const text = '#1 → a\nnote libre\n#2 → b\n#1 → c\n#3 → d\n';
    expect(withoutClosed(text, [2, 3])).toBe('note libre\n#2 → b\n#3 → d\n');
  });

  it('aucun à retirer : null', () => {
    expect(withoutClosed('#1 → a\nnote\n', [1])).toBeNull();
    expect(withoutClosed('', [])).toBeNull();
    expect(withoutClosed('mal formée → x\n', [])).toBeNull();
  });

  it('tout retiré : un texte vide ; CRLF gardé', () => {
    expect(withoutClosed('#1 → a\n', [])).toBe('');
    expect(withoutClosed('#1 → a\r\n#2 → b\r\n', [2])).toBe('#2 → b\r\n');
  });
});
