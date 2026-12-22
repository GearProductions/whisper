// Invariants des panneaux d'un projet (controllers/panels) et de sa disposition :
//   - un panneau ne lit qu'une source que son panel.json déclare (ou son propre state.json), jamais par `..`, un chemin
//     absolu ni un lien ;
//   - savePanel n'écrit que son state.json, STATE_MAX octets au plus ;
//   - resolvePanel ne répond que pour l'agent affiché, avec PANEL_CSP, l'API avant les scripts de la page ;
//   - un layout.json cassé garde la dernière bonne disposition et dit pourquoi.
// Protégé : si un test échoue, corriger le code.
// Sur le vrai principal et le décor commun (app/tests/harness), vrais fichiers et liens ; faux : Electron, le SDK.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PANEL_CSP, STATE_MAX } from 'core/vibecoder';
import { DEFAULT_LAYOUT } from 'shared/layout';
import { closeAll, fakeClaude, fakeElectron, openPanel, profile, repoResources, write, writeConfig } from 'app/tests/harness';

const electron = fakeElectron();
const claude = fakeClaude();
vi.mock('electron', () => electron.module);
vi.mock('technicals/claude', () => claude.module);
vi.mock('technicals/paths', () => repoResources());

const AGENT = { model: '', effort: '', mode: 'default', sessionId: null };
const PAGE = '<!doctype html><html><head><script>page()</script></head><body></body></html>';
const SECRET = 'SECRET_DEHORS';
let root = '';
let arts = '';
let secret = '';

// Tout sous un dossier, sans suivre aucun lien : chemin → contenu.
const snapshot = (dir: string) => Object.fromEntries(fs.readdirSync(dir, { recursive: true }).map(String).sort().map((n) => {
  const st = fs.lstatSync(path.join(dir, n));
  return [n, st.isFile() ? fs.readFileSync(path.join(dir, n), 'utf8') : st.isDirectory() ? 'dossier' : 'lien'];
}));

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  root = profile('whisper-panels-');
  const dir = path.join(root, 'projet');
  fs.mkdirSync(dir, { recursive: true });
  writeConfig(root, [
    { ...AGENT, id: 'a1', name: 'projet', dir },
    { ...AGENT, id: 'a2', name: 'autre', dir: path.join(root, 'autre') },
  ]);
  const { projectArtifactsPath } = await import('app/controllers');
  arts = projectArtifactsPath(dir);
  secret = path.join(root, 'secret.md');
  write(secret, SECRET);
  write(path.join(arts, 'notes.md'), 'NOTES');
  write(path.join(arts, 'autre.md'), 'PAS DECLARE');
  write(path.join(arts, 'panels', 'essai', 'index.html'), PAGE);
});
afterEach(closeAll);

const declare = (...reads: string[]) => write(path.join(arts, 'panels', 'essai', 'panel.json'), JSON.stringify({ reads }));
async function open() {
  await openPanel('a1');
  return import('app/controllers');
}

describe('lire', () => {
  it('témoin : une source déclarée, et son state.json', async () => {
    declare('notes.md');
    write(path.join(arts, 'panels', 'essai', 'state.json'), 'ETAT');
    const { readPanel } = await open();
    expect(await readPanel('essai', 'notes.md')).toEqual({ ok: true, text: 'NOTES' });
    expect(await readPanel('essai', 'state.json')).toEqual({ ok: true, text: 'ETAT' });
  });

  it('une source que panel.json ne déclare pas : refusée', async () => {
    declare('notes.md');
    const { readPanel } = await open();
    for (const source of ['autre.md', 'app:metrics', 'panels/essai/panel.json']) expect((await readPanel('essai', source)).ok).toBe(false);
  });

  it('`..` ou un chemin absolu, même déclaré : refusé', async () => {
    const up = path.relative(arts, secret).split(path.sep).join('/');
    declare(up, secret, 'notes.md');
    const { readPanel } = await open();
    for (const source of [up, secret]) expect(await readPanel('essai', source)).not.toMatchObject({ ok: true });
  });

  it('un lien, fichier, dossier ou state.json, même déclaré : rien du dehors', async () => {
    fs.symlinkSync(secret, path.join(arts, 'lien.md'));
    fs.symlinkSync(root, path.join(arts, 'dehors'));
    fs.symlinkSync(secret, path.join(arts, 'panels', 'essai', 'state.json'));
    declare('lien.md', 'dehors/secret.md');
    const { readPanel } = await open();
    for (const source of ['lien.md', 'dehors/secret.md', 'state.json']) expect((await readPanel('essai', source)).ok).toBe(false);
  });

  it('un nom de panneau qui n’en est pas un : refusé', async () => {
    const { readPanel } = await open();
    for (const name of ['..', '../essai', 'essai/..', 'absent', 7]) expect((await readPanel(name, 'state.json')).ok).toBe(false);
  });
});

