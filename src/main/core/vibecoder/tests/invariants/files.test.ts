// Invariant des fichiers que VibeCoder lit ou ouvre. Protégé : si un test
// échoue, corriger le code.
//   Un chemin reçu ne sort jamais du dossier où il est lu : la page désigne un
//   fichier par son id du dernier relevé, et ce que l'id donne passe par safePath.
// Sur du réel : un dossier temporaire, un lien qui en sort, fs.realpathSync.native.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { safePath } from 'core/vibecoder';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vibecoder-fichiers-'));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

// Le dossier de l'agent, avec sa note ; à côté, hors de lui, des secrets ; et
// dans le dossier, un lien vers un dossier du dehors ('junction' : un lien
// de dossier que Windows crée sans droits particuliers).
const dir = path.join(tmp, 'agent');
fs.mkdirSync(path.join(dir, 'a'), { recursive: true });
fs.writeFileSync(path.join(dir, 'note.md'), '# note');
fs.writeFileSync(path.join(tmp, 'secret'), 'clé');
fs.mkdirSync(path.join(tmp, 'dehors'));
fs.writeFileSync(path.join(tmp, 'dehors', 'secret'), 'clé');
fs.symlinkSync(path.join(tmp, 'dehors'), path.join(dir, 'lien'), 'junction');
const realpath = fs.realpathSync.native;

describe('safePath : dans le dossier de l’agent, ou rien', () => {
  it('un chemin simple dans le dossier : accepté', () => {
    const p = safePath(dir, 'note.md', realpath);
    // il désigne ce fichier du dossier
    expect(p && realpath(p)).toBe(realpath(path.join(dir, 'note.md')));
  });

  it('../secret : refusé', () => {
    // le fichier existe, mais hors du dossier
    expect(safePath(dir, '../secret', realpath)).toBeNull();
  });

  it('a/../../secret : refusé', () => {
    // un détour par un sous-dossier ne fait pas sortir pour autant
    expect(safePath(dir, 'a/../../secret', realpath)).toBeNull();
  });

  it('un chemin absolu : refusé', () => {
    // seul un chemin relatif au dossier est accepté
    expect(safePath(dir, path.join(tmp, 'secret'), realpath)).toBeNull();
  });

  it('un octet NUL : refusé', () => {
    // un NUL ne coupe pas le chemin vers un autre fichier
    expect(safePath(dir, 'note.md\0../../secret', realpath)).toBeNull();
  });

  it('un lien du dossier qui mène dehors : refusé', () => {
    // le lien résolu, la cible est hors du dossier
    expect(safePath(dir, 'lien/secret', realpath)).toBeNull();
  });
});
