import { describe, expect, it } from 'vitest';
import { activeOf, frames, nthBlock, sizesAt } from 'core/layout';
import type { LayoutNode } from 'shared/layout';

const tree: LayoutNode = { row: [
  { tabs: ['note', 'artifacts'], size: 60 },
  { column: [{ tabs: ['conversation'] }, 'branches'], size: 40 },
] };

describe('frames', () => {
  it('un cadre par groupe d\'onglets, un bloc seul compris, en parts de la fenêtre', () => {
    expect(frames(tree).frames).toEqual([
      { x: 0, y: 0, w: 0.6, h: 1, tabs: ['note', 'artifacts'] },
      { x: 0.6, y: 0, w: 0.4, h: 0.5, tabs: ['conversation'] },
      { x: 0.6, y: 0.5, w: 0.4, h: 0.5, tabs: ['branches'] },
    ]);
  });

  it('une poignée entre deux voisins, avec le chemin de son groupe', () => {
    expect(frames(tree).dividers.map((d) => [d.path, d.row, d.at, d.next, d.edge / d.total])).toEqual([[[], true, 0, 1, 0.6], [[1], false, 0, 1, 0.5]]);
  });

  it('sans la conversation : ses voisins prennent sa place, sans poignée ; seul cadre, elle reste', () => {
    const { frames: seen, dividers } = frames(tree, 'conversation');
    expect(seen.map((f) => [f.tabs[0], f.h])).toEqual([['note', 1], ['branches', 1]]);
    expect(dividers).toHaveLength(1);
    expect(frames('conversation', 'conversation').frames).toHaveLength(1);
  });
});

describe('sizesAt', () => {
  const [d] = frames({ row: [{ tabs: ['note'], size: 50 }, { tabs: ['tasks'], size: 30 }, { tabs: ['conversation'], size: 20 }] }).dividers;

  it('ne change que les deux voisins de la poignée', () => {
    expect(sizesAt(d, 0.4, 0.1)).toEqual([40, 40, 20]);
  });

  it('aucun des deux sous la plus petite taille ; trop étroit pour deux : la moitié chacun', () => {
    expect(sizesAt(d, 0, 0.1)).toEqual([10, 70, 20]);
    expect(sizesAt(d, 1, 0.1)).toEqual([70, 10, 20]);
    expect(sizesAt(d, 0, 0.9)).toEqual([40, 40, 20]);
  });
});

it('activeOf : le dernier choisi du groupe, sinon son premier', () => {
  expect([activeOf(['note', 'branches'], ['tasks', 'branches', 'note']), activeOf(['note', 'branches'], [])]).toEqual(['branches', 'note']);
});

it('nthBlock : dans l\'ordre de la disposition ; au-delà : null', () => {
  expect([1, 3, 4, 5].map((n) => nthBlock(tree, n))).toEqual(['note', 'conversation', 'branches', null]);
});
