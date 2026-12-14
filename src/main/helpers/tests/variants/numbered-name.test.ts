import { describe, expect, it } from 'vitest';
import { numberedName } from 'helpers';

describe('numberedName', () => {
  it.each([
    // n = 1 : le nom tel quel
    ['rapport.md', 1, 'rapport.md'],
    ['.env', 1, '.env'],
    // n ≥ 2 : le numéro avant l’extension
    ['rapport.md', 2, 'rapport-2.md'],
    ['rapport.md', 10, 'rapport-10.md'],
    ['a', 2, 'a-2'],
    // un fichier caché garde tout son nom : .env-2
    ['.env', 2, '.env-2'],
    ['.env.local', 3, '.env-3.local'],
    // plusieurs points : la dernière extension seule
    ['archive.tar.gz', 2, 'archive.tar-2.gz'],
  ])('%s, n = %i : %s', (name, n, expected) => {
    expect(numberedName(name, n)).toBe(expected);
  });
});
