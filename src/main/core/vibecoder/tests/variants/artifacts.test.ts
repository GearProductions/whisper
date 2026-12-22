import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { addedLine, artifactDirs, artifactItem, artifactKind, artifactList, artifactOf, artifactType, droppedPaths, folderOf, projectFolder, within, ARTIFACTS_ROOT } from 'core/vibecoder';
import type { VibeView } from 'shared/bridge';

describe('artifactKind, artifactType', () => {
  it('d’après l’extension, sans casse', () => {
    expect(artifactKind('notes.md')).toBe('markdown');
    expect(artifactKind('maquettes/accueil.HTML')).toBe('page');
    expect(artifactKind('schema.svg')).toBe('page');
    expect(artifactKind('capture.png')).toBe('media');
    expect(artifactKind('doc.pdf')).toBe('media');
    expect(artifactKind('clip.mov')).toBe('media');
  });

  it('tout autre, sans extension, binaire ou nom piège : du texte', () => {
    for (const n of ['data.json', 'Makefile', '.md', 'a.bin', 'x.constructor', 'dossier.md/fichier'])
      expect(artifactKind(n)).toBe('text');
  });

  it('le type MIME d’un page ou media ; octet-stream sinon', () => {
    expect(artifactType('a.html')).toBe('text/html; charset=utf-8');
    expect(artifactType('a.svg')).toBe('image/svg+xml');
    expect(artifactType('a.JPG')).toBe('image/jpeg');
    expect(artifactType('a.pdf')).toBe('application/pdf');
    expect(artifactType('a.md')).toBe('application/octet-stream');
    expect(artifactType('a.toString')).toBe('application/octet-stream');
  });
});

describe('artifactList', () => {
  const list = artifactList('ag', [
    { name: 'z.md', size: 20, time: 1 },
    { name: 'b/plan.html', size: 99, time: 2 },
    { name: 'a.bin', size: 5, time: 3 },
    { name: 'img.png', size: 99, time: 4 },
  ], 10);

  it('triés par nom, ids a<i> dans cet ordre', () => {
    expect(list.map((a) => [a.id, a.name])).toEqual([['a0', 'a.bin'], ['a1', 'b/plan.html'], ['a2', 'img.png'], ['a3', 'z.md']]);
  });

  it('url pour page et media, null pour le texte ; truncated : du texte au-delà de max', () => {
    expect(list.map((a) => [a.url, a.truncated])).toEqual([
      [null, false],
      ['vibe-artifact://ag/a1?t=2', false],
      ['vibe-artifact://ag/a2?t=4', false],
      [null, true],
    ]);
  });
});

describe('artifactList : la liste À faire', () => {
  const files = (...names: string[]) => names.map((name, i) => ({ name, size: 1, time: i }));

  it('seul le nom exact à la racine est écarté : A-FAIRE.md, a-faire.md.bak et le contenu d’un dossier a-faire.md restent listés', () => {
    const list = artifactList('ag', files('A-FAIRE.md', 'a-faire.md.bak', 'a-faire.md/x.md'), 10);
    expect(list.map((a) => a.name)).toEqual(['A-FAIRE.md', 'a-faire.md.bak', 'a-faire.md/x.md']);
  });
});

describe('artifactOf', () => {
  const view = { artifacts: artifactList('ag', [{ name: 'notes.md', size: 1, time: 1 }], 10) } as VibeView;

  it('l’artefact de l’id du relevé ; jamais l’id lu comme un chemin', () => {
    expect(artifactOf(view, 'a0')?.name).toBe('notes.md');
    expect(artifactOf(view, 'notes.md')).toBeNull();
    expect(artifactOf(view, '../commit.md')).toBeNull();
    expect(artifactOf(view, 'a1')).toBeNull();
    expect(artifactOf(null, 'a0')).toBeNull();
  });
});

describe('droppedPaths', () => {
  it('un chemin refusé (relatif, NUL, `..`, la racine, pas un texte) est compté, sans chemin', () => {
    expect(droppedPaths(['/a/b', 'a/b', '/a\0b', '/a/../b', '/', 3, ''])).toEqual({ paths: [path.resolve('/a/b')], noPath: 6 });
  });
});

