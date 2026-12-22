import { describe, expect, it } from 'vitest';
import { searchMatch } from 'core/vibecoder';

describe('searchMatch', () => {
  it('une requête vide ou blanche : tout', () => {
    expect([searchMatch('', 'x'), searchMatch('  ', 'x')]).toEqual([true, true]);
  });

  it('chaque mot, sans casse, dans l’un des champs', () => {
    expect(searchMatch('Viewer 3d', 'G2-6791 add 3D viewer')).toBe(true);
    expect(searchMatch('viewer kb', 'G2-6791 add 3D viewer', 'kb')).toBe(true);
    expect(searchMatch('viewer zz', 'G2-6791 add 3D viewer', 'kb')).toBe(false);
  });

  it('sans accents : une recherche tapée vite', () => {
    expect(searchMatch('metr', 'Métriques')).toBe(true);
    expect(searchMatch('l’équipe', "L'equipe")).toBe(true);
  });
});
