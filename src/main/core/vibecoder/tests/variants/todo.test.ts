import { describe, expect, it } from 'vitest';
import { TITLE_MAX, TODO_FILE, TODO_MAX, parseTodo, todoRule, todoTitle, withBranch, withoutBranch } from 'core/vibecoder';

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
      { title: 'Réécrire le menu', context: 'Le menu est trop long.', branch: null },
      { title: 'Corriger le bip', context: 'Il double sur Wayland.', branch: 'fix/bip' },
      { title: 'Répondre à la revue', context: 'Un nom à changer.', branch: null },
    ]);
  });
  it('le texte avant le premier ## est ignoré ; un fichier vide : aucun', () => {
    expect(parseTodo('# Liste\n\nBlabla\n')).toEqual([]);
    expect(parseTodo('')).toEqual([]);
  });
  it('la ligne Source est reconnue sans être gardée (ni source, ni contexte) ; une Branche absente : null', () => {
    const items = parseTodo('## A\nctx\nSource : autre\n\n## B\nctx\nSource : demande\n');
    expect(items).toEqual([{ title: 'A', context: 'ctx', branch: null }, { title: 'B', context: 'ctx', branch: null }]);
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
    expect(items).toEqual([{ title: 'A', context: 'ctx', branch: 'x/y' }]);
  });
  it('un ### n’ouvre pas un élément ; un ## sans titre non plus', () => {
    expect(parseTodo('## A\n### Détail\n##\nSource : demande\n')).toHaveLength(1);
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

describe('todoTitle', () => {
  it('un élément qui attend : null', () => {
    const items = parseTodo('## A\nDépend de : B\n\n## B\n');
    expect(todoTitle(items, 0)).toBeNull();
    expect(todoTitle(items, 1)).toBe('B');
  });
  it('un rang connu, pas lancé : son titre', () => {
    const items = parseTodo(THREE);
    expect(todoTitle(items, 0)).toBe('Réécrire le menu');
    expect(todoTitle(items, 2)).toBe('Répondre à la revue');
  });
  it('lancé, inconnu, négatif ou pas un entier : null', () => {
    const items = parseTodo(THREE);
    expect(todoTitle(items, 1)).toBeNull();
    expect(todoTitle(items, 3)).toBeNull();
    expect(todoTitle(items, -1)).toBeNull();
    for (const bad of [1.5, NaN, Infinity, '0', null, undefined, {}, [0], true]) expect(todoTitle(items, bad)).toBeNull();
    expect(todoTitle([], 0)).toBeNull();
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
    const title = todoTitle(parseTodo(text), 0)!;
    expect(withBranch(text, title, 'b')).toContain('Branche : b');
  });
  it('une branche vide ou sur plusieurs lignes : null', () => {
    expect(withBranch(THREE, 'Réécrire le menu', '')).toBeNull();
    expect(withBranch(THREE, 'Réécrire le menu', 'a\n## Faux')).toBeNull();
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
