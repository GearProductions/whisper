// La source `{branch}` d'un panneau : le fichier de la branche de l'agent affiché, relu quand elle change.
// Sur le vrai principal et le décor commun (app/tests/harness) ; faux : Electron, le SDK.
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { closeAll, fakeClaude, fakeElectron, openPanel, profile, repoResources, write, writeConfig } from 'app/tests/harness';

const electron = fakeElectron();
const claude = fakeClaude();
vi.mock('electron', () => electron.module);
vi.mock('technicals/claude', () => claude.module);
vi.mock('technicals/paths', () => repoResources());

beforeEach(() => { vi.resetModules(); vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }); });
afterEach(closeAll);

it('invariants, livré : le fichier de la branche affichée, et rien sans branche', async () => {
  const root = profile('whisper-branche-');
  const dir = path.join(root, 'projet');
  const head = (text: string) => write(path.join(dir, '.git', 'HEAD'), text);
  head('ref: refs/heads/feat/0.2.0-quota\n');
  writeConfig(root, [{ model: '', effort: '', mode: 'default', sessionId: null, id: 'a1', name: 'projet', dir }]);
  const { projectArtifactsPath, readPanel } = await import('app/controllers');
  write(path.join(projectArtifactsPath(dir), 'invariants', 'feat-0.2.0-quota.md'), 'QUOTA');
  await openPanel('a1');
  const read = () => readPanel('invariants', 'invariants/{branch}.md');
  expect(await read()).toEqual({ ok: true, text: 'QUOTA' });
  expect((await readPanel('invariants', 'invariants/feat-0.2.0-quota.md')).ok).toBe(false);   // pas déclarée telle quelle
  head('ref: refs/heads/main\n');
  expect((await read()).ok).toBe(false);
  head('0123456789abcdef0123456789abcdef01234567\n');
  expect((await read()).ok).toBe(false);
});
