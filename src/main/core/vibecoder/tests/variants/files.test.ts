import { describe, expect, it } from 'vitest';
import type { Stats } from 'node:fs';
import path from 'node:path';
import { noLinkPath } from 'core/vibecoder';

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
