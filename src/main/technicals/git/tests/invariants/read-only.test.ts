// Invariant de git dans VibeCoder. Protégé : si un test échoue, corriger le code.
//   Note 0.8.0, « Ce que ça ne doit pas faire » : modifier le dépôt depuis le
//   principal — il ne lance git qu'en lecture, sur une liste fermée de
//   sous-commandes, sans qu'un argument venu d'ailleurs puisse devenir une
//   option ; commit, push, rebase, checkout passent par l'agent, dans la
//   conversation, avec ses autorisations.
// Les appels relevés au passage (Run) ; et sur du réel : un dépôt temporaire
// (git init, commits), le vrai git.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { GIT_READ, gitReader, gitRun, type Run } from 'technicals/git';

const READ: readonly string[] = GIT_READ;

// Un Run qui relève ses appels, sans rien lancer.
function recorder() {
  const calls: string[][] = [];
  const run: Run = async (args) => { calls.push(args); return null; };
  return { calls, run };
}

describe('seulement des sous-commandes en lecture', () => {
  it('GIT_READ ne contient aucune commande qui écrit', () => {
    const WRITE = ['commit', 'push', 'pull', 'fetch', 'checkout', 'switch', 'reset', 'rebase', 'merge', 'branch', 'tag', 'clean',
      'stash', 'config', 'remote', 'add', 'rm', 'mv', 'gc', 'update-ref', 'worktree'];
    // aucune commande qui écrit dans la liste fermée
    expect(READ.filter((c) => WRITE.includes(c))).toEqual([]);
  });
});

describe('un argument venu d’ailleurs ne devient jamais une option', () => {
  it('exists : un ref qui commence par « - » (--output=…) est refusé sans lancer git', async () => {
    const { calls, run } = recorder();
    // refusé
    expect(await gitReader(run).exists('--output=/tmp/x', 'a.txt')).toBe(false);
    // sans que git soit lancé
    expect(calls).toEqual([]);
  });

  it('sync : une base qui commence par « - » (--output=…) n’arrive jamais à git', async () => {
    const { calls, run } = recorder();

    await gitReader(run).sync('--output=/tmp/x');

    // aucun argument lancé ne porte la base
    expect(calls.flat().filter((a) => a.includes('--output'))).toEqual([]);
  });

  it('un ref hors de [A-Za-z0-9._/-] (« HEAD; rm -rf ~ ») est refusé sans lancer git', async () => {
    const { calls, run } = recorder();
    // refusé
    expect(await gitReader(run).exists('HEAD; rm -rf ~', 'a.txt')).toBe(false);
    // sans que git soit lancé
    expect(calls).toEqual([]);
  });
});

describe('sur un vrai dépôt', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vibecoder-git-'));
  afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));
  // git pour préparer et observer un dépôt (le test, pas le code testé).
  const git = (dir: string, ...args: string[]) => execFileSync('git',
    ['-C', dir, '-c', 'user.name=Essai', '-c', 'user.email=essai@exemple.fr', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8' });

  // Un dépôt neuf par cas : main, puis une branche feat/x avec un commit ; une
  // modification non commitée, un fichier non suivi, et un fichier suivi
  // touché sans être modifié (un `git status` ordinaire réécrirait l'index
  // pour le rafraîchir).
  let n = 0;
  function repo() {
    const dir = path.join(tmp, `depot-${n++}`);
    fs.mkdirSync(dir);
    git(dir, 'init', '-q', '-b', 'main');
    fs.writeFileSync(path.join(dir, 'a.txt'), 'un\n');
    git(dir, 'add', 'a.txt');
    git(dir, 'commit', '-q', '-m', 'premier');
    git(dir, 'checkout', '-q', '-b', 'feat/x');
    fs.writeFileSync(path.join(dir, 'b.txt'), 'deux\n');
    git(dir, 'add', 'b.txt');
    git(dir, 'commit', '-q', '-m', 'second');
    fs.writeFileSync(path.join(dir, 'a.txt'), 'un, modifié\n');
    fs.writeFileSync(path.join(dir, 'c.txt'), 'pas suivi\n');
    const hourAgo = new Date(Date.now() - 3_600_000);
    fs.utimesSync(path.join(dir, 'b.txt'), hourAgo, hourAgo);
    return dir;
  }

  // Le vrai git d'un dépôt neuf, chaque appel relevé.
  function recordedGit() {
    const real = gitRun(repo());
    const calls: string[][] = [];
    const run: Run = (args) => { calls.push(args); return real(args); };
    return { calls, run };
  }
  const outside = (calls: string[][]) => calls.map((a) => a[0]).filter((c) => !READ.includes(c));

  it('facts() : chaque appel est une sous-commande de GIT_READ', async () => {
    const { calls, run } = recordedGit();
    await gitReader(run).facts();
    // git a bien été interrogé
    expect(calls.length).toBeGreaterThan(0);
    // et seulement en lecture
    expect(outside(calls)).toEqual([]);
  });

  // Un dépôt neuf dont feat/x suit une branche distante (origin : le dépôt
  // lui-même), pour que sync lise @{u} et origin/main.
  function tracking() {
    const dir = repo();
    git(dir, 'remote', 'add', 'origin', dir);
    git(dir, 'fetch', '-q', 'origin');
    git(dir, 'branch', '-q', '--set-upstream-to=origin/main');
    return dir;
  }

  it('branches() : chaque appel est une sous-commande de GIT_READ', async () => {
    const { calls, run } = recordedGit();

    await gitReader(run).branches();

    // git a bien été interrogé
    expect(calls.length).toBeGreaterThan(0);
    // et seulement en lecture
    expect(outside(calls)).toEqual([]);
  });

  it('sync(base) : chaque appel est une sous-commande de GIT_READ', async () => {
    const real = gitRun(tracking());
    const calls: string[][] = [];
    const run: Run = (args) => { calls.push(args); return real(args); };

    await gitReader(run).sync('main');

    // git a bien été interrogé
    expect(calls.length).toBeGreaterThan(0);
    // et seulement en lecture
    expect(outside(calls)).toEqual([]);
  });

  it('branches() et sync() laissent l’état, les références et l’index du dépôt tels quels', async () => {
    const dir = tracking();
    // ce que git en montre (sans prendre de verrou), ses références, son index
    const snapshot = () => [
      git(dir, '--no-optional-locks', 'status', '--porcelain', '--branch'),
      git(dir, 'for-each-ref'),
      fs.readFileSync(path.join(dir, '.git', 'index')).toString('base64'),
    ];
    const before = snapshot();
    const reader = gitReader(gitRun(dir));

    await reader.branches();
    await reader.sync('main');

    // rien n'a bougé
    expect(snapshot()).toEqual(before);
  });

  it('un relevé laisse l’état, les références et l’index du dépôt tels quels', async () => {
    const dir = repo();
    // ce que git en montre (sans prendre de verrou), ses références, son index
    const snapshot = () => [
      git(dir, '--no-optional-locks', 'status', '--porcelain', '--branch'),
      git(dir, 'for-each-ref'),
      fs.readFileSync(path.join(dir, '.git', 'index')).toString('base64'),
    ];
    const before = snapshot();
    const reader = gitReader(gitRun(dir));
    await reader.facts();
    await reader.exists('HEAD', 'b.txt');
    await reader.ignored('.');
    // rien n'a bougé
    expect(snapshot()).toEqual(before);
  });
});
