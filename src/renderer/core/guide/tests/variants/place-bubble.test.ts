// La bulle du guide : là où elle tient, sans cacher le contrôle, toujours dans la fenêtre.
import { expect, it } from 'vitest';
import { placeBubble, type Box } from 'core/guide';

const view = { w: 1000, h: 700 };
const bubble = { w: 320, h: 120 };
const covers = (p: { x: number; y: number }, b: Box) => p.x < b.x + b.w && b.x < p.x + bubble.w && p.y < b.y + b.h && b.y < p.y + bubble.h;

it('dessous, au-dessus en bas de fenêtre, à droite ou à gauche d\'un contrôle très haut', () => {
  expect(placeBubble({ x: 400, y: 10, w: 80, h: 30 }, bubble, view)).toEqual({ x: 280, y: 54 });
  expect(placeBubble({ x: 400, y: 660, w: 80, h: 30 }, bubble, view)).toEqual({ x: 280, y: 526 });
  expect(placeBubble({ x: 0, y: 0, w: 236, h: 700 }, bubble, view)).toEqual({ x: 250, y: 290 });
  expect(placeBubble({ x: 700, y: 0, w: 300, h: 700 }, bubble, view)).toEqual({ x: 366, y: 290 });
});

it('jamais hors de la fenêtre, jamais sur un contrôle qui laisse de la place', () => {
  for (const x of [0, 500, 980]) for (const y of [0, 350, 680]) {
    const at = { x, y, w: 20, h: 20 };
    const p = placeBubble(at, bubble, view);
    expect(p.x >= 8 && p.y >= 8 && p.x + bubble.w <= 992 && p.y + bubble.h <= 692).toBe(true);
    expect(covers(p, at)).toBe(false);
  }
});

it('sans contrôle à l\'écran, ou s\'il prend toute la place : en bas au centre', () => {
  expect(placeBubble(null, bubble, view)).toEqual({ x: 340, y: 572 });
  expect(placeBubble({ x: 0, y: 0, w: 1000, h: 700 }, bubble, view)).toEqual({ x: 340, y: 572 });
});
