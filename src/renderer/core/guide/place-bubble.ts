/** place-bubble — où poser la bulle du guide : sous le contrôle, sinon au-dessus,
 *  à droite, à gauche, là où elle tient ; à défaut, ou sans contrôle à l'écran,
 *  en bas au centre. Toujours dans la fenêtre.
 *  Pur. Ne connaît pas : le DOM. Utilisé par : app/panel/vibecoder (guide). */
export type Box = { x: number; y: number; w: number; h: number };
type Size = { w: number; h: number };

const GAP = 14;
const EDGE = 8;

export function placeBubble(at: Box | null, bubble: Size, view: Size): { x: number; y: number } {
  const inside = (v: number, size: number, max: number) => Math.max(EDGE, Math.min(v, max - size - EDGE));
  const low = { x: inside((view.w - bubble.w) / 2, bubble.w, view.w), y: inside(view.h, bubble.h, view.h) };
  if (!at) return low;
  const x = inside(at.x + at.w / 2 - bubble.w / 2, bubble.w, view.w);
  const y = inside(at.y + at.h / 2 - bubble.h / 2, bubble.h, view.h);
  if (at.y + at.h + GAP + bubble.h + EDGE <= view.h) return { x, y: at.y + at.h + GAP };
  if (at.y - GAP - bubble.h >= EDGE) return { x, y: at.y - GAP - bubble.h };
  if (at.x + at.w + GAP + bubble.w + EDGE <= view.w) return { x: at.x + at.w + GAP, y };
  if (at.x - GAP - bubble.w >= EDGE) return { x: at.x - GAP - bubble.w, y };
  return low;
}
