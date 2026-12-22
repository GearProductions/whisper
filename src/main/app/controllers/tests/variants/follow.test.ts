// Variants du fichier suivi (controllers/follow) : un artefact en texte suit le disque ; Enregistrer est refusé pour un
// autre id, un fichier lu en partie (au-delà d'artifactTextMax), un fichier supprimé ou un texte trop gros ; une image
// ne se suit pas. La note : invariants.
// Sur le vrai principal et le décor commun (app/tests/harness) ; faux : Electron, le SDK de Claude Code.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeAll, fakeClaude, fakeElectron, openPanel, profile, repoResources, settle, viewOf, write, writeConfig } from 'app/tests/harness';

const electron = fakeElectron();
const claude = fakeClaude();
vi.mock('electron', () => electron.module);
vi.mock('technicals/claude', () => claude.module);
vi.mock('technicals/paths', () => repoResources());

const MAX = 100;
let arts = '';

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  const root = profile('whisper-follow-');
  writeConfig(root, [{ id: 'a1', dir: root, name: 'essai', model: '', effort: '', mode: 'default', sessionId: null }], { artifactTextMax: MAX });
  const { projectArtifactsPath } = await import('app/controllers');
  arts = projectArtifactsPath(root);
  write(path.join(arts, 'plan.md'), 'PLAN');
  write(path.join(arts, 'long.txt'), 'x'.repeat(MAX + 1));
  write(path.join(arts, 'image.png'), 'IMAGE');
});
afterEach(closeAll);

// Le panneau ouvert, l'artefact `name` suivi ; ce que la page reçoit et Enregistrer.
async function follow(name: string) {
  const panel = await openPanel('a1');
  const { followCode, saveCode } = await import('app/controllers');
  const id = viewOf(panel).artifacts.find((a) => a.name === name)!.id;
  followCode(id);
  const pushed = () => panel.sent.filter(([ch]) => ch === 'conv:vibeCode').at(-1)?.[1] as { text: string | null; truncated?: boolean } | null;
  return { pushed, save: (text: unknown, as: unknown = id) => saveCode(as, text) };
}
const read = (name: string) => fs.readFileSync(path.join(arts, name), 'utf8');

describe('suivre et enregistrer un artefact en texte', () => {
  it('suivi, il suit le disque ; enregistré par son id', async () => {
    const f = await follow('plan.md');
    expect(f.pushed()).toMatchObject({ text: 'PLAN' });
    write(path.join(arts, 'plan.md'), 'CHANGE');
    await vi.waitFor(() => expect(f.pushed()).toMatchObject({ text: 'CHANGE' }));
    expect(f.save('NEUF')).toEqual({ ok: true });
    expect(read('plan.md')).toBe('NEUF');
    await settle();
  });

  it('refusé : un autre id, un texte trop gros ou pas un texte', async () => {
    const f = await follow('plan.md');
    expect(f.save('NEUF', 'a999').ok).toBe(false);
    expect(f.save('x'.repeat(MAX + 1)).ok).toBe(false);
    expect(f.save({ text: 'NEUF' }).ok).toBe(false);
    expect(read('plan.md')).toBe('PLAN');
  });

  it('refusé : un fichier lu en partie, qui perdrait sa fin', async () => {
    const f = await follow('long.txt');
    expect(f.pushed()).toMatchObject({ truncated: true });
    expect(f.save('COURT').ok).toBe(false);
    expect(read('long.txt')).toBe('x'.repeat(MAX + 1));
  });

  it('refusé : un fichier supprimé, qui n’est pas recréé', async () => {
    const f = await follow('plan.md');
    fs.rmSync(path.join(arts, 'plan.md'));
    expect(f.save('NEUF').ok).toBe(false);
    expect(fs.existsSync(path.join(arts, 'plan.md'))).toBe(false);
  });

  it('une image ne se suit pas : null poussé, rien à enregistrer', async () => {
    const f = await follow('image.png');
    expect(f.pushed()).toBeNull();
    expect(f.save('NEUF').ok).toBe(false);
    expect(read('image.png')).toBe('IMAGE');
  });
});
