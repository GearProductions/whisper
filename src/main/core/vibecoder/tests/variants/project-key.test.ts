// La clé d'un projet (note 0.13.0,
// docs/tickets/fix/0.13.0-fix-and-improvements.md, sujet 8, « Ce que ça ne doit pas
// faire » : montrer ou servir un artefact d'un autre projet ; « Forme » : la clé est lue
// sur le disque, sans lancer git, et vaut le dossier git commun résolu que donne repoOf ;
// un dossier hors git est son propre projet). La clé décide quel dossier d'artefacts un
// robot voit : une clé fausse enverrait un robot dans un autre dossier sans rien dire.
// Sa conséquence (jamais l'artefact d'un autre projet) reste gardée par project-artifacts (invariants).
//
// Sur le vrai disque et le vrai git : un dépôt, son worktree, un sous-module, un lien
// réel ; repoOf (qui lance git) sert de référence.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { repoOf } from 'core/family';
import { folderKey, projectFolder, projectKey } from 'core/vibecoder';
import { gitRun } from 'technicals/git';

const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'protocol.file.allow=always', ...args], { cwd, stdio: 'pipe' });
// Le disque réel, tel que l'appli le passe : null s'il n'y a rien à lire.
const read = (file: string) => { try { return fs.readFileSync(file, 'utf8'); } catch { return null; } };
const realpath = fs.realpathSync.native;
const key = (dir: string) => projectKey(dir, read, realpath);
// Ce que dit git lui-même du dossier git commun.
const commonOf = async (dir: string) => (await repoOf(gitRun(dir), realpath))!.common;
const newRepo = (dir: string) => {
  fs.mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'commit', '-q', '--allow-empty', '-m', 'init');
};

let tmp = '';
let repo = '';
let worktree = '';

beforeEach(() => {
  tmp = realpath(fs.mkdtempSync(path.join(os.tmpdir(), 'whisper-project-key-')));
  repo = path.join(tmp, 'projet');
  worktree = path.join(tmp, 'projet-worktrees', 'enfant');
  newRepo(repo);
  git(repo, 'worktree', 'add', '-q', '-b', 'enfant', worktree);
});
afterEach(() => { vi.unstubAllEnvs(); });

describe('la clé d’un dépôt est le dossier git commun que voit git', () => {
  it('sur le dépôt et sur son worktree : la clé est celle de repoOf, la même pour les deux (un seul projet)', async () => {
    expect(key(repo)).toBe(await commonOf(repo));
    expect(key(worktree)).toBe(await commonOf(worktree));
    expect(key(worktree)).toBe(key(repo));
  });

  it('dans un sous-dossier du dépôt ou du worktree : on remonte comme git', async () => {
    for (const root of [repo, worktree]) {
      const sub = path.join(root, 'src', 'profond');
      fs.mkdirSync(sub, { recursive: true });
      expect(key(sub)).toBe(await commonOf(sub));
      expect(key(sub)).toBe(key(repo));
    }
  });

  // /home est un lien vers /var/home ici : le même dépôt, sous deux chemins.
  // Le lien mène au milieu du dépôt : remonter depuis le chemin du lien ne trouverait aucun .git.
  it('le dépôt, son worktree ou un sous-dossier du dépôt atteints par un lien : la même clé', () => {
    const sub = path.join(repo, 'src');
    fs.mkdirSync(sub);
    for (const [name, target] of [['lien-projet', repo], ['lien-enfant', worktree], ['lien-src', sub]]) {
      const linked = path.join(tmp, name);
      fs.symlinkSync(target, linked);
      expect(key(linked)).toBe(key(repo));
    }
  });

  // Un .git fichier, sans commondir : le sous-module est son propre dépôt.
  it('un sous-module : sa propre clé, celle de repoOf, pas celle du dépôt qui le contient', async () => {
    const lib = path.join(tmp, 'lib');
    newRepo(lib);
    git(repo, 'submodule', 'add', '-q', lib, 'module');
    const sub = path.join(repo, 'module');

    const actual = key(sub);

    // la même que celle que git donne
    expect(actual).toBe(await commonOf(sub));
    // pas celle du dépôt qui le contient
    expect(actual).not.toBe(key(repo));
  });

  it('deux dépôts : deux clés', () => {
    const other = path.join(tmp, 'autre');
    newRepo(other);

    // aucun artefact partagé entre deux dépôts
    expect(key(other)).not.toBe(key(repo));
  });
});

describe('sans lancer git', () => {
  // Un git qui dépasse son délai rendrait null, et un robot partirait dans un autre dossier sans rien dire.
  it('git introuvable : la clé d’un worktree reste celle de son dépôt', async () => {
    const expected = await commonOf(worktree);
    vi.stubEnv('PATH', '');

    const actual = key(worktree);

    // la même que celle que git donnait
    expect(actual).toBe(expected);
  });
});

describe('un dossier hors git est son propre projet', () => {
  it('sa clé est celle de son dossier, la même par un lien, une autre pour un autre dossier ; parti : pas de levée, la clé de son chemin', () => {
    const solo = path.join(tmp, 'seul');
    const linked = path.join(tmp, 'lien-seul');
    const other = path.join(tmp, 'seul-b');
    fs.mkdirSync(solo);
    fs.mkdirSync(other);
    fs.symlinkSync(solo, linked);
    const gone = path.join(tmp, 'parti');

    expect(key(solo)).toBe(folderKey(solo, realpath));
    expect(key(linked)).toBe(key(solo));
    // aucun artefact partagé entre deux dossiers hors git
    expect(key(other)).not.toBe(key(solo));
    // le dossier de ce chemin, pour le déplacement d'une entrée dont le dossier a disparu
    expect(key(gone)).toBe(folderKey(gone, realpath));
  });
});

describe('le dossier d’une clé', () => {
  it('stable (la même clé, le même dossier), sans `..` ni séparateur dans le nom, un dossier par clé', () => {
    // seulement des chiffres hexadécimaux : aucun moyen d'écrire ailleurs que sous la racine
    expect(projectFolder('/un/../chemin/.git')).toMatch(/^[0-9a-f]+$/);
    // stable d'un démarrage à l'autre
    expect(projectFolder(key(repo))).toBe(projectFolder(key(worktree)));
    // aucun artefact partagé entre deux projets
    expect(projectFolder('/un/.git')).not.toBe(projectFolder('/autre/.git'));
  });
});