describe('addedLine', () => {
  const empty = { copied: [], links: [], hidden: [], failed: [], noPath: 0 };

  it('les ajoutés', () => {
    expect(addedLine({ ...empty, copied: ['/r/a'] }, 'fr')).toBe('1 ajouté.');
    expect(addedLine({ ...empty, copied: ['/r/a', '/r/b'] }, 'fr')).toBe('2 ajoutés.');
    expect(addedLine({ ...empty, copied: ['/r/a', '/r/b'] }, 'en')).toBe('2 added.');
  });

  it('les liens, les dossiers cachés, les sans chemin et les échecs, dans cet ordre', () => {
    const r = { copied: ['/r/a'], links: ['/x/lien'], hidden: ['/x/.git'], noPath: 2, failed: [{ path: '/x/f', error: 'EACCES' }] };

    const fr = addedLine(r, 'fr');
    const en = addedLine(r, 'en');

    expect(fr).toBe('1 ajouté. Lien non suivi : lien. Dossier caché passé : .git. 2 fichiers sans chemin sur le disque : déposez-les depuis le gestionnaire de fichiers. 1 échec : f. Première erreur : EACCES');
    expect(en).toBe('1 added. Link not followed: lien. Hidden folder skipped: .git. 2 files without a path on disk: drop them from the file manager. 1 failed: f. First error: EACCES');
  });

  it('au plus quelques noms', () => {
    const links = ['/x/a', '/x/b', '/x/c', '/x/d', '/x/e'];

    expect(addedLine({ ...empty, links }, 'en')).toContain('Links not followed: a, b, c, ….');
  });
});

describe('projectFolder', () => {
  it('16 hexa, stable', () => {
    expect(projectFolder('/a/.git')).toMatch(/^[0-9a-f]{16}$/);
    expect(projectFolder('/a/.git')).toBe(projectFolder('/a/.git'));
  });
  it('la racine', () => expect(ARTIFACTS_ROOT).toBe('vibecoder-artifacts'));
});

describe('artifactDirs, artifactItem, folderOf, within', () => {
  const view = {
    artifacts: artifactList('ag', [{ name: 'notes.md', size: 1, time: 1 }], 10),
    artifactDirs: artifactDirs(['maq/v2', 'maq', 'a']),
  } as VibeView;

  it('artifactDirs : triés par nom, ids d<i> dans cet ordre', () => {
    expect(view.artifactDirs).toEqual([{ id: 'd0', name: 'a' }, { id: 'd1', name: 'maq' }, { id: 'd2', name: 'maq/v2' }]);
  });

  it('artifactItem : a<i> un fichier, d<i> un dossier, tout autre id null', () => {
    expect(artifactItem(view, 'a0')).toEqual({ name: 'notes.md', folder: false });
    expect(artifactItem(view, 'd1')).toEqual({ name: 'maq', folder: true });
    for (const id of ['d3', 'a1', 'maq', '../x', '/etc', '', 'toString', 4, null, undefined]) expect(artifactItem(view, id)).toBeNull();
    expect(artifactItem(null, 'a0')).toBeNull();
  });

  it('folderOf : absent la racine, d<i> son nom, inconnu ou fichier null', () => {
    expect(folderOf(view, undefined)).toBe('');
    expect(folderOf(view, 'd2')).toBe('maq/v2');
    for (const id of ['a0', 'd9', 'maq', '..', null, 0]) expect(folderOf(view, id)).toBeNull();
  });

  it('within : le dossier ou dessous, pas un voisin de même préfixe', () => {
    expect(within('maq', 'maq')).toBe(true);
    expect(within('maq/v2/x.md', 'maq')).toBe(true);
    expect(within('maquette', 'maq')).toBe(false);
    expect(within('x.md', 'maq')).toBe(false);
    expect(within('x.md', '')).toBe(true);
  });
});
