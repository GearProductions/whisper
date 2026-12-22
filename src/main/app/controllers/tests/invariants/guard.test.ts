// Invariants du garde-fou (launchOptions(agent, cfg).guard, avant chaque outil d'un agent, quel que soit son mode) :
//   - modifier un test d'invariant qui existe dans la branche de base se demande à l'utilisateur ; un test que la
//     branche a créé, non ;
//   - git push --force est refusé, --force-with-lease passe ; gh pr merge se demande ;
//   - un texte entre guillemets ou un heredoc (un message de commit) n'est pas une commande.
// Protégé : si un test échoue, corriger le code.
// Sur le vrai principal et le décor commun (app/tests/harness), git réel sur un dépôt d'essai ; faux : Electron, le SDK.
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeClaude, fakeElectron, git, profile, repo, repoResources, write, writeConfig } from 'app/tests/harness';

const electron = fakeElectron();
const claude = fakeClaude();
vi.mock('electron', () => electron.module);
vi.mock('technicals/claude', () => claude.module);
vi.mock('technicals/paths', () => repoResources());

const OLD = 'src/core/a/tests/invariants/old.test.ts';
const NEW = 'src/core/a/tests/invariants/new.test.ts';
let dir = '';

beforeEach(() => {
  vi.resetModules();
  const root = profile('whisper-guard-');
  dir = path.join(root, 'projet');
  repo(dir);
  // Un test protégé sur la base (main) ; la branche en ajoute un autre.
  git(dir, 'checkout', '-q', 'main');
  write(path.join(dir, OLD), 'OLD');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'base');
  git(dir, 'checkout', '-q', 'feat/0.9.0-essai');
  git(dir, 'rebase', '-q', 'main');
  write(path.join(dir, NEW), 'NEW');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'invariants');
  writeConfig(root, [{ id: 'a1', dir, name: 'essai', model: '', effort: '', mode: 'bypassPermissions', sessionId: null }]);
});

async function guard(tool: string, input: unknown) {
  const { launchOptions } = await import('app/controllers');
  const cfg = (await import('app/settings')).loadConfig();
  return launchOptions(cfg.agents[0], cfg).guard(tool, input);
}
const bash = (command: string) => guard('Bash', { command });

describe('un test d’invariant d’avant la branche', () => {
  it.each(['Edit', 'Write'])('%s : se demande', async (tool) => {
    expect(await guard(tool, { file_path: path.join(dir, OLD) })).toMatchObject({ ask: expect.any(String) });
  });

  it('un test que la branche a créé, un fichier pas protégé, une lecture : rien', async () => {
    expect(await guard('Edit', { file_path: path.join(dir, NEW) })).toBeNull();
    expect(await guard('Write', { file_path: path.join(dir, 'src/core/a/tests/invariants/pas-encore.test.ts') })).toBeNull();
    expect(await guard('Edit', { file_path: path.join(dir, 'docs/tickets/feat/0.9.0-essai.md') })).toBeNull();
    expect(await guard('Read', { file_path: path.join(dir, OLD) })).toBeNull();
  });
});

describe('les commandes qui ne se défont pas', () => {
  it.each(['git push --force', 'git push -f origin x', `git -C /tmp push origin +x`, 'cd x && git push --force'])('%s : refusé', async (command) => {
    expect(await bash(command)).toMatchObject({ deny: expect.any(String) });
  });

  it('--force-with-lease et un push ordinaire passent', async () => {
    expect(await bash('git push --force-with-lease origin HEAD')).toBeNull();
    expect(await bash('git push')).toBeNull();
  });

  it('gh pr merge : se demande', async () => {
    expect(await bash('gh pr merge 12 --squash')).toMatchObject({ ask: expect.any(String) });
  });

  it.each([
    `git commit -m "jamais git push --force ni gh pr merge"`,
    `git commit -m 'git push -f'`,
    `git commit -F - <<'EOF'\ngit push --force\ngh pr merge 3\nEOF`,
  ])('dans un message de commit (%s) : rien', async (command) => {
    expect(await bash(command)).toBeNull();
  });
});
