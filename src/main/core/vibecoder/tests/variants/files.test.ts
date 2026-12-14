// Ouvrir un commit du relevé, ou l'un de ses fichiers : par un id, jamais un chemin.
// Les cas d'itemPath, d'isOutputName et de codeFile venus de invariants/files.test.ts
// (leur relevé à eux, dans le bloc du bas) : la forme des numéros, par rôle.
import { describe, expect, it } from 'vitest';
import type { VibeView } from 'shared/bridge';
import type { Stats } from 'node:fs';
import path from 'node:path';
import { codeFile, commitFile, isOutputName, itemCommit, itemPath, noLinkPath } from 'core/vibecoder';

const C0 = '9fceb02d0ae598e95dc970b74767f19372d61af8';
const C1 = 'e83c5163316f89bfbde7d9ab23ca2e25604af290';
const view = {
  note: null, invariants: [], variants: [], modules: [],
  commits: [{ hash: C0, subject: 'a', fixup: false, files: ['src/a.ts', 'src/b.ts'] }, { hash: C1, subject: 'b', fixup: false, files: [] }],
} as unknown as VibeView;

describe('itemCommit : c<rang>, gh:c<rang>', () => {
  it('c1 : le diff du commit de ce rang', () => {
    expect(itemCommit(view, 'c1')).toEqual({ hash: C1, web: false });
  });

  it('gh:c0 : sa page GitHub', () => {
    expect(itemCommit(view, 'gh:c0')).toEqual({ hash: C0, web: true });
  });

  it('un rang absent, un hash, un autre id : rien', () => {
    expect([itemCommit(view, 'c2'), itemCommit(view, C0), itemCommit(view, 'n'), itemCommit(view, 'gh:https://x'), itemCommit(null, 'c0')])
      .toEqual([null, null, null, null, null]);
  });
});

describe('codeFile : m<rang>/<i>, un fichier d\'un module touché', () => {
  const coded = {
    ...view,
    modules: [
      { path: 'a', touched: true },
      { path: 'b', touched: true, files: [{ id: 'm1/0', path: 'b/index.ts' }] },
    ],
  } as unknown as VibeView;

  it('un module touché sans files (absent = []) : rien, et le suivant est lu', () => {
    expect([codeFile(coded, 'm0/0'), codeFile(coded, 'm1/0')?.path]).toEqual([null, 'b/index.ts']);
  });
});

describe('codeFile : b<i>, un fichier de la branche', () => {
  it('module null et branch, quel que soit le rôle', () => {
    const v = { ...view, files: [{ id: 'b0', path: 'x/a.ts', locked: null }] };
    expect([codeFile({ ...v, flow: 'create' } as VibeView, 'b0'), codeFile({ ...v, flow: 'review' } as VibeView, 'b0')])
      .toEqual(Array(2).fill({ path: 'x/a.ts', module: null, branch: true }));
  });
});

describe('codeFile : n, t<i> en Créer', () => {
  it('sans note dans le relevé : n ne mène à rien', () => {
    expect(codeFile({ ...view, flow: 'create' } as VibeView, 'n')).toBeNull();
  });
});

