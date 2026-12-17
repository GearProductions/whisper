import { describe, expect, it } from 'vitest';
import type { VibeTodo } from 'shared/bridge';
import { TITLE_MAX, TODO_FILE, TODO_MAX, parseTodo, todoRule, todoStates, todoTarget, withBranch, withoutBranch } from 'core/vibecoder';

const THREE = [
  'Notes du fichier, avant le premier titre.',
  '',
  '## Réécrire le menu',
  'Le menu est trop long.',
  'Source : demande',
  '',
  '## Corriger le bip',
  'Il double sur Wayland.',
  'Source : défaut',
  'Branche : fix/bip',
  '',
  '## Répondre à la revue',
  'Un nom à changer.',
  'Source : revue',
  '',
].join('\n');

describe('parseTodo', () => {
  it('trois éléments, dans l’ordre : titre, contexte, branche', () => {
    expect(parseTodo(THREE)).toEqual([
      { title: 'Réécrire le menu', context: 'Le menu est trop long.', branch: null, origin: 'request' },
      { title: 'Corriger le bip', context: 'Il double sur Wayland.', branch: 'fix/bip', origin: 'defect' },
      { title: 'Répondre à la revue', context: 'Un nom à changer.', branch: null, origin: 'review' },
    ]);
  });
  it('le texte avant le premier ## est ignoré ; un fichier vide : aucun', () => {
    expect(parseTodo('# Liste\n\nBlabla\n')).toEqual([]);
    expect(parseTodo('')).toEqual([]);
  });
  it('Source : demande, défaut, revue → request, defect, review ; jamais dans le contexte', () => {
    const items = parseTodo('## A\nctx\nSource : demande\n\n## B\nSource : défaut\n\n## C\nSource : revue\n');
    expect(items).toEqual([
      { title: 'A', context: 'ctx', branch: null, origin: 'request' },
      { title: 'B', context: '', branch: null, origin: 'defect' },
      { title: 'C', context: '', branch: null, origin: 'review' },
    ]);
  });
  it('sans ligne Source, ou « Source : autre » : pas d’origin (pas même la clé)', () => {
    const items = parseTodo('## A\nctx\nSource : autre\n\n## B\nctx\n\n## C\nSource :\n\n## D\nSource : constructor\n');
    expect(items).toEqual([{ title: 'A', context: 'ctx', branch: null }, { title: 'B', context: 'ctx', branch: null }, { title: 'C', context: '', branch: null }, { title: 'D', context: '', branch: null }]);
    for (const i of items) expect('origin' in i).toBe(false);
  });
  it('Source : casse, espaces et CRLF admis ; la dernière ligne Source l’emporte', () => {
    expect(parseTodo('## A\r\nSource :  Revue \r\n')[0].origin).toBe('review');
    expect(parseTodo('## A\nSource:DÉFAUT\n')[0].origin).toBe('defect');
    expect(parseTodo('## A\nSource : demande\nSource : revue\n')[0].origin).toBe('review');
  });
  it('au-delà de TODO_MAX éléments : les premiers seulement', () => {
    const text = Array.from({ length: TODO_MAX + 5 }, (_, i) => `## T${i}\nSource : demande\n`).join('\n');
    const items = parseTodo(text);
    expect(items).toHaveLength(TODO_MAX);
    expect(items[0].title).toBe('T0');
    expect(items[TODO_MAX - 1].title).toBe(`T${TODO_MAX - 1}`);
  });
  it('fins de ligne CRLF et espaces de fin de ligne', () => {
    const items = parseTodo('## A  \r\nctx  \r\nSource : revue \r\nBranche : x/y  \r\n');
    expect(items).toEqual([{ title: 'A', context: 'ctx', branch: 'x/y', origin: 'review' }]);
  });
  it('un ## sans titre n’ouvre pas un élément', () => {
    expect(parseTodo('## A\n##\nSource : demande\n')).toHaveLength(1);
  });
  it('un titre et un contexte bornés', () => {
    const [it0] = parseTodo(`## ${'t'.repeat(5000)}\n${'c'.repeat(5000)}\n`);
    expect(it0.title.length).toBeGreaterThan(0);
    expect(it0.title.length).toBeLessThan(500);
    expect(it0.context.length).toBeGreaterThan(0);
    expect(it0.context.length).toBeLessThan(1500);
  });
  it('un contexte sur plusieurs lignes : une seule ligne ; sans contexte : vide', () => {
    expect(parseTodo('## A\nun\ndeux\nSource : demande\n')[0].context).toBe('un deux');
    expect(parseTodo('## A\nSource : demande\n')[0].context).toBe('');
  });
  it('une Branche vide : null', () => {
    expect(parseTodo('## A\nBranche :\n')[0].branch).toBeNull();
  });
});

