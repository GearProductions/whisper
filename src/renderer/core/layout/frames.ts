/** frames — la disposition (shared/layout) posée à plat : un cadre par groupe
 *  d'onglets et une poignée entre deux voisins, en parts de la fenêtre. À plat,
 *  un bloc déplacé ne change que de place à l'écran : ni son état ni la page
 *  d'un panneau ne sont perdus. Aussi : les tailles que donne une poignée
 *  (sizesAt), l'onglet actif d'un cadre (activeOf). Pur.
 *  Ne connaît pas : le DOM, le pont. Utilisé par : app/panel/vibecoder
 *  (layout-view, vibe-coder). */
import { blocksOf, shares, type BlockId, type LayoutNode } from 'shared/layout';

// Une place dans la fenêtre, chaque valeur de 0 à 1.
export type Box = { x: number; y: number; w: number; h: number };
export type Frame = Box & { tabs: BlockId[] };
// Une poignée : le groupe (path, box, sizes), ses deux voisins (at, next), où commence le premier (from) et la
// frontière (edge), dans l'unité de sizes ; total : la somme des voisins montrés.
export type Divider = { path: number[]; row: boolean; box: Box; sizes: number[]; at: number; next: number; from: number; edge: number; total: number };

// `without` : le cadre de ce bloc n'est pas montré, les autres prennent sa place ; seul cadre, il reste.
export function frames(tree: LayoutNode, without?: BlockId): { frames: Frame[]; dividers: Divider[] } {
  const out: { frames: Frame[]; dividers: Divider[] } = { frames: [], dividers: [] };
  const tabsOf = (n: LayoutNode) => (typeof n === 'string' ? [n] : 'tabs' in n ? n.tabs : null);
  const walk = (n: LayoutNode, box: Box, path: number[]) => {
    const tabs = tabsOf(n);
    if (tabs) { out.frames.push({ ...box, tabs }); return; }
    const row = typeof n !== 'string' && 'row' in n;
    const group = n as { row: LayoutNode[] } | { column: LayoutNode[] };
    const kids = 'row' in group ? group.row : group.column;
    const sizes = shares(group);
    const seen = kids.map((_, i) => i).filter((i) => !without || !tabsOf(kids[i])?.includes(without));
    const total = seen.reduce((a, i) => a + sizes[i], 0);
    let from = 0;
    seen.forEach((i, k) => {
      const start = from / total, part = sizes[i] / total;
      if (k) {
        const at = seen[k - 1];
        out.dividers.push({ path, row, box, sizes, at, next: i, from: from - sizes[at], edge: from, total });
      }
      walk(kids[i], row ? { ...box, x: box.x + box.w * start, w: box.w * part } : { ...box, y: box.y + box.h * start, h: box.h * part }, [...path, i]);
      from += sizes[i];
    });
  };
  walk(tree, { x: 0, y: 0, w: 1, h: 1 }, []);
  return out;
}

// Les tailles du groupe quand sa poignée est posée en `to` (de 0 à 1 dans le groupe) : seuls ses deux voisins
// changent, aucun sous `min` (de 0 à 1 aussi ; trop étroit pour deux : la moitié chacun).
export function sizesAt(d: Divider, to: number, min: number): number[] {
  const pair = d.sizes[d.at] + d.sizes[d.next];
  const least = Math.min(min * d.total, pair / 2);
  const first = Math.min(Math.max(to * d.total - d.from, least), pair - least);
  return d.sizes.map((s, i) => (i === d.at ? first : i === d.next ? pair - first : s));
}

// L'onglet actif d'un cadre : le dernier choisi des siens (`recent`, du plus récent au plus ancien), sinon le premier.
export const activeOf = (tabs: BlockId[], recent: BlockId[]): BlockId => recent.find((b) => tabs.includes(b)) ?? tabs[0];

// Le bloc de la touche Ctrl+n (de 1 à 9), dans l'ordre de la disposition.
export const nthBlock = (tree: LayoutNode, n: number): BlockId | null => blocksOf(tree)[n - 1] ?? null;
