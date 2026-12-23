import { describe, expect, it } from 'vitest';
import { branchPath, METRICS_SOURCE, PANEL_CSP, panelPage, parsePanel } from 'core/vibecoder';

describe('parsePanel', () => {
  it('sans panel.json : le nom du dossier, aucune source', () => {
    expect(parsePanel(null, 'suivi')).toEqual({ title: 'suivi', reads: [] });
  });

  it('son titre, ses sources', () => {
    expect(parsePanel('{"title":" Suivi ","reads":["a-faire.md","notes/x.md","app:metrics"]}', 'suivi'))
      .toEqual({ title: 'Suivi', reads: ['a-faire.md', 'notes/x.md', METRICS_SOURCE] });
  });

  it('le titre de la langue de l’écran, sinon le titre', () => {
    const text = '{"title":"À faire","titles":{"en":"To do"}}';
    expect(parsePanel(text, 'p', 'en').title).toBe('To do');
    expect(parsePanel(text, 'p', 'fr').title).toBe('À faire');
    expect(parsePanel('{"title":"Suivi","titles":null}', 'p', 'en').title).toBe('Suivi');
  });

  it.each(['../secret', '/etc/passwd', 'a/../../b', 'C:\\x', 'a\\b', '', 'a//b', 'app:autre/..', 3])('une source hors du dossier d’artefacts (%j) : écartée, et dite', (source) => {
    const def = parsePanel(JSON.stringify({ reads: ['ok.md', source] }), 'p');
    expect(def.reads).toEqual(['ok.md']);
    expect(def.error).toContain(JSON.stringify(source));
  });

  it('illisible ou d’une autre forme : le reste gardé, l’erreur dite', () => {
    expect(parsePanel('{', 'p')).toMatchObject({ title: 'p', reads: [], error: expect.stringContaining('panel.json') });
    expect(parsePanel('[]', 'p').error).toContain('expected');
    expect(parsePanel('{"title":"T","reads":"x"}', 'p')).toMatchObject({ title: 'T', reads: [], error: expect.stringContaining('reads') });
  });
});

describe('branchPath : {branch} dans une source', () => {
  it.each([
    ['a-faire.md', 'feat/x', 'a-faire.md'], ['a-faire.md', null, 'a-faire.md'],
    ['invariants/{branch}.md', 'feat/0.2.0-quota', 'invariants/feat-0.2.0-quota.md'],
    ['invariants/{branch}.md', 'fix/été chaud', 'invariants/fix-t-chaud.md'],
    ['{branch}', '../../secret', '-..-secret'], ['{branch}', '..', null], ['invariants/{branch}.md', null, null],
  ])('%s sur %s : %s', (source, branch, path) => expect(branchPath(source, branch)).toBe(path));
});

describe('panelPage : l’API avant le code du panneau', () => {
  const before = (html: string, mark: string) => {
    const page = panelPage(html);
    expect(page.indexOf('window.vibe =')).toBeGreaterThan(-1);
    expect(page.indexOf('window.vibe =')).toBeLessThan(page.indexOf(mark));
    return page;
  };
  it('dans son <head>, sinon après <!doctype> et <html>, sinon en tête', () => {
    expect(before('<!doctype html><html><head><title>x</title></head><body></body></html>', '<title>')).toMatch(/^<!doctype html><html><head><style>/);
    expect(before('<!DOCTYPE html>\n<html lang="fr"><script>mien()</script>', 'mien()')).toMatch(/^<!DOCTYPE html>\n<html lang="fr"><style>/);
    expect(before('<p>x</p>', '<p>')).toMatch(/^<!doctype html><style>/);
  });
});

describe('l’allure de l’appli', () => {
  it('la police en data: et le style de base, avant ceux du panneau', () => {
    expect(panelPage('<p>x</p>', 'data:font/woff2;base64,AAAA')).toContain("<style>@font-face{font-family:'Inter';src:url('data:font/woff2;base64,AAAA')");
    const page = panelPage('<style>body{color:red}</style>');
    expect(page).not.toContain('@font-face');
    expect(page.indexOf('var(--vc-text)')).toBeLessThan(page.indexOf('color:red'));
  });
});

describe('PANEL_CSP', () => {
  it('ni réseau, ni cadre, ni formulaire, et une origine à part', () => {
    expect(PANEL_CSP).toMatch(/^sandbox allow-scripts;/);
    expect(PANEL_CSP).toContain("default-src 'none'");
    expect(PANEL_CSP).toContain("form-action 'none'");
    expect(PANEL_CSP).not.toMatch(/https?:|\*|'self'|allow-same-origin|allow-popups|connect-src|frame-src/);
  });
});