describe('parseTodo : Dépend de', () => {
  const waits = (text: string) => parseTodo(text).map((i) => i.waits);
  it('un titre de la liste, pas lancé : waits, ce titre', () => {
    expect(waits('## A\nDépend de : B\n\n## B\nctx\n')).toEqual(['B', undefined]);
  });
  it('un élément lancé encore dans la liste : waits', () => {
    expect(waits('## A\nDépend de : B\n\n## B\nBranche : x\n')).toEqual(['B', undefined]);
  });
  it('un titre introuvable : rien n’attend (pas de clé waits)', () => {
    const [a] = parseTodo('## A\nDépend de : Z\n\n## B\n');
    expect(a).toEqual({ title: 'A', context: '', branch: null });
    expect('waits' in a).toBe(false);
  });
  it('deux lignes, la première introuvable : la seconde', () => {
    expect(waits('## A\nDépend de : Z\nDépend de : B\n\n## B\n')[0]).toBe('B');
  });
  it('deux lignes, les deux dans la liste : la première', () => {
    expect(waits('## A\nDépend de : C\nDépend de : B\n\n## B\n\n## C\n')[0]).toBe('C');
  });
  it('lui-même, ou deux éléments l’un de l’autre : waits, sans erreur', () => {
    expect(waits('## A\nDépend de : A\n')).toEqual(['A']);
    expect(waits('## A\nDépend de : B\n\n## B\nDépend de : A\n')).toEqual(['B', 'A']);
  });
  it('la ligne Dépend de n’est ni dans le contexte, ni prise pour Branche', () => {
    const [a] = parseTodo('## A\nctx\nDépend de : B\nSource : demande\n\n## B\n');
    expect(a).toMatchObject({ context: 'ctx', branch: null, waits: 'B' });
  });
  it('CRLF, espaces autour, ligne vide : une dépendance vide ne bloque pas', () => {
    expect(waits('## A\r\nDépend de :  B  \r\nDépend de :\r\n\r\n## B\r\n')[0]).toBe('B');
    expect(waits('## A\nDépend de :\n\n## B\n')[0]).toBeUndefined();
  });
  it('un titre de dépendance trop long : comparé borné', () => {
    const long = 't'.repeat(5000);
    expect(waits(`## A\nDépend de : ${long}\n\n## ${long}\n`)[0]).toBe('t'.repeat(TITLE_MAX));
  });
  it('un titre au-delà de TODO_MAX éléments reste une dépendance', () => {
    const rest = Array.from({ length: TODO_MAX }, (_, i) => `## T${i}\n`).join('\n');
    expect(waits(`## A\nDépend de : Dernier\n\n${rest}\n## Dernier\n`)[0]).toBe('Dernier');
  });
});

