// Variants de tests/tmp-per-file.ts : le dossier temporaire d'un fichier de tests. Ces cas appellent openFileTmp
// eux-mêmes, sous le dossier que le setupFile a déjà ouvert pour ce fichier ; chacun rend ce qu'il a pris.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { TMP_VARS as VARS } from './tmp-dir';
import { openFileTmp } from './tmp-per-file';

const saved = VARS.map((k) => process.env[k]);
afterEach(() => VARS.forEach((k, i) => { if (saved[i] === undefined) delete process.env[k]; else process.env[k] = saved[i]; }));

describe('openFileTmp', () => {
  it('pendant le fichier, os.tmpdir() mène dans un dossier neuf sous le précédent', () => {
    const parent = os.tmpdir();
    const close = openFileTmp();
    const dir = os.tmpdir();
    expect(dir).not.toBe(parent);
    expect(path.dirname(dir)).toBe(parent);
    expect(fs.statSync(dir).isDirectory()).toBe(true);
    expect(fs.readdirSync(dir)).toEqual([]);
    for (const k of VARS) expect(process.env[k]).toBe(dir);
    close();
  });

  it("la fermeture efface le dossier et tout ce qu'on y a créé", () => {
    const close = openFileTmp();
    const dir = os.tmpdir();
    fs.mkdirSync(path.join(dir, 'a', 'b'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'a', 'b', 'f.txt'), 'x');
    fs.mkdtempSync(path.join(os.tmpdir(), 'profil-'));
    close();
    expect(fs.existsSync(dir)).toBe(false);
  });

  it('la fermeture remet TMPDIR, TMP et TEMP ; une variable absente le reste', () => {
    const parent = os.tmpdir();
    const tmp = parent + path.sep;   // un vrai dossier : Windows y crée le sien
    process.env.TMP = tmp;
    delete process.env.TEMP;
    const close = openFileTmp();
    close();
    expect(process.env.TMPDIR).toBe(parent);
    expect(process.env.TMP).toBe(tmp);
    expect('TEMP' in process.env).toBe(false);
  });

  it('un dossier déjà effacé : la fermeture ne lève pas', () => {
    const close = openFileTmp();
    fs.rmSync(os.tmpdir(), { recursive: true, force: true });
    expect(close).not.toThrow();
  });

  it('une fermeture qui échoue à effacer ne lève pas et remet quand même les variables', () => {
    const parent = os.tmpdir();
    const close = openFileTmp();
    const dir = os.tmpdir();
    const rm = fs.rmSync;
    (fs as { rmSync: unknown }).rmSync = () => { throw new Error('EBUSY'); };
    try { expect(close).not.toThrow(); } finally { (fs as { rmSync: unknown }).rmSync = rm; }
    expect(os.tmpdir()).toBe(parent);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('deux ouvertures donnent deux dossiers distincts', () => {
    const closeA = openFileTmp();
    const a = os.tmpdir();
    closeA();
    const closeB = openFileTmp();
    const b = os.tmpdir();
    closeB();
    expect(a).not.toBe(b);
  });
});
