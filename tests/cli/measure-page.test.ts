// Variants de la page du skill mesure (note 0.16.0, docs/tickets/feat/0.16.0-mode-mesure.md) :
// plugin/bin/measure-page.mjs, en JS lancé par node sans construction ; chargé tel quel.
// Les invariants (aucun texte de conversation dans la page) : tests/invariants/measure-confined.test.ts.
// Ne connaissent pas : le disque, les transcriptions, le réseau. Utilisés par npm test.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

type Row = { branch: string; cost: number; byFamily: Record<string, number>; minutes: number; sessions: number; first: string; last: string;
  actions: { action: string; cost: number; minutes: number; sessions: number }[]; gapCost?: number | null; gapMinutes?: number | null };
type Opts = { measuredAt: string; base: string[]; references: string[] };
const { escapeHtml, renderPage } = await import(pathToFileURL(path.resolve(__dirname, '../../resources/vibecoder/plugin/bin/measure-page.mjs')).href) as {
  escapeHtml(text: string): string;
  renderPage(rows: Row[], opts: Opts): string;
};

const row = (branch: string, o: Partial<Row> = {}): Row => ({ branch, cost: 12.5, byFamily: { opus: 10, sonnet: 2.5 }, minutes: 42, sessions: 3,
  first: '2026-12-01T10:00:00.000Z', last: '2026-12-02T10:00:00.000Z', actions: [{ action: '/vibecoder:forme', cost: 7.25, minutes: 9, sessions: 2 }], ...o });
const opts: Opts = { measuredAt: '2026-12-15', base: ['master'], references: [] };
// les lignes de la table des branches, repérées par leur classe
const bars = (html: string) => html.match(/<div class="bar"/g)?.length ?? 0;

describe('renderPage', () => {
  it('un nom de branche avec < > & " : échappé', () => {
    const name = 'feat/<b>x</b>&"y"\'';
    const html = renderPage([row(name, { actions: [{ action: '/<i>&"', cost: 1, minutes: 1, sessions: 1 }] })], opts);
    expect(html).not.toContain('<b>x');
    expect(html).not.toContain('<i>');
    expect(html).toContain(escapeHtml(name));
    expect(escapeHtml(name)).toBe('feat/&lt;b&gt;x&lt;/b&gt;&amp;&quot;y&quot;&#39;');
  });
  it('aucun script, aucune ressource distante', () => {
    const html = renderPage([row('feat/a'), row('master')], { ...opts, references: ['feat/a'] });
    expect(html).not.toMatch(/<script|<link|<img|<iframe|\bsrc=|\bhref=|https?:|\son\w+=/i);
  });
  it('une ligne par branche : coût, coût par famille, temps actif, sessions', () => {
    const html = renderPage([row('feat/a')], opts);
    expect(html).toContain('feat/a');
    expect(html).toContain('12,50 $');
    expect(html).toContain('Opus : 10,00 $');
    expect(html).toContain('Sonnet : 2,50 $');
    expect(html).toContain('42 min');
    expect(html).toContain('2026-12-01');
  });
  it('la branche de base : une ligne, mais hors des barres', () => {
    const only = renderPage([row('feat/a')], opts);
    const both = renderPage([row('feat/a'), row('master', { cost: 500 })], opts);
    expect(both).toContain('master');
    expect(bars(both)).toBe(bars(only));
    // la barre de la branche n'est pas écrasée par le coût de la base
    expect(both).toContain('width:100.00%');
  });
  it('sans écart (aucune référence) : pas de colonne d’écart', () => {
    const html = renderPage([row('feat/a', { gapCost: null, gapMinutes: null }), row('feat/b')], opts);
    expect(html).not.toMatch(/Écart/i);
  });
  it('avec des écarts : une colonne, le signe et le pourcentage', () => {
    const html = renderPage([row('feat/a', { gapCost: -19.4, gapMinutes: 29.6 }), row('master', { gapCost: null, gapMinutes: null })], { ...opts, references: ['feat/r'] });
    expect(html).toMatch(/Écart/);
    expect(html).toContain('−19 %');
    expect(html).toContain('+30 %');
  });
  it('le détail par action d’une branche', () => {
    const html = renderPage([row('feat/a', { actions: [{ action: '/vibecoder:forme', cost: 7.25, minutes: 9, sessions: 2 }, { action: 'conversation', cost: 5.25, minutes: 33, sessions: 1 }] })], opts);
    for (const text of ['/vibecoder:forme', '7,25 $', '9 min', 'conversation', '5,25 $', '33 min']) expect(html).toContain(text);
  });
  it('aucune branche : une page, un mot', () => {
    expect(renderPage([], opts)).toContain('Aucune');
  });
});