describe('withBranch', () => {
  it('la ligne Branche sous le bon élément, le reste intact', () => {
    const out = withBranch(THREE, 'Répondre à la revue', 'fix/nom')!;
    expect(out).toBe(THREE.replace('Source : revue\n', 'Source : revue\nBranche : fix/nom\n'));
    expect(parseTodo(out)[2].branch).toBe('fix/nom');
  });
  it('sous le premier élément : avant le titre suivant', () => {
    const out = withBranch(THREE, 'Réécrire le menu', 'feat/menu')!;
    expect(out.split('\n').slice(2, 7)).toEqual(['## Réécrire le menu', 'Le menu est trop long.', 'Source : demande', 'Branche : feat/menu', '']);
  });
  it('un élément réduit à son titre, sans fin de ligne finale', () => {
    expect(withBranch('## A', 'A', 'b')).toBe('## A\nBranche : b');
  });
  it('CRLF : les fins de ligne gardées', () => {
    expect(withBranch('## A\r\nSource : demande\r\n', 'A', 'b')).toBe('## A\r\nSource : demande\r\nBranche : b\r\n');
  });
  it('titre introuvable ou élément déjà lancé : null', () => {
    expect(withBranch(THREE, 'Inconnu', 'b')).toBeNull();
    expect(withBranch(THREE, 'Corriger le bip', 'b')).toBeNull();
    expect(withBranch('', 'A', 'b')).toBeNull();
  });
  it('deux éléments du même titre : le premier pas lancé', () => {
    const text = '## A\nBranche : un\n\n## A\nSource : demande\n\n## A\nSource : revue\n';
    expect(withBranch(text, 'A', 'deux')).toBe('## A\nBranche : un\n\n## A\nSource : demande\nBranche : deux\n\n## A\nSource : revue\n');
  });
  it('un titre plus long que la borne : retrouvé par son titre borné', () => {
    const text = `## ${'t'.repeat(5000)}\nSource : demande\n`;
    const title = todoTarget(parseTodo(text), 0)!.titles[0];
    expect(withBranch(text, title, 'b')).toContain('Branche : b');
  });
  it('une branche vide ou sur plusieurs lignes : null', () => {
    expect(withBranch(THREE, 'Réécrire le menu', '')).toBeNull();
    expect(withBranch(THREE, 'Réécrire le menu', 'a\n## Faux')).toBeNull();
  });
});

describe('Source : les réécritures laissent le fichier à l’identique', () => {
  const text = '## A\nctx\nSource : défaut\n\n## G\nSource : demande\n\n### S\nSource : revue\n\n### T\n\n## Z\nSource : demande\nBranche : z\n';
  it('withBranch ne touche que la ligne ajoutée', () => {
    expect(withBranch(text, 'A', 'b')).toBe(text.replace('Source : défaut\n', 'Source : défaut\nBranche : b\n'));
    expect(withBranch(text, 'S', 'b', 'G')).toBe(text.replace('Source : revue\n', 'Source : revue\nBranche : b\n'));
  });
  it('withoutBranch ne retire que l’élément livré, avec sa ligne Source', () => {
    expect(withoutBranch(text, 'z')).toBe(text.replace('\n## Z\nSource : demande\nBranche : z\n', ''));
  });
  it('ni l’un ni l’autre ne change l’origin des autres', () => {
    const after = parseTodo(withBranch(text, 'A', 'b')!);
    expect(after.map((i) => i.origin)).toEqual(parseTodo(text).map((i) => i.origin));
  });
});

describe('withoutBranch', () => {
  it('l’élément de la branche retiré, les autres intacts', () => {
    const out = withoutBranch(THREE, 'fix/bip')!;
    expect(parseTodo(out).map((i) => i.title)).toEqual(['Réécrire le menu', 'Répondre à la revue']);
    expect(out).toBe(THREE.replace('## Corriger le bip\nIl double sur Wayland.\nSource : défaut\nBranche : fix/bip\n\n', ''));
  });
  it('le dernier élément, et le texte d’avant gardé', () => {
    const out = withoutBranch('Intro\n\n## A\nBranche : b\n', 'b')!;
    expect(out.startsWith('Intro')).toBe(true);
    expect(parseTodo(out)).toEqual([]);
  });
  it('aucune branche de ce nom : null', () => {
    expect(withoutBranch(THREE, 'autre')).toBeNull();
    expect(withoutBranch(THREE, '')).toBeNull();
    expect(withoutBranch('', 'fix/bip')).toBeNull();
  });
  it('CRLF : les fins de ligne gardées', () => {
    expect(withoutBranch('## A\r\nBranche : b\r\n\r\n## B\r\nSource : demande\r\n', 'b')).toBe('## B\r\nSource : demande\r\n');
  });
});

