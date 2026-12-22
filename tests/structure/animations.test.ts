// Une animation sans fin avance par paliers (steps) : fluide, elle redessine la fenêtre à chaque image de l'écran,
// 240 fois par seconde sur un écran à 240 Hz, tant qu'un agent travaille.
import { expect, it } from 'vitest';
import { sources } from './sources';

it('toute animation sans fin est par paliers', () => {
  const endless = sources('src/renderer', /\.css$/).flatMap(([file, text]) => (text.match(/animation:[^;}]*\binfinite\b[^;}]*/g) ?? []).map((a) => `${file} ${a}`));
  expect(endless.length).toBeGreaterThan(0);
  expect(endless.filter((a) => !a.includes('steps('))).toEqual([]);
});
