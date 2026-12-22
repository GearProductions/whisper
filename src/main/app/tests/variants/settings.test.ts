// Variantes de app/settings : ensurePlugin recopie le plugin livré dans <userData>/vibecoder-plugin (un fichier périmé
// disparaît ; un échec garde la copie d'avant).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => ({ userData: '' }));
vi.mock('electron', () => ({ app: { getPath: () => fake.userData } }));
vi.mock('technicals/paths', async (original) => ({
  ...await original<typeof import('technicals/paths')>(),
  resourcePath: (name: string) => `${fake.userData}/livre/${name}`,
}));

const write = (file: string, content: string) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, content); };
const shipped = (rel: string) => path.join(fake.userData, 'livre', 'vibecoder', 'plugin', rel);
const installed = (rel: string) => path.join(fake.userData, 'vibecoder-plugin', rel);
const start = async () => (await import('app/settings')).ensurePlugin();
const SKILL = 'skills/note/SKILL.md';

beforeEach(() => { vi.resetModules(); fake.userData = fs.mkdtempSync(path.join(os.tmpdir(), 'whisper-settings-')); });
afterEach(() => { vi.restoreAllMocks(); fs.rmSync(fake.userData, { recursive: true, force: true }); });

describe('ensurePlugin', () => {
  it('le plugin livré est recopié', async () => {
    write(shipped(SKILL), 'LIVRE');

    await start();

    expect(fs.readFileSync(installed(SKILL), 'utf8')).toBe('LIVRE');
  });

  it('un fichier périmé de la copie disparaît, un fichier retouché est remplacé', async () => {
    write(shipped(SKILL), 'NEUF');
    write(installed(SKILL), 'VIEUX');
    write(installed('skills/retire/SKILL.md'), 'RETIRE');

    await start();

    expect(fs.readFileSync(installed(SKILL), 'utf8')).toBe('NEUF');
    expect(fs.existsSync(installed('skills/retire'))).toBe(false);
  });

  it('un échec garde la copie d’avant, sans lever', async () => {
    write(installed(SKILL), 'AVANT');   // rien de livré : la copie échoue
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});

    await start();

    expect(fs.readFileSync(installed(SKILL), 'utf8')).toBe('AVANT');
    expect(log).toHaveBeenCalledOnce();
  });
});