describe('todoRule', () => {
  it('le chemin du fichier, sa forme et quand l’alimenter', () => {
    const line = todoRule('/tmp/art/a-faire.md');
    expect(line.startsWith('VibeCoder:')).toBe(true);
    expect(line).toContain('/tmp/art/a-faire.md');
    expect(line).toContain('##');
    expect(line).toContain('Source : demande | défaut | revue');
    expect(line).toMatch(/not (done )?right away|not do right away|later/i);
    expect(line).toMatch(/defect/i);
    expect(line).not.toContain('\n');
  });
  it('la ligne Dépend de et son titre de la liste', () => {
    const line = todoRule('/tmp/art/a-faire.md');
    expect(line).toContain('Dépend de : <title>');
    expect(line).toMatch(/title of another item in this list/i);
  });
  it('TODO_FILE : le nom du fichier', () => {
    expect(TODO_FILE).toBe('a-faire.md');
  });
});

const GROUP = [
  'Avant.',
  '### Orphelin',
  'Avant le premier ##.',
  '',
  '## Groupe',
  'Le contexte du groupe.',
  'Source : demande',
  '',
  '### Un',
  'Premier.',
  'Source : demande',
  '',
  '### Deux',
  'Second.',
  'Dépend de : Un',
  'Branche : feat/deux',
  '',
  '## Seule',
  'Une tâche simple.',
  '',
].join('\n');

describe('parseTodo : groupes', () => {
  it('une liste sans ### : les mêmes éléments, sans kind', () => {
    for (const i of parseTodo(THREE)) expect('kind' in i).toBe(false);
  });
  it('## puis deux ### : un groupe, deux sous-tâches, dans l’ordre ; le ### avant le premier ## est ignoré', () => {
    expect(parseTodo(GROUP)).toEqual([
      { title: 'Groupe', context: 'Le contexte du groupe.', branch: null, kind: 'group', origin: 'request' },
      { title: 'Un', context: 'Premier.', branch: null, kind: 'sub', origin: 'request' },
      { title: 'Deux', context: 'Second.', branch: 'feat/deux', kind: 'sub', waits: 'Un' },
      { title: 'Seule', context: 'Une tâche simple.', branch: null },
    ]);
  });
  it('une sous-tâche garde sa Source, pas celle de son groupe', () => {
    const items = parseTodo('## G\nSource : demande\n\n### A\nSource : revue\n\n### B\n\n### C\nSource : défaut\n');
    expect(items.map((i) => i.origin)).toEqual(['request', 'review', undefined, 'defect']);
  });
  it('## avec Branche avant ses ### : une tâche simple lancée, seule ; ses ### partent avec elle à la fusion', () => {
    const text = '## A\nBranche : x\n### Détail\nplus\n\n## B\n';
    expect(parseTodo(text)).toEqual([
      { title: 'A', context: '### Détail plus', branch: 'x' },
      { title: 'B', context: '', branch: null },
    ]);
    expect(withoutBranch(text, 'x')).toBe('## B\n');
  });
  it('#### : une ligne de contexte, pas un élément', () => {
    expect(parseTodo('## A\n#### Détail\n')).toEqual([{ title: 'A', context: '#### Détail', branch: null }]);
    expect(parseTodo('## A\n### S\n#### Détail\n').map((i) => i.title)).toEqual(['A', 'S']);
  });
  it('un ### sans titre n’ouvre rien ; un ### vide ne fait pas de groupe', () => {
    expect(parseTodo('## A\n###\n')).toEqual([{ title: 'A', context: '###', branch: null }]);
  });
  it('Dépend de sous le titre d’un groupe : waits sur lui et ses sous-tâches, les leurs d’abord', () => {
    const items = parseTodo('## G\nDépend de : X\n\n### S1\n\n### S2\nDépend de : Y\n\n## X\n\n## Y\n');
    expect(items.map((i) => i.waits)).toEqual(['X', 'X', 'Y', undefined, undefined]);
  });
  it('Dépend de visant un groupe ou une sous-tâche : waits', () => {
    const items = parseTodo('## T\nDépend de : G\n\n## U\nDépend de : S\n\n## G\n### S\n');
    expect(items.map((i) => i.waits)).toEqual(['G', 'S', undefined, undefined]);
  });
  it('CRLF : un groupe et ses sous-tâches', () => {
    expect(parseTodo('## G\r\nc\r\n### S\r\nd\r\n').map((i) => [i.title, i.context, i.kind])).toEqual([['G', 'c', 'group'], ['S', 'd', 'sub']]);
  });
  it('le titre d’une sous-tâche, borné ; un ### sans espace n’en est pas un', () => {
    expect(parseTodo(`## G\n### ${'s'.repeat(5000)}\n`)[1].title).toHaveLength(TITLE_MAX);
    expect(parseTodo('## G\n###S\n')).toHaveLength(1);
  });
  it('un groupe au-delà de TODO_MAX : ses sous-tâches s’arrêtent avec les premiers éléments', () => {
    const text = `${Array.from({ length: TODO_MAX - 2 }, (_, i) => `## T${i}\n`).join('')}## G\n### S1\n### S2\n`;
    expect(parseTodo(text).map((i) => i.title).slice(-2)).toEqual(['G', 'S1']);
  });
});

