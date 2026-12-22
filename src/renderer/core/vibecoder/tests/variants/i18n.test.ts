import { describe, expect, it } from 'vitest';
import { duration, fileSize, SKILLS, t } from 'core/vibecoder';

describe('duration', () => {
  it('secondes, minutes, heures et minutes sur deux chiffres', () => {
    expect(duration(12_400)).toBe('12 s');
    expect(duration(3 * 60_000 + 59_000)).toBe('3 min');
    expect(duration(2 * 3_600_000 + 5 * 60_000)).toBe('2 h 05');
  });

  it('une durée négative (horloge décalée) : 0 s', () => {
    expect(duration(-5000)).toBe('0 s');
  });
});

describe('fileSize', () => {
  it('octets, Ko, Mo en base 1024, dans la langue de l\'écran', () => {
    expect(fileSize(512, 'fr')).toBe('512 o');
    expect(fileSize(1536, 'fr')).toBe('1,5 Ko');
    expect(fileSize(10 * 1024 * 1024, 'en')).toBe('10 MB');
    expect(fileSize(0, 'en')).toBe('0 B');
  });
});

describe('les deux langues', () => {
  // Les clés d'un objet de libellés, à toute profondeur ; une fonction ou un texte : une feuille.
  const keys = (o: object, at = ''): string[] => Object.entries(o).flatMap(([k, v]) =>
    (v && typeof v === 'object' && !Array.isArray(v) ? keys(v, `${at}${k}.`) : [`${at}${k}`]));

  it('les mêmes libellés, aucun vide', () => {
    expect(keys(t('en')).sort()).toEqual(keys(t('fr')).sort());
    expect(JSON.stringify([t('fr'), t('en')])).not.toContain(':""');
  });

  it('un libellé et une infobulle par commande du parcours', () => {
    for (const lang of ['fr', 'en'] as const) expect(SKILLS.map((s) => t(lang).skills[s].length)).toEqual(SKILLS.map(() => 2));
  });

  it('les pluriels', () => {
    expect([1, 2].map(t('fr').changed)).toEqual(['1 fichier modifié', '2 fichiers modifiés']);
    expect([1, 2].map(t('fr').questions.title)).toEqual(['Une question', '2 questions']);
    expect([1, 2].map(t('fr').tasksWatch)).toEqual(['surveille 1 tâche de fond', 'surveille 2 tâches de fond']);
  });
});
