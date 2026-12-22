import { describe, expect, it } from 'vitest';
import { blocksOf, closed, DEFAULT_LAYOUT, hide, move, parseLayout, placed, resize, shares, show, type Layout } from 'shared/layout';

const ok = (json: unknown) => { const r = parseLayout(json); if (!r.ok) throw new Error(r.error); return r.layout; };
const error = (json: unknown) => { const r = parseLayout(json); return r.ok ? null : r.error; };

describe('parseLayout', () => {
  it('lit la disposition d’origine telle quelle', () => {
    expect(ok(JSON.parse(JSON.stringify(DEFAULT_LAYOUT)))).toEqual(DEFAULT_LAYOUT);
  });
  it('dit où est la faute', () => {
    expect(error([])).toMatch(/^layout\.json: expected/);
    expect(error({ layout: { row: ['conversation', 'notes'] } })).toMatch(/^layout\.row\[1\]: unknown block "notes"/);
    expect(error({ layout: { row: ['conversation', { tabs: ['note'], size: 0 }] } })).toMatch(/size: expected a number/);
    expect(error({ layout: { row: ['conversation', 'note', 'note'] } })).toMatch(/placed twice/);
    expect(error({ layout: { row: ['conversation'], column: ['note'] } })).toMatch(/exactly one of/);
    expect(error({ layout: 'conversation', theme: 1 })).toMatch(/unknown key "theme"/);
    expect(error({ layout: 'panel:../x' })).toMatch(/unknown block/);
  });
  it('garde la conversation à l’écran', () => {
    expect(error({ layout: { tabs: ['note'] } })).toMatch(/must stay visible/);
    expect(error({ layout: 'note', hidden: ['conversation'] })).toMatch(/must stay visible/);
  });
  it('borne la taille de l’arbre', () => {
    let deep: unknown = 'conversation';
    for (let i = 0; i < 10; i++) deep = { row: [deep] };
    expect(error({ layout: deep })).toMatch(/too many/);
  });
});

describe('ce que l’écran montre', () => {
  it('un panneau placé nulle part rejoint les onglets principaux ; caché, non', () => {
    expect(blocksOf(placed(DEFAULT_LAYOUT, ['a']))).toEqual(['note', 'artifacts', 'branches', 'panel:a', 'conversation', 'tasks', 'processes']);
    expect(blocksOf(placed({ ...DEFAULT_LAYOUT, hidden: ['panel:a'] }, ['a']))).not.toContain('panel:a');
  });
  it('un panneau posé à gauche n’attire pas les autres : ils vont avec la note', () => {
    const l = ok({ layout: { row: [{ tabs: ['panel:a'], size: 20 }, { tabs: ['note'] }, 'conversation'] } });
    expect(placed(l, ['a', 'b'])).toEqual({ row: [{ tabs: ['panel:a'], size: 20 }, { tabs: ['note', 'panel:b'] }, 'conversation'] });
  });
  it('un panneau disparu ne laisse pas de trou', () => {
    const l = ok({ layout: { row: ['conversation', { column: ['panel:vieux'] }] } });
    expect(placed(l, [])).toBe('conversation');
  });
  it('sans aucun onglet, un nouveau panneau s’ouvre à gauche', () => {
    expect(blocksOf(placed({ layout: 'conversation' }, ['a']))).toEqual(['panel:a', 'conversation']);
  });
});

describe('la changer', () => {
  it('cacher puis montrer un bloc', () => {
    const l = hide(DEFAULT_LAYOUT, [], 'branches');
    expect(blocksOf(l.layout)).not.toContain('branches');
    expect(closed(l, ['a'])).toEqual(['branches']);
    expect(closed(show(l, [], 'branches'), [])).toEqual([]);
    expect(show(l, [], 'branches').hidden).toBeUndefined();
  });
  it('la conversation ne se cache pas', () => {
    expect(hide(DEFAULT_LAYOUT, [], 'conversation')).toBe(DEFAULT_LAYOUT);
  });
  it('poser un bloc contre un bord : le reste garde sa forme, et le fichier écrit se relit', () => {
    for (const side of ['left', 'right', 'top', 'bottom'] as const) {
      const l = move(DEFAULT_LAYOUT, ['a'], 'panel:a', side);
      expect(blocksOf(l.layout).at(side === 'left' || side === 'top' ? 0 : -1)).toBe('panel:a');
      expect(ok(JSON.parse(JSON.stringify(l)))).toEqual(l);
    }
  });
  it('les tailles d’un groupe, par son chemin', () => {
    const l = resize(DEFAULT_LAYOUT, [], [], [30, 70]) as Layout & { layout: { row: { size: number }[] } };
    expect(l.layout.row.map((c) => c.size)).toEqual([30, 70]);
  });
  it('les parts : ce qui manque se partage le reste, le total fait 100', () => {
    expect(shares({ row: [{ tabs: ['note'], size: 60 }, 'conversation'] })).toEqual([60, 40]);
    expect(shares({ row: ['note', 'conversation'] })).toEqual([50, 50]);
    expect(shares({ row: [{ tabs: ['note'], size: 100 }, 'conversation'] }).reduce((a, b) => a + b)).toBeCloseTo(100);
  });
});