describe('todoTarget', () => {
  const items = parseTodo([
    '## Libre', 'c', '', '## Lancée', 'Branche : b', '', '## Attend', 'Dépend de : Libre', '',
    '## G', '### S1', '### S2', 'Branche : b2', '### S3', 'Dépend de : Libre', '### S4', '',
    '## Tout lancé', '### L1', 'Branche : b3', '### L2', 'Branche : b3', '',
    '## G attend', 'Dépend de : Libre', '### A1', '',
    '## Vide', '',
  ].join('\n'));
  const at = (title: string) => items.findIndex((i) => i.title === title);
  it.each<[string, () => unknown, unknown]>([
    ['une tâche libre : groupe null et son titre', () => todoTarget(items, at('Libre')), { group: null, titles: ['Libre'] }],
    ['une sous-tâche libre : son groupe et son titre', () => todoTarget(items, at('S1')), { group: 'G', titles: ['S1'] }],
    ['un groupe : ses sous-tâches libres seulement (ni lancées ni en attente)', () => todoTarget(items, at('G')), { group: 'G', titles: ['S1', 'S4'] }],
  ])('%s', (_, actual, expected) => {
    expect(actual()).toEqual(expected);
  });
  it('un groupe sans sous-tâche libre, ou qui attend : null', () => {
    expect(todoTarget(items, at('Tout lancé'))).toBeNull();
    expect(todoTarget(items, at('G attend'))).toBeNull();
  });
  it('une tâche ou sous-tâche lancée ou qui attend : null', () => {
    for (const t of ['Lancée', 'Attend', 'S2', 'S3', 'L1', 'A1']) expect(todoTarget(items, at(t))).toBeNull();
  });
  it('un rang inconnu, négatif ou pas un entier : null', () => {
    for (const bad of [items.length, -1, 1.5, NaN, Infinity, '0', null, undefined, {}, [0], true]) expect(todoTarget(items, bad)).toBeNull();
    expect(todoTarget([], 0)).toBeNull();
  });
  it('un groupe d’un titre homonyme : le groupe du rang, pas un autre', () => {
    const two = parseTodo('## G\n### S\nBranche : x\n\n## G\n### S\n');
    expect(todoTarget(two, 0)).toBeNull();
    expect(todoTarget(two, 3)).toEqual({ group: 'G', titles: ['S'] });
  });
});

describe('todoTarget : issues', () => {
  const it0 = (title: string, issue: number, extra: Partial<VibeTodo> = {}): VibeTodo => ({ title, context: '', branch: null, issue, ...extra });
  const items: VibeTodo[] = [
    it0('Libre', 12),
    it0('Groupe', 20, { kind: 'group' }), it0('S1', 21, { kind: 'sub' }), it0('S2', 22, { kind: 'sub', branch: 'b' }),
    it0('S3', 23, { kind: 'sub', waits: 'Libre' }), it0('S4', 24, { kind: 'sub' }),
    it0('Tout lancé', 30, { kind: 'group' }), it0('L1', 31, { kind: 'sub', branch: 'b3' }),
  ];
  const at = (title: string) => items.findIndex((i) => i.title === title);
  it.each<[string, () => unknown, unknown]>([
    ['une issue libre : issues, son numéro', () => todoTarget(items, at('Libre')), { group: null, titles: ['Libre'], issues: [12] }],
    ['une sous-issue choisie directement : son groupe, son numéro', () => todoTarget(items, at('S1')), { group: 'Groupe', titles: ['S1'], issues: [21] }],
    ['un groupe d’issues : les numéros de ses sous-issues libres, pas le sien', () => todoTarget(items, at('Groupe')), { group: 'Groupe', titles: ['S1', 'S4'], issues: [21, 24] }],
  ])('%s', (_, actual, expected) => {
    expect(actual()).toEqual(expected);
  });
  it('un groupe dont toutes les sous-issues attendent ou sont lancées : null, comme avant', () => {
    expect(todoTarget(items, at('Tout lancé'))).toBeNull();
    expect(todoTarget(items, at('S2'))).toBeNull();
    expect(todoTarget(items, at('S3'))).toBeNull();
  });
  it('des éléments du fichier, sans issue : aucune clé issues', () => {
    const file = parseTodo('## A\n\n## G\n### S1\n### S2\n');
    for (const rank of [0, 1, 2]) expect('issues' in todoTarget(file, rank)!).toBe(false);
  });
});