describe('écrire', () => {
  it('savePanel n’écrit que le state.json de ce panneau', async () => {
    const { savePanel } = await open();
    const before = snapshot(root);
    expect(savePanel('essai', 'ETAT')).toEqual({ ok: true });
    const state = path.relative(root, path.join(arts, 'panels', 'essai', 'state.json'));
    const after = snapshot(root);
    expect(after[state]).toBe('ETAT');
    delete after[state];
    delete after['config.json'];
    delete before['config.json'];
    expect(after).toEqual(before);
  });

  it('au-delà de STATE_MAX, autre chose qu’un texte, un autre nom : rien d’écrit', async () => {
    const { savePanel } = await open();
    const before = snapshot(arts);
    expect(savePanel('essai', 'x'.repeat(STATE_MAX + 1)).ok).toBe(false);
    expect(savePanel('essai', { a: 1 }).ok).toBe(false);
    expect(savePanel('../essai', 'ETAT').ok).toBe(false);
    expect(snapshot(arts)).toEqual(before);
  });

  it('le dossier des panneaux devenu un lien : rien n’arrive dans sa cible', async () => {
    const outside = path.join(root, 'ailleurs');
    fs.mkdirSync(outside);
    const { savePanel } = await open();
    fs.rmSync(path.join(arts, 'panels'), { recursive: true });
    fs.symlinkSync(outside, path.join(arts, 'panels'));
    savePanel('metriques', 'ETAT');   // un panneau livré : son state.json irait sous panels/
    expect(fs.readdirSync(outside, { recursive: true }).filter((n) => String(n).endsWith('.json'))).toEqual([]);
  });
});

describe('la page servie', () => {
  it('pour l’agent affiché : PANEL_CSP, l’API avant les scripts de la page', async () => {
    const { resolvePanel } = await open();
    const served = resolvePanel(new URL('vibe-panel://essai.a1/index.html')) as { body: string; csp: string };
    expect(served.csp).toBe(PANEL_CSP);
    expect(served.body.indexOf('window.vibe')).toBeGreaterThan(-1);
    expect(served.body.indexOf('window.vibe')).toBeLessThan(served.body.indexOf('page()'));
  });

  it('un autre agent, un autre chemin : rien', async () => {
    const { resolvePanel } = await open();
    for (const url of [
      'vibe-panel://essai.a2/index.html', 'vibe-panel://essai.a1/panel.json', 'vibe-panel://essai.a1/state.json',
      'vibe-panel://essai.a1/..%2Findex.html', 'vibe-panel://..%2Fessai.a1/index.html', 'vibe-panel://absent.a1/index.html', 'vibe-panel://a1/index.html',
    ]) expect(resolvePanel(new URL(url))).toBeNull();
  });
});

describe('la disposition', () => {
  it('un layout.json cassé : la dernière bonne, et pourquoi ; sans fichier : celle d’origine', async () => {
    const { layoutOf } = await open();
    const agent = (await import('app/settings')).loadConfig().agents[0];
    const file = path.join(arts, 'panels', 'layout.json');
    expect(layoutOf(agent)).toEqual({ layout: DEFAULT_LAYOUT, layoutError: null });
    const { saveLayout } = await import('app/controllers');
    saveLayout(agent, { layout: 'conversation' });
    const good = layoutOf(agent);
    expect(good).toEqual({ layout: { layout: 'conversation' }, layoutError: null });
    saveLayout(agent, { layout: 'note' });   // fautive (sans conversation) : rien n'est écrit
    expect(layoutOf(agent)).toEqual(good);
    for (const broken of ['{ pas du json', '{"nimporte": "quoi"}']) {
      fs.writeFileSync(file, broken);
      expect(layoutOf(agent)).toEqual({ layout: good.layout, layoutError: expect.any(String) });
    }
    fs.rmSync(file);
    expect(layoutOf(agent)).toEqual({ layout: DEFAULT_LAYOUT, layoutError: null });
  });
});
