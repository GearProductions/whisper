// Invariants des opérations que l'appli fait elle-même (runVibe, controllers/ops) sur un dépôt git réel et son distant
// local :
//   - changer de branche est refusé avec des modifications non commitées, et pour un agent enfant d'un worktree ;
//   - un rebase en conflit laisse la branche comme avant ;
//   - pousser n'écrase jamais ce qu'un autre a poussé ;
//   - une branche absente du dernier relevé, un nom d'opération inconnu : refusés.
// Protégé : si un test échoue, corriger le code.
// Sur le vrai principal et le décor commun (app/tests/harness) ; faux : Electron, le SDK de Claude Code.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { click, closeAll, fakeClaude, fakeElectron, git, openPanel, profile, remote, repo, repoResources, write, writeConfig } from 'app/tests/harness';

const electron = fakeElectron();
const claude = fakeClaude();
vi.mock('electron', () => electron.module);
vi.mock('technicals/claude', () => claude.module);
vi.mock('technicals/paths', () => repoResources());

const BRANCH = 'feat/0.9.0-essai';
const AGENT = { model: '', effort: '', mode: 'default', sessionId: null };
let root = '';
let dir = '';
let bare = '';
let wt = '';

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  // L'identité que git lit : la CI n'en a pas, et l'appli lance git avec son environnement.
  for (const k of ['GIT_AUTHOR_NAME', 'GIT_COMMITTER_NAME']) vi.stubEnv(k, 't');
  for (const k of ['GIT_AUTHOR_EMAIL', 'GIT_COMMITTER_EMAIL']) vi.stubEnv(k, 't@t');
  root = profile('whisper-ops-');
  dir = path.join(root, 'projet');
  repo(dir);
  bare = remote(dir);
  wt = path.join(root, 'wt');
  git(dir, 'worktree', 'add', '-q', '-b', 'enfant', wt);
  writeConfig(root, [
    { ...AGENT, id: 'a1', name: 'projet', dir },
    { ...AGENT, id: 'a2', name: 'enfant', dir: wt, parent: { id: 'a1' } },
  ]);
});
afterEach(async () => { await closeAll(); vi.unstubAllEnvs(); });

const head = (cwd = dir, ref = 'HEAD') => git(cwd, 'rev-parse', ref).trim();
const current = (cwd = dir) => git(cwd, 'rev-parse', '--abbrev-ref', 'HEAD').trim();
const commit = (cwd: string, file: string, text: string) => {
  write(path.join(cwd, file), text);
  git(cwd, 'add', '.');
  git(cwd, 'commit', '-q', '-m', text);
};

describe('changer de branche', () => {
  it('témoin : un dossier propre change de branche', async () => {
    await openPanel('a1');
    expect(await click('switch-branch', { branch: 'main' })).toEqual({ ok: true });
    expect(current()).toBe('main');
  });

  it.each(['switch-branch', 'new-here'])('%s avec des modifications non commitées : refusé, rien ne bouge', async (op) => {
    write(path.join(dir, 'en-cours.txt'), 'x');
    await openPanel('a1');
    expect((await click(op, { branch: op === 'new-here' ? 'autre' : 'main' })).ok).toBe(false);
    expect(current()).toBe(BRANCH);
    expect(fs.readFileSync(path.join(dir, 'en-cours.txt'), 'utf8')).toBe('x');
  });

  it.each(['switch-branch', 'new-here'])('%s pour un agent enfant : refusé, le worktree reste sur sa branche', async (op) => {
    await openPanel('a2');
    expect((await click(op, { branch: op === 'new-here' ? 'autre' : 'main' })).ok).toBe(false);
    expect(current(wt)).toBe('enfant');
  });
});

describe('rebaser', () => {
  it('en conflit : annulé, la branche comme avant', async () => {
    commit(dir, 'x.txt', 'ICI');
    git(dir, 'checkout', '-q', 'main');
    commit(dir, 'x.txt', 'LA-BAS');
    git(dir, 'checkout', '-q', BRANCH);
    const before = head();
    await openPanel('a1');

    const r = await click('rebase', { onto: 'main' });

    expect(r.ok).toBe(false);
    expect(head()).toBe(before);
    expect(current()).toBe(BRANCH);
    expect(git(dir, 'status', '--porcelain')).toBe('');
    expect(fs.existsSync(path.join(dir, '.git', 'rebase-merge'))).toBe(false);
  });
});

describe('pousser', () => {
  // Un autre pousse sur la même branche.
  function otherPushes() {
    const other = path.join(root, 'autre');
    git(root, 'clone', '-q', '-b', BRANCH, bare, other);
    commit(other, 'autre.txt', 'SON TRAVAIL');
    git(other, 'push', '-q');
    return head(other);
  }

  it('témoin : un commit de plus part', async () => {
    commit(dir, 'x.txt', 'ICI');
    await openPanel('a1');
    expect(await click('push')).toEqual({ ok: true });
    expect(head(bare, BRANCH)).toBe(head());
  });

  it.each([false, true])('le commit d’un autre sur le distant n’est pas écrasé (récupéré avant : %s)', async (fetched) => {
    const theirs = otherPushes();
    commit(dir, 'x.txt', 'ICI');
    await openPanel('a1');
    if (fetched) await click('fetch');

    expect((await click('push')).ok).toBe(false);

    expect(head(bare, BRANCH)).toBe(theirs);
  });
});

describe('ce que la page ne peut pas désigner', () => {
  it('une branche absente du dernier relevé : refusée', async () => {
    await openPanel('a1');
    git(dir, 'branch', 'apres-le-releve', 'main');
    const before = head();

    expect((await click('switch-branch', { branch: 'apres-le-releve' })).ok).toBe(false);
    expect((await click('rebase', { onto: 'HEAD~1' })).ok).toBe(false);

    expect(current()).toBe(BRANCH);
    expect(head()).toBe(before);
  });

  it.each(['__proto__', 'toString', 'constructor', 'hasOwnProperty', 'commit', '', 7])('l’opération %j : inconnue, refusée', async (op) => {
    await openPanel('a1');
    const { runVibe } = await import('app/controllers');
    expect(await runVibe(op, {})).toMatchObject({ ok: false });
    expect(current()).toBe(BRANCH);
  });
});
