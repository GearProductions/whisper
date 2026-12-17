import { describe, expect, it } from 'vitest';
import { ZOOMS, nextZoom, zoomMove, type ZoomInput } from 'core/appearance';

const press = (over: Partial<ZoomInput>): ZoomInput => ({ type: 'keyDown', key: '', code: '', control: true, meta: false, alt: false, shift: false, ...over });

describe('nextZoom', () => {
  it('les paliers : 80 à 150 par 10', () => {
    expect(ZOOMS).toEqual([80, 90, 100, 110, 120, 130, 140, 150]);
  });

  it('plus, moins, remise à 100', () => {
    expect(nextZoom(100, 'in')).toBe(110);
    expect(nextZoom(100, 'out')).toBe(90);
    expect(nextZoom(130, 'reset')).toBe(100);
  });

  it('bornes : 150 plus reste 150, 80 moins reste 80', () => {
    expect(nextZoom(150, 'in')).toBe(150);
    expect(nextZoom(80, 'out')).toBe(80);
  });

  it('un zoom hors des paliers repart du plus proche', () => {
    expect(nextZoom(104, 'in')).toBe(110);
    expect(nextZoom(104, 'out')).toBe(90);
    expect(nextZoom(106, 'in')).toBe(120);
    expect(nextZoom(106, 'out')).toBe(100);
    expect(nextZoom(105, 'in')).toBe(110);
  });

  it('un zoom très loin des paliers reste borné', () => {
    expect(nextZoom(500, 'in')).toBe(150);
    expect(nextZoom(500, 'out')).toBe(140);
    expect(nextZoom(0, 'out')).toBe(80);
    expect(nextZoom(0, 'in')).toBe(90);
    expect(nextZoom(500, 'reset')).toBe(100);
  });
});

describe('zoomMove', () => {
  it('Ctrl + avec Maj (AZERTY), Ctrl =, + du pavé : plus', () => {
    expect(zoomMove(press({ key: '+', code: 'Equal', shift: true }))).toBe('in');
    expect(zoomMove(press({ key: '+', code: 'Equal' }))).toBe('in');
    expect(zoomMove(press({ key: '=', code: 'Equal' }))).toBe('in');
    expect(zoomMove(press({ key: '+', code: 'NumpadAdd' }))).toBe('in');
  });

  it('Ctrl −, − du pavé : moins', () => {
    expect(zoomMove(press({ key: '-', code: 'Minus' }))).toBe('out');
    expect(zoomMove(press({ key: '-', code: 'Digit6' }))).toBe('out');
    expect(zoomMove(press({ key: '-', code: 'NumpadSubtract' }))).toBe('out');
  });

  it('la touche physique Minus d\'un autre clavier (« ) » AZERTY, « ß » QWERTZ) : rien, elle suit son chemin', () => {
    expect(zoomMove(press({ key: ')', code: 'Minus' }))).toBeNull();
    expect(zoomMove(press({ key: 'ß', code: 'Minus' }))).toBeNull();
  });

  it('Ctrl 0, 0 du pavé : 100', () => {
    expect(zoomMove(press({ key: '0', code: 'Digit0' }))).toBe('reset');
    expect(zoomMove(press({ key: 'à', code: 'Digit0' }))).toBe('reset');
    expect(zoomMove(press({ key: '0', code: 'Numpad0' }))).toBe('reset');
  });

  it('sans Ctrl, avec Alt, une touche relâchée, Ctrl A : rien', () => {
    expect(zoomMove(press({ key: '+', code: 'NumpadAdd', control: false }))).toBeNull();
    expect(zoomMove(press({ key: '-', code: 'Minus', alt: true }))).toBeNull();
    expect(zoomMove(press({ key: '0', code: 'Digit0', type: 'keyUp' }))).toBeNull();
    expect(zoomMove(press({ key: 'a', code: 'KeyA' }))).toBeNull();
  });
});
