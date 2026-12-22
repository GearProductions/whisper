// Variants du relevé (controllers/survey) : l'écran suit l'agent affiché, à chaque changement, même vers un projet déjà
// montré et resté pareil ; un relevé inchangé du même agent ne repart pas.
// Sur le vrai principal et le décor commun (app/tests/harness) ; faux : Electron, le SDK de Claude Code.
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeAll, fakeClaude, fakeElectron, openPanel, profile, quiet, repo, repoResources, settle, viewOf, writeConfig, type FakeWin } from 'app/tests/harness';

const electron = fakeElectron();
const claude = fakeClaude();
vi.mock('electron', () => electron.module);
vi.mock('technicals/claude', () => claude.module);
vi.mock('technicals/paths', () => repoResources());

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });   // le relevé des 4 s ne rattrape rien
  const root = profile('whisper-survey-');
  writeConfig(root, ['a1', 'a2'].map((id) => {
    const dir = path.join(root, id);
    repo(dir, { branch: `feat/${id}` });
    return { id, dir, name: id, model: '', effort: '', mode: 'default', sessionId: null };
  }));
});
afterEach(closeAll);

const views = (panel: FakeWin) => panel.sent.filter(([ch]) => ch === 'conv:vibe').length;
async function show(id: string) {
  (await import('app/controllers')).showAgent(id);
  await quiet(600);
}

describe('changer d’agent', () => {
  it('l’écran le suit aussitôt, à l’aller comme au retour', async () => {
    const panel = await openPanel('a1');
    expect(viewOf(panel)).toMatchObject({ agentId: 'a1', repo: { branch: 'feat/a1' } });

    await show('a2');
    expect(viewOf(panel)).toMatchObject({ agentId: 'a2', repo: { branch: 'feat/a2' } });

    // rien n'a changé dans a1 depuis : son relevé part quand même
    await show('a1');
    expect(viewOf(panel)).toMatchObject({ agentId: 'a1', repo: { branch: 'feat/a1' } });
  });

  it('deux changements coup sur coup : le dernier gagne', async () => {
    const panel = await openPanel('a1');
    const { showAgent } = await import('app/controllers');
    showAgent('a2');
    showAgent('a1');
    showAgent('a2');
    await quiet(600);
    expect(viewOf(panel).agentId).toBe('a2');
  });
});

it('le même agent, rien n’a changé : rien n’est renvoyé', async () => {
  const panel = await openPanel('a1');
  await settle(1100);   // passé l'écart entre deux relevés
  const before = views(panel);
  await (await import('app/controllers')).refreshVibe();
  expect(views(panel)).toBe(before);
});