describe('codeFile : r<i>, un fichier supprimé du menu de diff', () => {
  const head = [
    { path: 'src/a.ts', id: 'b0' },
    { path: 'src/gone.ts', id: 'r0', deleted: true },
    { path: 'src/new.ts', id: 'r5', added: true },
  ];
  const diffs = { head, validated: { forme: [{ path: 'docs/gone.md', id: 'r1', deleted: true }], modules: [{ path: 'src/gone.ts', id: 'r0', deleted: true }] } };
  const v = { ...view, flow: 'create', diffs } as unknown as VibeView;

  it('r0 de view.diffs : son chemin, deleted, module null ; r9 inconnu : null', () => {
    expect([codeFile(v, 'r0'), codeFile(v, 'r9')]).toEqual([{ path: 'src/gone.ts', module: null, review: { deleted: true } }, null]);
  });

  it('un r<i> qui n\'est que dans la liste d\'une étape : suivi aussi', () => {
    expect(codeFile(v, 'r1')).toEqual({ path: 'docs/gone.md', module: null, review: { deleted: true } });
  });

  it('un fichier non supprimé qui porte un id r<i> : null', () => {
    expect(codeFile(v, 'r5')).toBeNull();
  });

  it('relecteur : r<i> → null', () => {
    expect(codeFile({ ...v, flow: 'review' } as VibeView, 'r0')).toBeNull();
  });

  it('sans diffs, sans étape qui porte r1, ou un relevé null : null', () => {
    const bare = { ...view, flow: 'create' } as VibeView;
    expect([codeFile(bare, 'r0'), codeFile({ ...bare, diffs: { head, validated: {} } } as unknown as VibeView, 'r1'), codeFile(null, 'r0')]).toEqual([null, null, null]);
  });

  it('un id qui n\'est pas exactement celui du relevé (r, r-1, r01, le chemin) : null', () => {
    expect(['r', 'r-1', 'r01', 'R0', ' r0', 'r0 ', 'src/gone.ts'].map((id) => codeFile(v, id))).toEqual(Array(7).fill(null));
  });
});

describe('commitFile : c<rang>/<i> en Relire', () => {
  it('c0/0 : le chemin et le hash ; sans parcours ou un commit sans fichiers : rien', () => {
    expect([commitFile({ ...view, flow: 'review' } as VibeView, 'c0/0'), commitFile(view, 'c0/0'), commitFile({ ...view, flow: 'review' } as VibeView, 'c1/0')])
      .toEqual([{ path: 'src/a.ts', hash: C0 }, null, null]);
  });

  it('codeFile inchangé : un id c… ne mène à rien, en Relire comme en Créer', () => {
    expect([codeFile({ ...view, flow: 'review' } as VibeView, 'c0/0'), codeFile({ ...view, flow: 'create' } as VibeView, 'c0/0')]).toEqual([null, null]);
  });
});

describe('noLinkPath : un chemin sans aucun lien', () => {
  const dir = { isDirectory: () => true, isSymbolicLink: () => false } as Stats;
  const file = { isDirectory: () => false, isSymbolicLink: () => false } as Stats;
  const link = { isDirectory: () => false, isSymbolicLink: () => true } as Stats;
  const disk: Record<string, Stats> = { '/r': dir, '/r/a': dir, '/r/a/f.md': file, '/r/l': link, '/r/a/d': link, '/r/a/f.md/x': file };
  const lstat = (p: string) => disk[p.replace(/\\/g, '/')];   // Windows : path.join écrit des \

  it.each<[string, () => unknown, unknown]>([
    ['rel vide : root ; un fichier ou un dossier présent : son chemin', () => [noLinkPath('/r', '', lstat), noLinkPath('/r', 'a', lstat), noLinkPath('/r', 'a/f.md', lstat)], ['/r', path.join('/r', 'a'), path.join('/r', 'a', 'f.md')]],
    ['absent, lien (dernier ou au milieu), fichier pris pour un dossier : null', () => ['nope', 'l', 'l/x', 'a/d', 'a/f.md/x'].map((r) => noLinkPath('/r', r, lstat)), [null, null, null, null, null]],
    ['.., absolu, NUL : null', () => ['..', 'a/../a', '/etc', 'a\0'].map((r) => noLinkPath('/r', r, lstat)), [null, null, null, null]],
    ['root absent, pas un dossier ou un lien : null', () => [noLinkPath('/x', '', lstat), noLinkPath('/r/a/f.md', '', lstat), noLinkPath('/r/l', '', lstat)], [null, null, null]],
  ])('%s', (_, actual, expected) => {
    expect(actual()).toEqual(expected);
  });
});

