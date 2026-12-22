// Les commandes git des boutons, sur de vrais dépôts (un distant, deux copies) ; un lanceur relevé là où seul l'argv compte.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { directGit, type Launch } from 'technicals/direct';

const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'whisper-direct-')));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));
const git = (dir: string, ...args: string[]) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: 'pipe' }).trim();
const commit = (dir: string, file: string, text: string) => {
  fs.writeFileSync(path.join(dir, file), text);
  git(dir, 'add', file); git(dir, 'commit', '-q', '-m', `${file} ${text}`);
};
let n = 0;
function clone(origin: string) {
  const dir = path.join(tmp, `copie-${n++}`);
  execFileSync('git', ['clone', '-q', origin, dir], { stdio: 'pipe' });
  for (const [k, v] of [['user.name', 'Essai'], ['user.email', 'essai@exemple.fr'], ['commit.gpgsign', 'false']]) git(dir, 'config', k, v);
  return dir;
}
// Un distant avec main, et une copie sur feat/x déjà poussée.
function setup() {
  const origin = path.join(tmp, `distant-${n++}.git`);
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
  const dir = clone(origin);
  git(dir, 'checkout', '-q', '-B', 'main');
  commit(dir, 'a.txt', 'un'); git(dir, 'push', '-q', '-u', 'origin', 'main');
  git(dir, 'switch', '-q', '-c', 'feat/x'); commit(dir, 'x.txt', 'x'); git(dir, 'push', '-q', '-u', 'origin', 'feat/x');
  return { origin, dir, run: directGit({ dir, prefix: [], lang: 'fr' }) };
}

describe('directGit', () => {
  it('rebaser puis pousser : la base passe dessous, le distant suit', async () => {
    const { origin, dir, run } = setup();
    const other = clone(origin); commit(other, 'b.txt', 'autre'); git(other, 'push', '-q');

    expect(await run.rebase('origin/main')).toMatchObject({ ok: true, line: 'Rebasée sur origin/main.' });
    expect(await run.push()).toMatchObject({ ok: true, line: 'Poussée.' });

    expect(fs.existsSync(path.join(dir, 'b.txt'))).toBe(true);
    expect(git(dir, 'rev-parse', 'origin/feat/x')).toBe(git(dir, 'rev-parse', 'HEAD'));
  });

  it('un rebase en conflit est annulé : la branche reste où elle était', async () => {
    const { origin, dir, run } = setup();
    const other = clone(origin); commit(other, 'x.txt', 'autre'); git(other, 'push', '-q');
    const head = git(dir, 'rev-parse', 'HEAD');

    const r = await run.rebase('origin/main');

    expect(r.ok).toBe(false);
    expect(r.line).toContain('(rebase annulé)');
    expect(git(dir, 'rev-parse', 'HEAD')).toBe(head);
    expect(git(dir, 'status', '--porcelain')).toBe('');
  });

  it('pousser n’efface jamais le commit qu’un autre a poussé, même déjà relevé par un fetch', async () => {
    const { origin, dir, run } = setup();
    const other = clone(origin); git(other, 'switch', '-q', 'feat/x'); commit(other, 'y.txt', 'autre'); git(other, 'push', '-q');
    commit(dir, 'z.txt', 'mien');
    await run.fetch();

    expect((await run.push()).ok).toBe(false);

    expect(git(origin, 'log', '-1', '--format=%s', 'feat/x')).toBe('y.txt autre');
  });

  it('tirer : avance rapide seulement ; créer une branche depuis un point', async () => {
    const { origin, dir, run } = setup();
    const other = clone(origin); git(other, 'switch', '-q', 'feat/x'); commit(other, 'y.txt', 'autre'); git(other, 'push', '-q');
    expect((await run.pull()).ok).toBe(true);
    expect(fs.existsSync(path.join(dir, 'y.txt'))).toBe(true);

    expect(await run.switchTo('feat/neuve', 'origin/main')).toMatchObject({ ok: true, line: 'Sur feat/neuve.' });
    expect(fs.existsSync(path.join(dir, 'y.txt'))).toBe(false);
  });

  it.each(['--force', '-c', 'a b', 'a;b', '', null, 3])('une branche ou une base douteuse (%j) : refusée sans lancer git', async (ref) => {
    const calls: string[][] = [];
    const launch: Launch = async (argv) => { calls.push(argv); return { exit: 0, stdout: '', stderr: '' }; };
    const run = directGit({ dir: '/p', prefix: [], lang: 'fr', launch });
    expect([(await run.switchTo(ref)).ok, (await run.switchTo('ok', ref)).ok, (await run.rebase(ref)).ok]).toEqual([false, false, false]);
    expect(calls).toEqual([]);
  });

  it('dans la box de l’agent ; le détail garde chaque commande', async () => {
    const calls: string[][] = [];
    const run = directGit({ dir: '/p', prefix: ['distrobox', 'enter', 'dev', '--'], lang: 'fr', launch: async (argv) => { calls.push(argv); return { exit: 1, stdout: '', stderr: 'fatal: non\nsuite' }; } });
    const r = await run.fetch();
    expect(calls).toEqual([['distrobox', 'enter', 'dev', '--', 'git', '-C', '/p', 'fetch', '--prune', 'origin']]);
    expect(r).toEqual({ ok: false, line: 'fatal: non', detail: '$ git fetch --prune origin  (exit 1)\nfatal: non\nsuite' });
  });
});
