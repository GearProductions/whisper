// Variants de readings (note 0.16.0-revue-essentielle) : readEnd pose la marque « read:<pr>:<action> » d'une lecture finie,
// toPrepare dit celles que « Préparer la revue » lancerait.
import { describe, expect, it } from 'vitest';
import { READINGS, readEnd, toPrepare, type PrepareInput } from 'core/vibecoder';

const H1 = 'a'.repeat(40);
const H2 = 'b'.repeat(40);
const mark = (hash: string) => ({ hash, verdict: 'ok' as const });
const ALL_OUT = ['pr-7-note.md', 'align.md', 'liens.md', 'pr-7-commits.md', 'ecran.md'];
const ALL_MARKS = { 'read:7:review-note': mark(H1), 'read:7:align': mark(H1), 'read:7:review-commits': mark(H1), 'read:7:screen': mark(H1) };

// Tout lu à la tête H1 : rien à lancer.
const done = (over: Partial<PrepareInput> = {}): PrepareInput => ({
  pr: 7, head: H1, marks: ALL_MARKS, outputs: ALL_OUT, note: true, tests: 1, unread: false, live: [], ...over,
});

describe('readEnd', () => {
  it('une lecture finie : sa marque porte la tête d’où elle est partie', () => {
    expect(readEnd({}, { action: 'screen', state: 'done', pr: 7, head: H1 })).toEqual({ 'read:7:screen': mark(H1) });
  });

  it('une lecture en échec, ou arrêtée : aucune marque posée', () => {
    for (const state of ['failed', 'stopped'] as const) {
      const marks = { other: mark('x') };
      expect(readEnd(marks, { action: 'screen', state, pr: 7, head: H1 })).toBe(marks);
    }
  });

  it('la tête ou la PR pas retenue : aucune marque', () => {
    const marks = {};
    expect(readEnd(marks, { action: 'screen', state: 'done', pr: 7, head: null })).toBe(marks);
    expect(readEnd(marks, { action: 'screen', state: 'done', pr: null, head: H1 })).toBe(marks);
  });

  it('relue sur une nouvelle tête : la marque d’avant est remplacée', () => {
    expect(readEnd({ 'read:7:screen': mark(H1) }, { action: 'screen', state: 'done', pr: 7, head: H2 })).toEqual({ 'read:7:screen': mark(H2) });
  });

  it('une autre PR : sa marque à elle, celle de la première reste', () => {
    const marks = { 'read:7:screen': mark(H1) };
    expect(readEnd(marks, { action: 'screen', state: 'done', pr: 8, head: H2 })).toEqual({ ...marks, 'read:8:screen': mark(H2) });
  });

  it('les autres marques : inchangées', () => {
    const marks = { note: mark('n'), 'read:7:align': mark(H1) };
    expect(readEnd(marks, { action: 'screen', state: 'done', pr: 7, head: H2 })).toEqual({ ...marks, 'read:7:screen': mark(H2) });
  });

  it('le pseudo-code des tests : aucune marque (il suit l’empreinte des tests, pas la tête)', () => {
    const marks = {};
    expect(readEnd(marks, { action: 'read-invariants', state: 'done', pr: 7, head: H1 })).toBe(marks);
  });

  it('une action qui n’est pas une lecture : marks tel quel', () => {
    const marks = {};
    expect(readEnd(marks, { action: 'commit', state: 'done', pr: 7, head: H1 })).toBe(marks);
  });
});

describe('toPrepare', () => {
  it.each<[string, () => unknown, unknown]>([
    ['rien de lu : les cinq, dans l’ordre', () => toPrepare(done({ marks: {}, outputs: [], unread: true })), READINGS],
    ['tout lu à la tête d’aujourd’hui : aucune', () => toPrepare(done()), []],
    ['un commit de plus sur la PR : les lectures marquées à l’ancienne tête, pas le pseudo-code des tests inchangés', () => toPrepare(done({ head: H2 })), ['review-note', 'align', 'review-commits', 'screen']],
    ['un test changed depuis sa lecture : le pseudo-code à relancer', () => toPrepare(done({ unread: true })), ['read-invariants']],
  ])('%s', (_, actual, expected) => {
    expect(actual()).toEqual(expected);
  });

  it('une sortie là sans marque (la lecture a échoué) : à relancer', () => {
    const { 'read:7:align': _, ...marks } = ALL_MARKS;
    expect(toPrepare(done({ marks }))).toEqual(['align']);
  });

  it('une marque sans sa sortie : à relancer ; align veut align.md et liens.md', () => {
    expect(toPrepare(done({ outputs: ['pr-7-note.md', 'align.md', 'pr-7-commits.md', 'ecran.md'] }))).toEqual(['align']);
    expect(toPrepare(done({ outputs: ALL_OUT.filter((o) => o !== 'ecran.md') }))).toEqual(['screen']);
  });

  it('la sortie d’une autre PR ne compte pas', () => {
    expect(toPrepare(done({ outputs: ALL_OUT.map((o) => o.replace('pr-7', 'pr-8')) }))).toEqual(['review-note', 'review-commits']);
  });

  // Relire la PR A, passer à B, revenir à A : les marques de A sont restées, rien n'est payé deux fois.
  it('la PR B lue entre-temps : les marques de A comptent encore, celles de B pas pour A', () => {
    const both = { ...ALL_MARKS, 'read:8:screen': mark(H2) };
    expect(toPrepare(done({ marks: both }))).toEqual([]);
    expect(toPrepare(done({ pr: 8, marks: both, outputs: ALL_OUT.map((o) => o.replace('pr-7', 'pr-8')), head: H2 }))).toEqual(['review-note', 'align', 'review-commits']);
  });

  it('une lecture en cours ou en file : pas relancée (même en double)', () => {
    expect(toPrepare(done({ marks: {}, outputs: [], unread: true, live: ['align', 'align', 'screen', 'read-invariants'] })))
      .toEqual(['review-note', 'review-commits']);
  });

  it.each<[string, () => unknown, unknown]>([
    ['une PR sans note : pas la relecture de la note', () => toPrepare(done({ marks: {}, outputs: [], unread: true, note: false })), ['read-invariants', 'align', 'review-commits', 'screen']],
    ['une PR sans test d’invariant : pas le pseudo-code', () => toPrepare(done({ marks: {}, outputs: [], unread: true, tests: 0 })), ['review-note', 'align', 'review-commits', 'screen']],
    ['une PR sans note ni test d’invariant : pas d’alignement non plus', () => toPrepare(done({ marks: {}, outputs: [], unread: true, note: false, tests: 0 })), ['review-commits', 'screen']],
    ['pas de PR chargée : aucune', () => toPrepare(done({ pr: null, marks: {}, outputs: [], unread: true })), []],
    ['la tête inconnue : aucune marque ne la porte, les lectures sont à relancer', () => toPrepare(done({ head: null })), ['review-note', 'align', 'review-commits', 'screen']],
  ])('%s', (_, actual, expected) => {
    expect(actual()).toEqual(expected);
  });
});