// Le relevé de invariants/files.test.ts : la note, un test d'invariant, un
// variant, un module, chacun son id ; `view` y est le sien, pas celui du haut.
{
  const file = (id: string, p: string) => ({ id, path: p });
  const view: VibeView = {
    agentId: 'a1', lang: 'fr', flow: 'create', autonomy: 'guide',
    agent: { model: 'opus', effort: 'high', mode: 'default' },
    repo: { branch: 'feat/x', base: 'main', changed: 0 }, error: null, steps: [],
    note: { ...file('n1', 'docs/tickets/feat/x.md'), text: '# x', before: null, filled: true, mustNot: [], mark: null, formeMark: null },
    questions: [],
    modules: [{ path: 'src/main/core/x', paths: ['src/main/core/x'], contract: 'expose x', file: file('m1', 'src/main/core/x'), touched: false, commits: [] }],
    invariants: [{ ...file('t1', 'src/main/core/x/tests/invariants/x.test.ts'), blob: '3b18e512dba79e4c8300dd08aeb37f8e728b8dad', cases: ['cas'], lines: [1], source: '', reading: null, marks: {} }],
    variants: [{ ...file('v1', 'src/main/core/x/tests/variants/x.test.ts'), cases: 2 }],
    commits: [], outputs: {}, checklist: [], actions: [], skills: [], pr: null, prs: null, draft: [], time: 0,
  };

  it.each([
    ['un test d’invariant', 't1', view.invariants[0].path],
    ['un variant', 'v1', view.variants[0].path],
    ['un module : le chemin de son fichier', 'm1', view.modules[0].file!.path],
  ])('itemPath : %s, son chemin dans le relevé', (_, id, p) => {
    expect(itemPath(view, id)).toBe(p);
  });

  it.each([
    ['ponytail.md', 'un nom fixe'],
    ['pr-12-note.md', 'une sortie d\'une PR'],
    ['invariants/3b18e512dba79e4c8300dd08aeb37f8e728b8dad.md', 'une lecture d\'un test, nommée par son empreinte'],
  ])('isOutputName : %s : lu (%s)', (name) => {
    expect(isOutputName(name)).toBe(true);
  });

  // Le même relevé, où la branche touche le premier module (deux fichiers, ids
  // m0/<i>) et pas le second ; celui-ci porte quand même un fichier, pour voir
  // qu'il n'est pas lu ; et un commit, avec son fichier c0/0.
  const coded = {
    ...view,
    modules: [
      { ...view.modules[0], touched: true, files: [file('m0/0', 'src/main/core/x/index.ts'), file('m0/1', 'src/main/core/x/tests/x.test.ts')], locked: null },
      { path: 'src/main/core/y', paths: ['src/main/core/y'], contract: 'expose y', file: file('m1', 'src/main/core/y'), touched: false, commits: [], files: [file('m1/0', 'src/main/core/y/index.ts')], locked: null },
    ],
    commits: [{ hash: 'e83c516', subject: 'x', fixup: false, files: ['src/main/core/x/index.ts'] }],
  };
  // Le même relevé, en Relire.
  const reviewed = { ...coded, flow: 'review' as const };

  describe('codeFile : le fichier d’un module touché, ou en Créer la note et un test, par son id dans le dernier relevé, jamais par un chemin', () => {
    it('m0/0, d’un module touché : son module dans le relevé', () => {
      expect(codeFile(coded, 'm0/0')?.module?.path).toBe(coded.modules[0].path);
    });

    it('en Créer, l’id de la note et celui d’un test d’invariant : leur chemin dans le relevé', () => {
      expect(codeFile(coded, coded.note!.id)?.path).toBe(coded.note!.path);
      expect(codeFile(coded, coded.invariants[0].id)?.path).toBe(coded.invariants[0].path);
    });

    // Relire : la PR d'un autre, ni sa note ni ses tests ne se lisent pour être modifiés.
    it.each([
      ['le fichier d’un module que la branche ne touche pas (même porté par le relevé)', coded, 'm1/0'],
      ['l’id du dossier d’un module (un module n\'est pas un de ses fichiers)', coded, 'm1'],
      ['l’id de la note, en Relire', reviewed, reviewed.note!.id],
      ['l’id d’un test d’invariant, en Relire', reviewed, reviewed.invariants[0].id],
      ['l’id du fichier d’un commit (c0/0, pas un fichier de module même au même chemin)', coded, 'c0/0'],
      ['un id inconnu (m0/9)', coded, 'm0/9'],
    ])('%s : rien', (_, v, id) => {
      expect(codeFile(v, id)).toBeNull();
    });
  });
}