describe('withBranch : groupes', () => {
  const text = '## G1\n### S\nc1\n\n## G2\n### S\nc2\n\n## S\nsimple\n';
  it('avec group : la sous-tâche de ce groupe, pas l’homonyme', () => {
    const out = withBranch(text, 'S', 'b', 'G2')!;
    expect(out).toBe('## G1\n### S\nc1\n\n## G2\n### S\nc2\nBranche : b\n\n## S\nsimple\n');
    expect(parseTodo(out).map((i) => i.branch)).toEqual([null, null, null, 'b', null]);
  });
  it('sans group : la tâche simple du titre, pas la sous-tâche homonyme', () => {
    expect(withBranch(text, 'S', 'b')).toBe(`${text}Branche : b\n`);
    expect(withBranch(text, 'S', 'b', null)).toBe(withBranch(text, 'S', 'b'));
  });
  it('avec group : deux sous-tâches du même titre dans deux groupes du même titre : l’une après l’autre', () => {
    const t = '## G\n### S\nBranche : un\n## G\n### S\n';
    expect(withBranch(t, 'S', 'deux', 'G')).toBe('## G\n### S\nBranche : un\n## G\n### S\nBranche : deux\n');
  });
  it('avec group : groupe ou sous-tâche introuvable, ou déjà lancée : null ; le groupe lui-même ne se marque pas', () => {
    expect(withBranch(text, 'S', 'b', 'Autre')).toBeNull();
    expect(withBranch(text, 'Z', 'b', 'G1')).toBeNull();
    expect(withBranch(text, 'G1', 'b')).toBeNull();
    expect(withBranch(text, 'G1', 'b', 'G1')).toBeNull();
    expect(withBranch('## G\n### S\nBranche : x\n', 'S', 'b', 'G')).toBeNull();
  });
  it('une sous-tâche en dernier, sans fin de ligne finale ; CRLF gardé', () => {
    expect(withBranch('## G\n### S', 'S', 'b', 'G')).toBe('## G\n### S\nBranche : b');
    expect(withBranch('## G\r\n### S\r\nc\r\n', 'S', 'b', 'G')).toBe('## G\r\n### S\r\nc\r\nBranche : b\r\n');
  });
  it('un groupe lancé en entier : un appel par sous-tâche, chacune sa ligne', () => {
    const t = '## G\n### A\n### B\n';
    const out = withBranch(withBranch(t, 'A', 'b', 'G')!, 'B', 'b', 'G')!;
    expect(out).toBe('## G\n### A\nBranche : b\n### B\nBranche : b\n');
  });
});

