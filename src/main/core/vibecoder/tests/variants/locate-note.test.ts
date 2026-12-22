import { describe, expect, it } from 'vitest';
import { locateNote } from 'core/vibecoder';

const T = 'docs/tickets/feat';

describe('locateNote', () => {
  it('la note nommée comme la branche, parmi celles qu’elle change', () => {
    expect(locateNote([`${T}/0.17.0-autre.md`, `${T}/0.17.0-refonte.md`, 'README.md'], [], 'feat/0.17.0-refonte')).toBe(`${T}/0.17.0-refonte.md`);
  });

  it('sinon la première dont le nom porte le ticket, ou la version, en mot entier', () => {
    expect(locateNote([`${T}/G2-6675-export.md`], [], 'feat/G2-6675')).toBe(`${T}/G2-6675-export.md`);
    expect(locateNote([`${T}/0.17.0-refonte.md`], [], 'feat/0.17.0-lots')).toBe(`${T}/0.17.0-refonte.md`);
    expect(locateNote([`${T}/G2-66751-export.md`], [], 'feat/G2-6675')).toBeNull();
    expect(locateNote([`${T}/10.17.0-x.md`], [], 'feat/0.17.0-lots')).toBeNull();
  });

  it('une branche sans ticket ni version : seulement le fichier nommé comme elle', () => {
    expect(locateNote([`${T}/autre.md`], [], 'feat/refonte')).toBeNull();
    expect(locateNote([`${T}/Refonte.md`], [], 'feat/refonte')).toBe(`${T}/Refonte.md`);
  });

  it('hors du projet (ignorée par git) : seulement celle nommée comme la branche', () => {
    expect(locateNote([], [`${T}/G2-1-vieux.md`, `${T}/G2-1-neuf.md`], 'feat/G2-1-neuf')).toBe(`${T}/G2-1-neuf.md`);
    expect(locateNote([], [`${T}/G2-1-vieux.md`], 'feat/G2-1-neuf')).toBeNull();
  });

  it('un .md hors de docs/tickets/ n’est pas une note', () => {
    expect(locateNote(['docs/refonte.md'], [], 'feat/refonte')).toBeNull();
    expect(locateNote(['packages/a/docs/tickets/refonte.md'], [], 'feat/refonte')).toBe('packages/a/docs/tickets/refonte.md');
  });
});