describe('withoutBranch : groupes', () => {
  const text = '## G\nctx\n\n### A\nBranche : b\n\n### B\nBranche : b\n\n## T\nsimple\n';
  it('les sous-tâches de la branche, le groupe vidé avec', () => {
    expect(withoutBranch(text, 'b')).toBe('## T\nsimple\n');
  });
  it('une sous-tâche d’une autre branche : le groupe reste, avec elle', () => {
    const t = '## G\nctx\n\n### A\nBranche : b\n\n### B\nBranche : c\n\n## T\n';
    expect(withoutBranch(t, 'b')).toBe('## G\nctx\n\n### B\nBranche : c\n\n## T\n');
  });
  it('une sous-tâche libre : le groupe reste', () => {
    const t = '## G\n### A\nBranche : b\n### B\n';
    expect(withoutBranch(t, 'b')).toBe('## G\n### B\n');
  });
  it.each<[string, () => unknown, unknown]>([
    ['un groupe sans sous-tâche de la branche : null ; la branche d’un groupe n’existe pas', () => withoutBranch('## G\n### A\nBranche : b\n', 'c'), null],
    ['CRLF : le groupe vidé part avec ses fins de ligne', () => withoutBranch('## G\r\n### A\r\nBranche : b\r\n\r\n## T\r\n', 'b'), '## T\r\n'],
    ['le texte d’avant le groupe est gardé', () => withoutBranch('Intro\n\n## G\n### A\nBranche : b\n', 'b'), 'Intro\n'],
  ])('%s', (_, actual, expected) => {
    expect(actual()).toBe(expected);
  });
});

describe('todoStates', () => {
  const items = parseTodo('## Libre\n\n## G\n### P\nBranche : p\n### D\nBranche : d\n### O\nBranche : o\n### L\nBranche : l\n### N\nBranche : n\n');
  const facts = { branches: ['d', 'o', 'l', 'm'], open: ['o', 'm'], merged: ['d', 'm'] };
  it('merged : done ; open : testing ; branches : doing ; sinon launched', () => {
    const states = todoStates(items, { branches: ['d', 'o', 'l'], open: ['o'], merged: ['d'] });
    expect(states.map((i) => i.state)).toEqual([undefined, undefined, 'launched', 'done', 'testing', 'doing', 'launched']);
  });
  it('le plus avancé quand plusieurs disent', () => {
    const [m] = todoStates(parseTodo('## M\nBranche : m\n'), facts);
    expect(m.state).toBe('done');
    expect(todoStates(parseTodo('## M\nBranche : o\n'), { ...facts, merged: [] })[0].state).toBe('testing');
    expect(todoStates(parseTodo('## M\nBranche : o\n'), { branches: [], open: ['o'], merged: [] })[0].state).toBe('testing');
  });
  it('un groupe, une tâche pas lancée : sans state (pas de clé)', () => {
    const states = todoStates(items, facts);
    expect('state' in states[0]).toBe(false);
    expect('state' in states[1]).toBe(false);
  });
  it('rien d’autre ne change ; l’entrée n’est pas modifiée ; aucun fait : launched', () => {
    const before = JSON.stringify(items);
    const states = todoStates(items, { branches: [], open: [], merged: [] });
    expect(states.map(({ state: _s, ...rest }) => rest)).toEqual(items);
    expect(states[2].state).toBe('launched');
    expect(JSON.stringify(items)).toBe(before);
    expect(todoStates([], facts)).toEqual([]);
  });
});

describe('todoRule : source', () => {
  const file = '/tmp/art/a-faire.md';
  it('sans source ou file : le texte d’avant', () => {
    expect(todoRule(file, 'file')).toBe(todoRule(file));
    expect(todoRule(file)).toContain(file);
  });
  it('github : gh issue create, Dépend de : #n, - [ ] #n, ni le fichier ni Branche', () => {
    const line = todoRule(file, 'github');
    expect(line.startsWith('VibeCoder:')).toBe(true);
    expect(line).toContain('gh issue create');
    expect(line).toContain('Dépend de : #<n>');
    expect(line).toContain('- [ ] #<n>');
    expect(line).toMatch(/never (edit|close|comment)/i);
    expect(line).toMatch(/not done right away/i);
    expect(line).toMatch(/defect/i);
    expect(line).not.toContain(file);
    expect(line).not.toContain('a-faire');
    expect(line).not.toContain('Branche');
    expect(line).not.toContain('\n');
  });
});

describe('todoRule : groupes', () => {
  it('dit les ### et les deux niveaux', () => {
    const line = todoRule('/tmp/art/a-faire.md');
    expect(line).toContain('###');
    expect(line).toMatch(/two levels/i);
    expect(line).toMatch(/sub-task/i);
    expect(line).not.toContain('\n');
  });
});
